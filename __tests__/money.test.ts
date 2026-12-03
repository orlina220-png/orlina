import { describe, it, expect } from 'vitest';
import { calculateFinancials, roundEgp, formatEgp } from '../lib/money';

describe('ORLINA Financial Calculations & Payment Rules', () => {
  it('correctly rounds EGP amounts to 2 decimal places', () => {
    expect(roundEgp(199.999)).toBe(200);
    expect(roundEgp(1850.554)).toBe(1850.55);
    expect(roundEgp(1850.555)).toBe(1850.56);
  });

  it('formats EGP currency correctly in English and Arabic', () => {
    expect(formatEgp(1850, 'en')).toBe('1,850 EGP');
    expect(formatEgp(1850, 'ar')).toBe('١٬٨٥٠ ج.م');
  });

  it('PAYMENT RULE A (COD): No amount is required upfront and the full total is due on delivery', () => {
    const breakdown = calculateFinancials({
      items: [
        { unitPrice: 1500, quantity: 1 },
        { unitPrice: 350, quantity: 2 },
      ],
      shippingFee: 65, // Cairo shipping
      discountTotal: 100,
      paymentMethod: 'COD',
    });

    expect(breakdown.subtotal).toBe(2200);
    expect(breakdown.discountTotal).toBe(100);
    expect(breakdown.shippingFee).toBe(65);
    // finalTotal = 2200 - 100 + 65 = 2165
    expect(breakdown.finalTotal).toBe(2165);
    expect(breakdown.requiredDeposit).toBe(0);
    expect(breakdown.claimedDeposit).toBe(0);
    expect(breakdown.verifiedDeposit).toBe(0);
    expect(breakdown.expectedRemainingDue).toBe(2165);
    expect(breakdown.actualRemainingDue).toBe(2165);
  });

  it('does not require or deduct a shipping transfer for COD', () => {
    const breakdown = calculateFinancials({
      items: [{ unitPrice: 500, quantity: 1 }], shippingFee: 85,
      paymentMethod: 'COD',
    });
    expect(breakdown.requiredDeposit).toBe(0);
    expect(breakdown.claimedDeposit).toBe(0);
    expect(breakdown.expectedRemainingDue).toBe(585);
    expect(breakdown.actualRemainingDue).toBe(585);
  });

  it('PAYMENT RULE B (InstaPay): Customer transfers the full order total upfront', () => {
    const breakdown = calculateFinancials({
      items: [{ unitPrice: 2000, quantity: 1 }],
      shippingFee: 75, // Alexandria
      paymentMethod: 'INSTAPAY',
    });

    expect(breakdown.subtotal).toBe(2000);
    expect(breakdown.shippingFee).toBe(75);
    expect(breakdown.finalTotal).toBe(2075);
    expect(breakdown.requiredDeposit).toBe(2075);
    expect(breakdown.claimedDeposit).toBe(2075);
    // Prior to verification, verifiedDeposit is 0
    expect(breakdown.verifiedDeposit).toBe(0);
    expect(breakdown.expectedRemainingDue).toBe(0);
    expect(breakdown.actualRemainingDue).toBe(2075);
  });

  it('PAYMENT RULE C (Mobile Wallet): Full order total is due upfront and clears when verified', () => {
    const breakdown = calculateFinancials({
      items: [{ unitPrice: 2400, quantity: 1 }],
      shippingFee: 85, // Canal
      paymentMethod: 'WALLET',
      verifiedDeposit: 2485,
    });

    expect(breakdown.finalTotal).toBe(2485);
    expect(breakdown.requiredDeposit).toBe(2485);
    expect(breakdown.claimedDeposit).toBe(2485);
    expect(breakdown.verifiedDeposit).toBe(2485);
    expect(breakdown.actualRemainingDue).toBe(0);
    expect(breakdown.expectedRemainingDue).toBe(0);
  });
});
