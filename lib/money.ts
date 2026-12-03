/**
 * ORLINA Financial Calculation & EGP Currency Rules Engine
 *
 * Rules:
 * 1. Precision: EGP amounts rounded to 2 decimal places.
 * 2. COD requires no upfront payment, except the delivery fee in governorates
 *    marked for shipping prepayment; InstaPay and Mobile Wallet require the
 *    full order total upfront.
 * 3. Only verified payments reduce remainingDue.
 */

export interface OrderItemCalculationInput {
  unitPrice: number;
  quantity: number;
  subtotal?: number;
}

export interface FinancialBreakdownInput {
  items: OrderItemCalculationInput[];
  shippingFee: number;
  discountTotal?: number;
  paymentMethod: 'COD' | 'INSTAPAY' | 'WALLET';
  verifiedDeposit?: number;
  /** COD only: the governorate requires the delivery fee to be transferred before ordering. */
  shippingPrepaymentRequired?: boolean;
}

export interface FinancialBreakdownResult {
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  finalTotal: number;
  requiredDeposit: number;
  claimedDeposit: number;
  verifiedDeposit: number;
  expectedRemainingDue: number; // assuming proof will be verified
  actualRemainingDue: number;   // based strictly on verifiedDeposit
  paymentMethod: 'COD' | 'INSTAPAY' | 'WALLET';
}

export function roundEgp(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function formatEgp(amount: number, locale: 'en' | 'ar' = 'en'): string {
  const rounded = roundEgp(amount);
  if (locale === 'ar') {
    return `${rounded.toLocaleString('ar-EG', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ج.م`;
  }
  return `${rounded.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} EGP`;
}

export function calculateFinancials(input: FinancialBreakdownInput): FinancialBreakdownResult {
  const subtotal = roundEgp(
    input.items.reduce((sum, item) => sum + roundEgp(item.subtotal ?? item.unitPrice * item.quantity), 0)
  );

  const discountTotal = roundEgp(Math.max(0, input.discountTotal || 0));
  const shippingFee = roundEgp(Math.max(0, input.shippingFee));

  // finalTotal = subtotal - discounts + shippingFee
  const productBalance = roundEgp(Math.max(0, subtotal - discountTotal));
  const finalTotal = roundEgp(productBalance + shippingFee);

  const requiredDeposit = input.paymentMethod !== 'COD'
    ? finalTotal
    : input.shippingPrepaymentRequired ? shippingFee : 0;
  const claimedDeposit = requiredDeposit;

  const verifiedDeposit = roundEgp(Math.max(0, input.verifiedDeposit || 0));

  // If verified, remaining due is finalTotal - verifiedDeposit
  // Expected remaining due after the required upfront amount is verified.
  const expectedRemainingDue = roundEgp(Math.max(0, finalTotal - requiredDeposit));

  const actualRemainingDue = roundEgp(Math.max(0, finalTotal - verifiedDeposit));

  return {
    subtotal,
    discountTotal,
    shippingFee,
    finalTotal,
    requiredDeposit,
    claimedDeposit,
    verifiedDeposit,
    expectedRemainingDue,
    actualRemainingDue,
    paymentMethod: input.paymentMethod,
  };
}
