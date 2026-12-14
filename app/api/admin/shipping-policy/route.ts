import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { invalidatePublicData } from '@/lib/public-cache';
import { z } from 'zod';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getShippingPolicy, SHIPPING_POLICY_CACHE_TAG } from '@/lib/shipping-policy-server';
import { parseShippingPolicy, SHIPPING_POLICY_KEY, shippingPolicySchema } from '@/lib/shipping-policy';

const saveSchema = z.object({
  policy: shippingPolicySchema,
  revision: z.string().max(100).nullable(),
}).strict();

class PolicyConflict extends Error {}

export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json(await getShippingPolicy(), { headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const parsed = saveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({
      error: 'Please complete the required shipping policy text in both languages.',
      fields: parsed.error.issues.map((issue) => issue.path.join('.')),
    }, { status: 400 });
  }

  const { policy, revision } = parsed.data;
  const nextRevision = randomUUID();
  try {
    const record = await prisma.$transaction(async (tx) => {
      const previous = await tx.siteSetting.findUnique({ where: { key: SHIPPING_POLICY_KEY } });
      if (parseShippingPolicy(previous?.value).revision !== revision) throw new PolicyConflict();

      const value = JSON.stringify({ policy, revision: nextRevision });
      if (previous) {
        const result = await tx.siteSetting.updateMany({
          where: { key: SHIPPING_POLICY_KEY, value: previous.value },
          data: { value },
        });
        if (result.count !== 1) throw new PolicyConflict();
      } else {
        await tx.siteSetting.create({ data: { key: SHIPPING_POLICY_KEY, value } });
      }

      await tx.adminAuditLog.create({
        data: {
          adminEmail: session.email,
          action: 'SHIPPING_POLICY_UPDATED',
          entityType: 'SiteSetting',
          entityId: SHIPPING_POLICY_KEY,
          detailsJson: JSON.stringify({ previousRevision: revision, revision: nextRevision }),
        },
      });
      return tx.siteSetting.findUniqueOrThrow({ where: { key: SHIPPING_POLICY_KEY } });
    });

    invalidatePublicData(SHIPPING_POLICY_CACHE_TAG);
    revalidatePath('/shipping-policy');
    revalidatePath('/product/[slug]', 'page');
    return NextResponse.json({ success: true, policy, revision: nextRevision, updatedAt: record.updatedAt.toISOString() });
  } catch (error) {
    if (error instanceof PolicyConflict || (error && typeof error === 'object' && 'code' in error && ['P2002', 'P2034'].includes(String(error.code)))) {
      return NextResponse.json({ error: 'This policy was updated in another tab. Reload the latest copy before saving.' }, { status: 409 });
    }
    console.error('Shipping policy save failed:', error);
    return NextResponse.json({ error: 'Could not save the shipping policy. Your changes have not been published.' }, { status: 500 });
  }
}
