import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { roundEgp } from './money';

export const orderEditorRelations = {
  items: true,
  payment: { include: { proof: { select: { id: true, originalFileName: true, fileSizeBytes: true } } } },
} satisfies Prisma.OrderInclude;

export const orderCatalogSelect = {
  id: true, nameEn: true, nameAr: true, basePrice: true, discountPrice: true,
  colorVariants: {
    orderBy: { displayOrder: 'asc' },
    select: { id: true, sku: true, colorNameEn: true, colorNameAr: true, colorHex: true, stock: true, priceOverride: true, isAvailable: true },
  },
  images: {
    orderBy: { displayOrder: 'asc' },
    select: { url: true, isMain: true, colorVariantId: true },
  },
} satisfies Prisma.ProductSelect;

export type EditorOrder = Prisma.OrderGetPayload<{ include: typeof orderEditorRelations }>;
export type OrderCatalogProduct = Prisma.ProductGetPayload<{ select: typeof orderCatalogSelect }>;
export type OrderShippingArea = { code: string; nameEn: string; nameAr: string; shippingFee: number; isActive: boolean };
export const ORDER_STATUSES = ['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED', 'REFUNDED'] as const;
const money = z.number().finite().min(0).max(100000000).transform(roundEgp);
const optionalText = z.string().trim().max(3000).nullable().optional();
export const orderEditSchema = z.object({
  expectedUpdatedAt: z.string().datetime().optional(),
  orderStatus: z.enum(ORDER_STATUSES).optional(),
  restockCancelledItems: z.boolean().optional(),
  customerName: z.string().trim().min(1).max(200).optional(),
  primaryPhone: z.string().trim().min(1).max(40).optional(),
  secondaryPhone: optionalText,
  email: z.string().trim().max(254).pipe(z.union([z.literal(''), z.email()])).optional(),
  governorateCode: z.string().min(1).max(80).optional(),
  city: z.string().trim().min(1).max(300).optional(),
  streetAddress: z.string().trim().min(1).max(1000).optional(),
  buildingDetails: optionalText, deliveryNotes: optionalText, internalNotes: optionalText, cancellationReason: optionalText,
  shippingFee: money.optional(), discountTotal: money.optional(), verifiedDeposit: money.optional(),
  items: z.array(z.object({
    id: z.string().optional(), productId: z.string().min(1), colorVariantId: z.string().min(1),
    quantity: z.number().int().min(1).max(10000), unitPrice: money,
  })).min(1, 'An order needs at least one product.').max(100).optional(),
}).strict();
export type OrderEditInput = z.infer<typeof orderEditSchema>;
export type OrderLineDraft = NonNullable<OrderEditInput['items']>[number] & {
  key: string; productNameEn: string; colorNameEn: string; colorNameAr: string; colorHex: string; productImage: string | null;
};
export function orderTotals(items: { quantity: number; unitPrice: number }[], shippingFee: number, discountTotal: number, verifiedDeposit: number) {
  const subtotal = roundEgp(items.reduce((sum, item) => sum + roundEgp(item.quantity * item.unitPrice), 0));
  const finalTotal = roundEgp(Math.max(0, subtotal - discountTotal) + shippingFee);
  return { subtotal, finalTotal, remainingDue: roundEgp(Math.max(0, finalTotal - verifiedDeposit)) };
}
export function autoConfirmDepositOnOrderConfirmation(input: {
  previousOrderStatus: string;
  nextOrderStatus: string;
  paymentStatus: string;
  amountClaimed: number;
  finalTotal: number;
}) {
  if (
    input.previousOrderStatus === 'CONFIRMED' ||
    input.nextOrderStatus !== 'CONFIRMED' ||
    !['PENDING', 'PENDING_REVIEW'].includes(input.paymentStatus) ||
    input.amountClaimed <= 0
  ) {
    return null;
  }

  const verifiedDeposit = roundEgp(input.amountClaimed);
  return {
    paymentStatus: 'VERIFIED' as const,
    verifiedDeposit,
    remainingDue: roundEgp(Math.max(0, input.finalTotal - verifiedDeposit)),
  };
}
// Positive deltas consume inventory; negative deltas return inventory.
export function orderStockDeltas(before: { colorVariantId: string; quantity: number }[], after: { colorVariantId: string; quantity: number }[], wasCancelled: boolean, isCancelled: boolean) {
  const deltas = new Map<string, number>();
  if (!wasCancelled) before.forEach(item => deltas.set(item.colorVariantId, (deltas.get(item.colorVariantId) || 0) - item.quantity));
  if (!isCancelled) after.forEach(item => deltas.set(item.colorVariantId, (deltas.get(item.colorVariantId) || 0) + item.quantity));
  return [...deltas].filter(([, delta]) => delta !== 0);
}

export function restockedStockDeltas(
  before: { colorVariantId: string; quantity: number }[],
  after: { colorVariantId: string; quantity: number }[],
) {
  const deltas = new Map<string, number>();
  before.forEach(item => deltas.set(item.colorVariantId, (deltas.get(item.colorVariantId) || 0) + item.quantity));
  after.forEach(item => deltas.set(item.colorVariantId, (deltas.get(item.colorVariantId) || 0) - item.quantity));
  return [...deltas].filter(([, delta]) => delta !== 0);
}
