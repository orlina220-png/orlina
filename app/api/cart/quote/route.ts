import { NextRequest, NextResponse } from 'next/server';
import { cartItemsSchema, CartQuoteError, quoteCart } from '@/lib/cart-quote';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { readDeviceId } from '@/lib/request-identity';
import { anyActiveSiteRestriction, applyAccessMarker, buildSubject, checkRestrictions, recordBlockedAttempt } from '@/lib/restrictions/enforcement';

async function siteRestrictionFor(deviceId: string) {
  if (!(await anyActiveSiteRestriction())) return null;
  return checkRestrictions(buildSubject({ deviceId }), ['SITE']).catch(() => null);
}

async function postCartQuote(request: NextRequest) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid cart.' }, { status: 400 }); }
  const parsed = cartItemsSchema.safeParse(body && typeof body === 'object' && 'items' in body ? body.items : null);
  if (!parsed.success) return NextResponse.json({ error: 'Check your cart quantities and try again.' }, { status: 400 });
  try {
    // Returning checkout devices only (first-time shoppers have no device cookie): a device under a
    // full-website restriction gets the access marker here, before it reaches checkout. While no
    // website block exists at all, this costs no per-request query. Ordering itself is enforced by
    // /api/orders/create against the database on every order.
    const deviceId = readDeviceId(request);
    const [quote, siteRestriction] = await Promise.all([
      quoteCart(parsed.data),
      deviceId ? siteRestrictionFor(deviceId) : null,
    ]);
    const response = NextResponse.json(quote, { headers: { 'Cache-Control': 'no-store' } });
    if (siteRestriction?.matches.length) {
      await applyAccessMarker(response, siteRestriction.matches).catch(() => undefined);
      await recordBlockedAttempt(siteRestriction.matches, 'BLOCKED_ACCESS');
    }
    return response;
  } catch (error) {
    if (error instanceof CartQuoteError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Cart pricing failed:', error);
    return NextResponse.json({ error: 'Could not verify current offers. Please retry.' }, { status: 503 });
  }
}

export const POST = withDatabaseDiagnostics('api.cart.quote.POST', postCartQuote);
