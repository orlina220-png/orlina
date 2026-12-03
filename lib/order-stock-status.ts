/**
 * Order statuses where the pieces are no longer held for the customer: the order was cancelled,
 * or the shipment came back (returned / refunded). Moving an order into one of these asks the
 * admin whether to put the pieces back in stock; pieces left out can be restocked later from
 * Products. Moving between these statuses (e.g. Returned → Refunded) never touches stock again.
 */
export const STOCK_RELEASED_STATUSES = ['CANCELLED', 'RETURNED', 'REFUNDED'] as const;

export function releasesStock(status: string | null | undefined): boolean {
  return STOCK_RELEASED_STATUSES.some((released) => released === status);
}

/** Wording for the "put the pieces back in stock?" question and the result message. */
export function restockCopy(status: string, count = 1) {
  const orders = count === 1 ? 'this order’s' : 'the selected orders’';
  if (status === 'CANCELLED') {
    return {
      title: count === 1 ? 'Restock Order Items?' : 'Restock Cancelled Orders?',
      message: `Return ${orders} items back to inventory stock?\n\nChoose "Restock to Inventory" to restore stock levels, or "Leave Out of Stock" to keep them depleted.`,
      done: (restocked: boolean) => restocked ? 'cancelled and items returned to stock' : 'cancelled. Items remain out of stock and can be restocked from Products',
    };
  }
  const label = status === 'REFUNDED' ? 'refunded' : 'returned';
  return {
    title: 'Return Items to Stock?',
    message: `The ${count === 1 ? 'order is' : 'orders are'} marked ${label}. Put ${orders} items back into inventory so they can be sold again?\n\nChoose "Restock to Inventory" if the pieces are back and sellable, or "Leave Out of Stock" if they are damaged or not back yet.`,
    done: (restocked: boolean) => restocked ? `marked ${label} and items returned to stock` : `marked ${label}. Items remain out of stock and can be restocked from Products`,
  };
}
