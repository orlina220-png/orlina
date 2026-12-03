import { roundEgp } from './money';

interface OrderPaymentSummaryInput {
  finalTotal: number;
  requiredDeposit: number;
  verifiedDeposit: number;
  remainingDue: number;
  paymentStatus: string;
  hasPaymentProof: boolean;
  amountClaimed: number;
}

export function getOrderPaymentSummary({
  finalTotal,
  requiredDeposit,
  verifiedDeposit,
  remainingDue,
  paymentStatus,
  hasPaymentProof,
  amountClaimed,
}: OrderPaymentSummaryInput) {
  if (paymentStatus === 'VERIFIED') {
    return { depositCredit: verifiedDeposit, amountDue: remainingDue };
  }

  if (paymentStatus === 'REJECTED' || !hasPaymentProof) {
    return { depositCredit: 0, amountDue: remainingDue };
  }

  const depositCredit = roundEgp(Math.min(
    Math.max(0, requiredDeposit),
    Math.max(0, amountClaimed),
  ));

  return {
    depositCredit,
    amountDue: roundEgp(Math.max(0, finalTotal - depositCredit)),
  };
}
