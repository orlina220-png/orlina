import { describe, it, expect } from 'vitest';
import { formatEgyptianPhoneForMeta, buildOrderWhatsAppText, sendMetaWhatsAppOrderConfirmation } from '@/lib/whatsapp';

describe('Meta WhatsApp Cloud API Integration', () => {
  it('correctly normalizes Egyptian phone numbers into E.164 format', () => {
    expect(formatEgyptianPhoneForMeta('01271188308')).toBe('201271188308');
    expect(formatEgyptianPhoneForMeta('+201271188308')).toBe('201271188308');
    expect(formatEgyptianPhoneForMeta('00201271188308')).toBe('201271188308');
    expect(formatEgyptianPhoneForMeta('01012345678')).toBe('201012345678');
    expect(formatEgyptianPhoneForMeta('01198765432')).toBe('201198765432');
    expect(formatEgyptianPhoneForMeta('01555555555')).toBe('201555555555');
  });

  it('builds a premium luxury English WhatsApp message with all order details', () => {
    const payload = {
      orderNumber: 'ORL-999',
      customerName: 'Fatma Mahmoud',
      primaryPhone: '01271188308',
      governorateNameEn: 'Cairo',
      governorateNameAr: 'القاهرة',
      streetAddress: '15 El Nile Street',
      city: 'Zamalek',
      paymentMethod: 'COD',
      subtotal: 2500,
      shippingFee: 65,
      finalTotal: 2565,
      remainingDue: 2565,
      trackingToken: 'token123',
      items: [
        {
          productNameEn: 'The Royal Kelly',
          colorNameEn: 'Burgundy',
          colorNameAr: 'نبيتي',
          quantity: 2,
          unitPrice: 1250,
          subtotal: 2500,
        },
      ],
    };

    const text = buildOrderWhatsAppText(payload);
    expect(text).toContain('✦  *O R L I N A*  ✦');
    expect(text).toContain('MAISON DE LUXE');
    expect(text).toContain('ORL-999');
    expect(text).toContain('Fatma Mahmoud');
    expect(text).toContain('01271188308');
    expect(text).toContain('Cairo');
    expect(text).toContain('THE ROYAL KELLY');
    expect(text).toContain('Burgundy');
    expect(text).toContain('Quantity: 2');
    expect(text).toContain('2,565 EGP');
    expect(text).toContain('token123');
    expect(text).toContain('Concierge Hotline: +20 127 118 8308');
  });

  it.each(['INSTAPAY', 'WALLET'])('confirms required %s transfer proof and explains pending payment status', paymentMethod => {
    const requiredDeposit = 565;
    const remainingDue = 0;
    const text = buildOrderWhatsAppText({
      orderNumber: 'ORL-1000',
      customerName: 'Test Customer',
      primaryPhone: '01012345678',
      paymentMethod,
      subtotal: 500,
      shippingFee: 65,
      finalTotal: 565,
      requiredDeposit,
      remainingDue,
      trackingToken: 'token456',
      items: [],
    });

    expect(text).toContain(`*Transfer Screenshot Received For:* ${requiredDeposit} EGP`);
    expect(text).toContain(`*Amount Due on Delivery After Approval:* *${remainingDue} EGP*`);
    expect(text).toContain('The upfront transfer is deducted from the balance, subject to payment review.');
  });

  it('confirms that COD has no upfront payment and the full amount is due on delivery', () => {
    const text = buildOrderWhatsAppText({
      orderNumber: 'ORL-1001',
      customerName: 'Test Customer',
      primaryPhone: '01012345678',
      paymentMethod: 'COD',
      subtotal: 500,
      shippingFee: 65,
      finalTotal: 565,
      requiredDeposit: 0,
      remainingDue: 565,
      trackingToken: 'token789',
      items: [],
    });

    expect(text).toContain('PAYMENT METHOD:* Cash on Delivery (COD)');
    expect(text).toContain('*Amount Due on Delivery:* *565 EGP*');
    expect(text).not.toContain('Transfer Screenshot Received For');
  });

  it('handles missing credentials gracefully without throwing an error', async () => {
    const res = await sendMetaWhatsAppOrderConfirmation({
      orderNumber: 'ORL-999',
      customerName: 'Test Customer',
      primaryPhone: '01271188308',
      paymentMethod: 'COD',
      subtotal: 500,
      shippingFee: 50,
      finalTotal: 550,
      remainingDue: 550,
      trackingToken: 'test-token',
      items: [],
    });

    expect(res.success).toBe(false);
    expect(res.error).toBeDefined();
  });
});
