import { NextResponse } from 'next/server';
import { readOffers } from '@/lib/offers-server';
import { offerState } from '@/lib/offers';
import { PUBLIC_OFFERS_TAG, readPublicData } from '@/lib/public-cache';

export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const offers = (await readPublicData('offers', [PUBLIC_OFFERS_TAG], 300, readOffers))
      .filter(offer => offerState(offer) === 'ACTIVE');
    return NextResponse.json({ offers }, { headers: { 'Cache-Control': 'public, s-maxage=60' } });
  } catch {
    return NextResponse.json({ error: 'Offers could not be loaded.' }, { status: 503 });
  }
}
