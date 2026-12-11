import { createHmac, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { processWhatsAppWebhookPayload } from '@/lib/whatsapp-webhook';
import { secretsEqual, whatsAppConfig } from '@/lib/whatsapp-meta';
import { revalidateStorefrontStock } from '@/lib/catalog-cache';

export const runtime = 'nodejs';
export const maxDuration = 25;

const MAX_BODY_BYTES = 1024 * 1024;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  const verifyToken = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');
  const expectedToken = whatsAppConfig().verifyToken;

  if (!expectedToken) {
    return NextResponse.json({ error: 'Webhook verification is not configured.' }, { status: 503 });
  }
  if (mode !== 'subscribe' || !verifyToken || !challenge || !secretsEqual(verifyToken, expectedToken)) {
    return NextResponse.json({ error: 'Webhook verification failed.' }, { status: 403 });
  }

  return new Response(challenge, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: Request) {
  const { appSecret } = whatsAppConfig();
  const signature = request.headers.get('x-hub-signature-256');
  if (!appSecret || !signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) {
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
  }

  const declaredLength = Number(request.headers.get('content-length'));
  if (declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Webhook payload is too large.' }, { status: 413 });
  }

  const chunks: Uint8Array[] = [];
  let length = 0;
  const reader = request.body?.getReader();
  try {
    while (reader) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return NextResponse.json({ error: 'Webhook payload is too large.' }, { status: 413 });
      }
      chunks.push(value);
    }
  } catch {
    return NextResponse.json({ error: 'Invalid webhook payload.' }, { status: 400 });
  }
  const rawBody = Buffer.concat(chunks, length);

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
    const stock = await processWhatsAppWebhookPayload(payload);
    await revalidateStorefrontStock(stock).catch(() => console.error(JSON.stringify({ event: 'whatsapp_stock_refresh_failed' })));
    return NextResponse.json({ received: true });
  } catch (error: unknown) {
    console.error(JSON.stringify({ event: 'whatsapp_webhook_processing_failed',
      errorName: error instanceof Error ? error.name : 'UnknownError',
    }));
    return NextResponse.json({ error: 'Webhook event could not be processed.' }, { status: 500 });
  }
}
