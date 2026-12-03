import { describe, expect, it } from 'vitest';
import { getOrderPaymentSummary } from '@/lib/order-payment-summary';

const pendingSummary = {
  finalTotal: 565,
  requiredDeposit: 65,
  verifiedDeposit: 0,
  remainingDue: 565,
  paymentStatus: 'PENDING',
  hasPaymentProof: true,
  amountClaimed: 65,
};

describe('order balance after payment proof submission', () => {
  it('deducts the claimed shipping deposit while the screenshot awaits review', () => {
    expect(getOrderPaymentSummary(pendingSummary)).toEqual({ depositCredit: 65, amountDue: 500 });
  });

  it('does not deduct shipping before a screenshot is attached', () => {
    expect(getOrderPaymentSummary({ ...pendingSummary, hasPaymentProof: false })).toEqual({
      depositCredit: 0,
      amountDue: 565,
    });
  });

  it('restores the full balance if the screenshot is rejected', () => {
    expect(getOrderPaymentSummary({ ...pendingSummary, paymentStatus: 'REJECTED' })).toEqual({
      depositCredit: 0,
      amountDue: 565,
    });
  });

  it('uses the verified deposit and stored balance after approval', () => {
    expect(getOrderPaymentSummary({
      ...pendingSummary,
      paymentStatus: 'VERIFIED',
      verifiedDeposit: 65,
      remainingDue: 500,
    })).toEqual({ depositCredit: 65, amountDue: 500 });
  });

  it('does not credit more than the required deposit', () => {
    expect(getOrderPaymentSummary({ ...pendingSummary, amountClaimed: 100 })).toEqual({
      depositCredit: 65,
      amountDue: 500,
    });
  });
});
