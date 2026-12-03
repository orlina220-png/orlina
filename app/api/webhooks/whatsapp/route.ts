import { createHmac, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { processWhatsAppWebhookPayload } from '@/lib/whatsapp-webhook';

export const runtime = 'nodejs';
export const maxDuration = 10;

function constantTimeStringEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  const verifyToken = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');
  const expectedToken = process.env.META_WHATSAPP_VERIFY_TOKEN || process.env.WHATSAPP_VERIFY_TOKEN;

  if (!expectedToken) {
    return NextResponse.json({ error: 'Webhook verification is not configured.' }, { status: 503 });
  }
  if (mode !== 'subscribe' || !verifyToken || !challenge || !constantTimeStringEquals(verifyToken, expectedToken)) {
    return NextResponse.json({ error: 'Webhook verification failed.' }, { status: 403 });
  }

  return new Response(challenge, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: Request) {
  const appSecret = process.env.META_WHATSAPP_APP_SECRET;
  const signature = request.headers.get('x-hub-signature-256');
  if (!appSecret || !signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) {
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
  }

  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > 1024 * 1024) {
    return NextResponse.json({ error: 'Webhook payload is too large.' }, { status: 413 });
  }

  const rawBody = Buffer.from(await request.arrayBuffer());
  if (rawBody.length > 1024 * 1024) {
    return NextResponse.json({ error: 'Webhook payload is too large.' }, { status: 413 });
  }

  const expectedSignature = createHmac('sha256', appSecret).update(rawBody).digest();
  const receivedSignature = Buffer.from(signature.slice('sha256='.length), 'hex');
  if (receivedSignature.length !== expectedSignature.length || !timingSafeEqual(receivedSignature, expectedSignature)) {
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return NextResponse.json({ error: 'Invalid webhook payload.' }, { status: 400 });
  }

  try {
    await processWhatsAppWebhookPayload(payload);
    return NextResponse.json({ received: true });
  } catch (error: unknown) {
    console.error('[WhatsApp webhook] Event persistence failed', {
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    return NextResponse.json({ error: 'Webhook event could not be processed.' }, { status: 500 });
  }
}
