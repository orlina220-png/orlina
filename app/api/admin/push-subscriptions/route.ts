import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminSession } from '@/lib/auth';
import { adminPushSubscriptionKey, getAdminPushPublicKey } from '@/lib/admin-push';
import { prisma } from '@/lib/prisma';

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(256),
  }),
}).strip();
const endpointSchema = z.string().url().max(2048);

export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const publicKey = getAdminPushPublicKey();
  if (!publicKey) return NextResponse.json({ error: 'Push notifications are not configured on the server.' }, { status: 503 });
  return NextResponse.json({ publicKey }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  if (!await getAdminSession()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid subscription.' }, { status: 400 }); }
  const parsed = subscriptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid push subscription.' }, { status: 400 });
  }
  if (new URL(parsed.data.endpoint).protocol !== 'https:') return NextResponse.json({ error: 'Invalid push subscription.' }, { status: 400 });
  try {
    const key = adminPushSubscriptionKey(parsed.data.endpoint);
    await prisma.siteSetting.upsert({
      where: { key },
      create: { key, value: JSON.stringify({ endpoint: parsed.data.endpoint, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth }) },
      update: { value: JSON.stringify({ endpoint: parsed.data.endpoint, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth }) },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Admin push] Could not save device subscription:', error);
    return NextResponse.json({ error: 'Could not enable notifications on this device.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!await getAdminSession()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid subscription.' }, { status: 400 }); }
  const parsed = endpointSchema.safeParse(body && typeof body === 'object' && 'endpoint' in body ? body.endpoint : null);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid push subscription.' }, { status: 400 });
  }
  if (new URL(parsed.data).protocol !== 'https:') return NextResponse.json({ error: 'Invalid push subscription.' }, { status: 400 });
  try {
    await prisma.siteSetting.deleteMany({ where: { key: adminPushSubscriptionKey(parsed.data) } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Admin push] Could not remove device subscription:', error);
    return NextResponse.json({ error: 'Could not disable notifications on this device.' }, { status: 500 });
  }
}
