import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { publicSettingKeys } from '@/lib/store-settings';
import { prisma } from '@/lib/prisma';
import { ContentClient } from '@/components/admin/ContentClient';
import { DEFAULT_HERO_SLIDES } from '@/lib/hero-slides';

export const dynamic = 'force-dynamic';

export default async function AdminContentPage() {
  const session = await getAdminSession();
  if (!session) redirect('/admin/login');

  const savedSlides = await prisma.heroSlide.findMany({
    orderBy: { displayOrder: 'asc' },
  });
  const slides = savedSlides.length > 0
    ? savedSlides
    : DEFAULT_HERO_SLIDES.map((slide, displayOrder) => ({
        ...slide,
        displayOrder,
        isActive: true,
      }));

  const settingsRecords = await prisma.siteSetting.findMany({
    where: { key: { in: publicSettingKeys } }, select: { key: true, value: true },
  });
  const settings = settingsRecords.reduce((acc, s) => {
    acc[s.key] = s.value;
    return acc;
  }, {} as Record<string, string>);

  return <ContentClient slides={slides} initialSettings={settings} />;
}
