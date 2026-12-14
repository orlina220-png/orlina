import { NextRequest, NextResponse } from 'next/server';
import { cartItemsSchema, CartQuoteError, quoteCart } from '@/lib/cart-quote';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { readDeviceId } from '@/lib/request-identity';
import { applyAccessMarker, buildSubject, checkRestrictions, recordBlockedAttempt } from '@/lib/restrictions/enforcement';

async function postCartQuote(request: NextRequest) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid cart.' }, { status: 400 }); }
  const parsed = cartItemsSchema.safeParse(body && typeof body === 'object' && 'items' in body ? body.items : null);
  if (!parsed.success) return NextResponse.json({ error: 'Check your cart quantities and try again.' }, { status: 400 });
  const pricingOnly = body && typeof body === 'object' && 'pricingOnly' in body && body.pricingOnly === true;
  try {
    // Returning checkout devices only (first-time shoppers have no device cookie): a device under a
    // full-website restriction gets the access marker here, before it reaches checkout.
    const deviceId = readDeviceId(request);
    const [quote, siteRestriction] = await Promise.all([
      quoteCart(parsed.data, undefined, !pricingOnly),
      deviceId ? checkRestrictions(buildSubject({ deviceId }), ['SITE']) : null,
    ]);
    const { productSlugs: _productSlugs, lines, ...pricing } = quote;
    const response = NextResponse.json(pricingOnly ? pricing : { ...pricing, lines }, { headers: { 'Cache-Control': 'no-store' } });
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
