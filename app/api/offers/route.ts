import { NextResponse } from 'next/server';
import { readOffers } from '@/lib/offers-server';
import { offerState } from '@/lib/offers';

export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const offers = (await readOffers()).filter(offer => offerState(offer) === 'ACTIVE');
    // Shared CDN cache: every visitor polls this, so one function run per minute serves them all.
    // Clients (HeroSlider, OfferPopup) re-check each offer's dates, so an offer whose end date passes
    // while cached is never shown; checkout pricing reads offers straight from the database.
    return NextResponse.json({ offers }, { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=60' } });
  } catch {
    return NextResponse.json({ error: 'Offers could not be loaded.' }, { status: 503 });
  }
}
