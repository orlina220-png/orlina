import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { HOME_TAG, PUBLIC_SETTINGS_TAG, invalidatePublicData } from '@/lib/public-cache';
import { requireAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { RETURNS_POLICY_KEY } from '@/lib/returns-policy';

export async function GET() {
  // Admin content (all site settings and slides) is for signed-in administrators only.
  try {
    await requireAdminSession();
  } catch {
    return NextResponse.json({ error: 'UNAUTHORIZED: Admin session required' }, { status: 401, headers: { 'Cache-Control': 'private, no-store' } });
  }
  try {
    const slides = await prisma.heroSlide.findMany({
      orderBy: { displayOrder: 'asc' },
    });
    const settings = await prisma.siteSetting.findMany({ where: { NOT: { key: { startsWith: 'promotion:' } } }, select: { key: true, value: true } });
    const settingsMap = settings.reduce((acc, s) => {
      acc[s.key] = s.value;
      return acc;
    }, {} as Record<string, string>);

    return NextResponse.json({ slides, settings: settingsMap }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to fetch content' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await requireAdminSession();
    const body = await req.json();
    const { slides, settings } = body;

    await prisma.$transaction(async (tx) => {
      if (Array.isArray(slides)) {
        // Fetch all current slide IDs in the database
        const existingSlides = await tx.heroSlide.findMany({ select: { id: true } });
        const existingIdSet = new Set(existingSlides.map((s) => s.id));

        // Gather valid IDs from submitted slides (exclude temporary IDs like 'new-...')
        const submittedExistingIds = new Set(
          slides
            .filter((s) => s.id && !s.id.startsWith('new-') && existingIdSet.has(s.id))
            .map((s) => s.id)
        );

        // Delete slides that are in DB but missing from the submitted list
        const idsToDelete = existingSlides
          .map((s) => s.id)
          .filter((id) => !submittedExistingIds.has(id));

        if (idsToDelete.length > 0) {
          await tx.heroSlide.deleteMany({
            where: { id: { in: idsToDelete } },
          });
        }

        // Upsert / Create submitted slides in the ordered sequence
        for (let i = 0; i < slides.length; i++) {
          const s = slides[i];
          const hasDbRecord = s.id && !s.id.startsWith('new-') && existingIdSet.has(s.id);
          const slideOrder = s.displayOrder !== undefined ? Number(s.displayOrder) : i;

          if (hasDbRecord) {
            await tx.heroSlide.update({
              where: { id: s.id },
              data: {
                titleEn: s.titleEn || '',
                titleAr: s.titleAr || '',
                subtitleEn: s.subtitleEn || null,
                subtitleAr: s.subtitleAr || null,
                desktopImageUrl: s.desktopImageUrl || '/brand/campaign-carry-your-style.jpeg',
                mobileImageUrl: s.mobileImageUrl || null,
                ctaTextEn: s.ctaTextEn || null,
                ctaTextAr: s.ctaTextAr || null,
                ctaLink: s.ctaLink || '/shop',
                displayOrder: slideOrder,
                isActive: s.isActive !== false,
              },
            });
          } else {
            await tx.heroSlide.create({
              data: {
                titleEn: s.titleEn || 'New Headline',
                titleAr: s.titleAr || 'عنوان جديد',
                subtitleEn: s.subtitleEn || null,
                subtitleAr: s.subtitleAr || null,
                desktopImageUrl: s.desktopImageUrl || '/brand/campaign-carry-your-style.jpeg',
                mobileImageUrl: s.mobileImageUrl || null,
                ctaTextEn: s.ctaTextEn || 'Shop Collection',
                ctaTextAr: s.ctaTextAr || 'تسوقي الآن',
                ctaLink: s.ctaLink || '/shop',
                displayOrder: slideOrder,
                isActive: s.isActive !== false,
              },
            });
          }
        }
      }

      if (settings && typeof settings === 'object') {
        for (const [key, value] of Object.entries(settings)) {
          if (key === RETURNS_POLICY_KEY || key.startsWith('promotion:')) continue;
          await tx.siteSetting.upsert({
            select: { key: true },
            where: { key },
            update: { value: String(value) },
            create: { key, value: String(value) },
          });
        }
      }

      await tx.adminAuditLog.create({
        data: {
          adminEmail: session.email,
          action: 'SITE_CONTENT_UPDATED',
          entityType: 'SiteContent',
        },
      });
    });

    try {
      invalidatePublicData(HOME_TAG, PUBLIC_SETTINGS_TAG);
      revalidatePath('/', 'page');
      revalidatePath('/admin/content', 'page');
      revalidatePath('/shop', 'page');
      revalidatePath('/contact', 'page');
    } catch (e) {
      console.warn('Revalidation notice:', e);
    }

    return NextResponse.json({ success: true, message: 'Content and slides updated successfully' });
  } catch (err: unknown) {
    console.error('Content update error:', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to update content' }, { status: 500 });
  }
}
