/**
 * Some governorates require cash-on-delivery customers to transfer the delivery fee before the
 * order is placed. Transfer methods (InstaPay, wallets) already prepay the full total, so the rule
 * only changes COD orders, and only when there is a fee to collect.
 */
export interface ShippingPrepaymentArea {
  shippingFee: number;
  requiresShippingPrepayment?: boolean | null;
}

export function requiresShippingPrepayment(
  governorate: ShippingPrepaymentArea | null | undefined,
  paymentMethod: string,
): boolean {
  return paymentMethod === 'COD'
    && Boolean(governorate?.requiresShippingPrepayment)
    && (governorate?.shippingFee ?? 0) > 0;
}
