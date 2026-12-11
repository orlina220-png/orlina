import { runWhatsAppJobs } from '@/lib/whatsapp-delivery';
import { secretsEqual } from '@/lib/whatsapp-meta';
import { revalidateStorefrontStock } from '@/lib/catalog-cache';

export const runtime = 'nodejs';
export const maxDuration = 120;
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!secret || process.env.ORLINA_READ_ONLY === '1' || !secretsEqual(request.headers.get('authorization') ?? '', `Bearer ${secret}`)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  }
  try {
    const stock = await runWhatsAppJobs();
    await revalidateStorefrontStock(stock).catch(() => console.error(JSON.stringify({ event: 'whatsapp_stock_refresh_failed' })));
    return Response.json({ success: true }, { headers });
  } catch {
    console.error(JSON.stringify({ event: 'whatsapp_scheduler_failed' }));
    return Response.json({ error: 'The WhatsApp job run failed.' }, { status: 503, headers });
  }
}
