import { NextRequest, NextResponse } from 'next/server';
import { cartItemsSchema, CartQuoteError, quoteCart } from '@/lib/cart-quote';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';

async function postCartQuote(request: NextRequest) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid cart.' }, { status: 400 }); }
  const parsed = cartItemsSchema.safeParse(body && typeof body === 'object' && 'items' in body ? body.items : null);
  if (!parsed.success) return NextResponse.json({ error: 'Check your cart quantities and try again.' }, { status: 400 });
  try {
    const quote = await quoteCart(parsed.data);
    return NextResponse.json(quote, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof CartQuoteError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Cart pricing failed:', error);
    return NextResponse.json({ error: 'Could not verify current offers. Please retry.' }, { status: 503 });
  }
}

export const POST = withDatabaseDiagnostics('api.cart.quote.POST', postCartQuote);
