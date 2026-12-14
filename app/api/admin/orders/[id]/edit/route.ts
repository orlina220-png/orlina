import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { revalidateStorefrontStock } from '@/lib/catalog-cache';
import { requireAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { autoConfirmDepositOnOrderConfirmation, orderEditorRelations, orderEditSchema, orderStockDeltas, orderTotals, restockedStockDeltas } from '@/lib/order-editor';
import { roundEgp } from '@/lib/money';
import { releasesStock } from '@/lib/order-stock-status';
import { guardShippingTransition, syncAdminOrderConfirmation, WhatsAppOrderError } from '@/lib/whatsapp-orders';

class EditError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAdminSession();
    const { id } = await params;
    const parsed = orderEditSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid order details.' }, { status: 400 });
    const body = parsed.data;
    const stockChangedVariantIds = new Set<string>();
    const saved = await prisma.$transaction(async tx => {
      const order = await tx.order.findUnique({ where: { id }, include: { items: true, payment: true, whatsAppConfirmation: true } });
      if (!order) throw new EditError('Order not found.', 404);
      if (body.expectedUpdatedAt && body.expectedUpdatedAt !== order.updatedAt.toISOString()) throw new EditError('This order has changed. Reload the page before saving your edits.', 409);
      const claim = await tx.order.updateMany({ where: { id, updatedAt: order.updatedAt }, data: { updatedAt: new Date(Math.max(Date.now(), order.updatedAt.getTime() + 1)) } });
      if (!claim.count) throw new EditError('This order has changed. Reload and try again.', 409);
      const status = body.orderStatus ?? order.orderStatus;
      await guardShippingTransition(tx, order, status);
      const lines = body.items ?? order.items;
      // Cancelled, returned and refunded orders no longer hold their pieces (see order-stock-status).
      const wasReleased = releasesStock(order.orderStatus);
      const willRelease = releasesStock(status);
      const stockRestockedForLine = (line: typeof lines[number]) => {
        if (!willRelease) return false;
        if (!wasReleased) return body.restockCancelledItems ?? true;
        const original = line.id ? order.items.find(item => item.id === line.id) : undefined;
        return original?.colorVariantId === line.colorVariantId && original.stockRestocked;
      };
      const stockReservedForLine = (line: typeof lines[number]) => {
        if (!willRelease) return true;
        if (!wasReleased) return !(body.restockCancelledItems ?? true);
        const original = line.id ? order.items.find(item => item.id === line.id) : undefined;
        return original?.colorVariantId === line.colorVariantId && original.stockReserved && !original.stockRestocked;
      };
      const ids = lines.flatMap(item => item.id ? [item.id] : []);
      if (new Set(ids).size !== ids.length || ids.some(itemId => !order.items.some(item => item.id === itemId))) throw new EditError('Invalid order line. Reload and try again.');
      const variants = await tx.productColorVariant.findMany({
        where: { id: { in: [...new Set(lines.map(item => item.colorVariantId))] } },
        select: {
          id: true, productId: true, isAvailable: true, colorNameEn: true, colorNameAr: true, colorHex: true, sku: true,
          product: { select: {
            nameEn: true, nameAr: true, isPublished: true, isArchived: true,
            images: { orderBy: { displayOrder: 'asc' }, select: { url: true, colorVariantId: true, isMain: true } },
          } },
        },
      });
      for (const item of lines) {
        const variant = variants.find(v => v.id === item.colorVariantId);
        if (!variant || variant.productId !== item.productId) throw new EditError('The selected colour does not belong to this product.');
        const original = order.items.find(old => old.id === item.id);
        const sameVariant = original?.colorVariantId === item.colorVariantId;
        if ((!sameVariant || original && item.quantity > original.quantity || wasReleased && !willRelease) && (!variant.isAvailable || !variant.product.isPublished || variant.product.isArchived)) throw new EditError(`${variant.product.nameEn} (${variant.colorNameEn}) is unavailable.`);
      }
      let inventoryDeltas: [string, number][];
      if (!wasReleased && !willRelease) {
        inventoryDeltas = orderStockDeltas(order.items, lines, false, false);
      } else if (!wasReleased && willRelease) {
        inventoryDeltas = (body.restockCancelledItems ?? true)
          ? restockedStockDeltas([], order.items)
          : orderStockDeltas(order.items, lines, false, false);
      } else if (wasReleased && !willRelease) {
        inventoryDeltas = orderStockDeltas(order.items.filter(item => item.stockReserved && !item.stockRestocked), lines, false, false);
      } else {
        inventoryDeltas = orderStockDeltas(
          order.items.filter(item => item.stockReserved && !item.stockRestocked),
          lines.filter(stockReservedForLine),
          false,
          false,
        );
      }
      for (const [variantId, delta] of inventoryDeltas) {
        stockChangedVariantIds.add(variantId);
        if (delta > 0) {
          const result = await tx.productColorVariant.updateMany({ where: { id: variantId, stock: { gte: delta } }, data: { stock: { decrement: delta } } });
          if (!result.count) throw new EditError('Insufficient stock for one of the selected colours. Reduce the quantity or choose another colour.', 409);
        } else await tx.productColorVariant.update({ where: { id: variantId }, data: { stock: { increment: -delta }, restockedAt: new Date() } });
      }
      const shippingFee = body.shippingFee ?? order.shippingFee;
      const discountTotal = body.discountTotal ?? order.discountTotal;
      const requestedVerifiedDeposit = body.verifiedDeposit ?? order.verifiedDeposit;
      const totalsWithoutDeposit = orderTotals(lines, shippingFee, discountTotal, 0);
      // Preserve historical COD orders without deposits and older transfer orders
      // that required only shipping instead of the full order total.
      const requiresUpfrontPayment = order.paymentMethod !== 'COD' || order.requiredDeposit > 0 || order.paymentStatus !== 'NOT_REQUIRED';
      const isHistoricalShippingOnlyTransfer = order.paymentMethod !== 'COD'
        && order.requiredDeposit === order.shippingFee
        && order.finalTotal > order.shippingFee;
      const requiredDeposit = !requiresUpfrontPayment
        ? 0
        : order.paymentMethod === 'COD' || isHistoricalShippingOnlyTransfer
        ? shippingFee
        : totalsWithoutDeposit.finalTotal;
      const autoConfirmation = autoConfirmDepositOnOrderConfirmation({
        previousOrderStatus: order.orderStatus,
        nextOrderStatus: status,
        paymentStatus: order.payment?.status ?? order.paymentStatus,
        amountClaimed: order.payment?.amountClaimed ?? 0,
        finalTotal: totalsWithoutDeposit.finalTotal,
      });
      const verifiedDeposit = autoConfirmation?.verifiedDeposit ?? requestedVerifiedDeposit;
      const totals = orderTotals(lines, shippingFee, discountTotal, verifiedDeposit);
      const paymentStatus = autoConfirmation?.paymentStatus ?? (!requiresUpfrontPayment
        ? order.paymentStatus
        : requiredDeposit > 0 && verifiedDeposit >= requiredDeposit
        ? 'VERIFIED'
        : 'PENDING');
      const area = body.governorateCode && body.governorateCode !== order.governorateCode
        ? await tx.shippingGovernorate.findUnique({ where: { code: body.governorateCode } }) : null;
      if (body.governorateCode && body.governorateCode !== order.governorateCode && !area?.isActive) throw new EditError('Select an active shipping governorate.');
      if (body.items) {
        await tx.orderItem.deleteMany({ where: { orderId: id, id: { notIn: ids } } });
        for (const item of lines) {
          const original = order.items.find(old => old.id === item.id);
          const variant = variants.find(v => v.id === item.colorVariantId)!;
          const image = variant.product.images.find(image => image.colorVariantId === variant.id) ?? variant.product.images.find(image => image.isMain) ?? variant.product.images[0];
          const snapshot = original?.colorVariantId === variant.id ? {} : {
            productNameEn: variant.product.nameEn, productNameAr: variant.product.nameAr,
            colorNameEn: variant.colorNameEn, colorNameAr: variant.colorNameAr, colorHex: variant.colorHex, sku: variant.sku, productImage: image?.url ?? null,
          };
          const data = { productId: item.productId, colorVariantId: item.colorVariantId, unitPrice: item.unitPrice, quantity: item.quantity, subtotal: roundEgp(item.unitPrice * item.quantity), stockRestocked: stockRestockedForLine(item), stockReserved: stockReservedForLine(item), ...snapshot };
          if (original) await tx.orderItem.update({ where: { id: original.id }, data });
          else await tx.orderItem.create({ data: { ...data, orderId: id, productNameEn: variant.product.nameEn, productNameAr: variant.product.nameAr, colorNameEn: variant.colorNameEn, colorNameAr: variant.colorNameAr, colorHex: variant.colorHex, sku: variant.sku } });
        }
      }
      const scalarUpdates: Prisma.OrderUpdateInput = {};
      if (body.customerName !== undefined) scalarUpdates.customerName = body.customerName;
      if (body.primaryPhone !== undefined) scalarUpdates.primaryPhone = body.primaryPhone;
      if (body.secondaryPhone !== undefined) scalarUpdates.secondaryPhone = body.secondaryPhone;
      if (body.email !== undefined) scalarUpdates.email = body.email;
      if (body.city !== undefined) scalarUpdates.city = body.city;
      if (body.streetAddress !== undefined) scalarUpdates.streetAddress = body.streetAddress;
      if (body.buildingDetails !== undefined) scalarUpdates.buildingDetails = body.buildingDetails;
      if (body.deliveryNotes !== undefined) scalarUpdates.deliveryNotes = body.deliveryNotes;
      if (body.internalNotes !== undefined) scalarUpdates.internalNotes = body.internalNotes;

      // Moving between cancelled, returned and refunded keeps each piece's stock state as it is.
      if (!body.items && !(wasReleased && willRelease)) {
        await tx.orderItem.updateMany({
          where: { orderId: id },
          data: {
            stockRestocked: willRelease && !wasReleased ? body.restockCancelledItems ?? true : false,
            stockReserved: willRelease && !wasReleased ? !(body.restockCancelledItems ?? true) : !willRelease,
          },
        });
      }
      const changedMessageDetails = Object.entries(scalarUpdates).some(([key, value]) =>
        ['customerName', 'primaryPhone', 'city', 'streetAddress', 'buildingDetails'].includes(key) && value !== Reflect.get(order, key))
        || Boolean(area) || totals.finalTotal !== order.finalTotal || Boolean(body.items && (
          ids.length !== order.items.length || lines.some(line => !order.items.some(item => item.id === line.id
            && item.colorVariantId === line.colorVariantId && item.quantity === line.quantity))
        ));
      await syncAdminOrderConfirmation(tx, order, status, changedMessageDetails);
      await tx.order.update({ where: { id }, data: {
        ...scalarUpdates, ...totals, shippingFee, discountTotal, verifiedDeposit, paymentStatus, orderStatus: status,
        requiredDeposit,
        ...(area ? { governorateCode: area.code, governorateNameEn: area.nameEn, governorateNameAr: area.nameAr } : {}),
        ...(status === 'CANCELLED' ? { cancelledAt: order.cancelledAt ?? new Date(), cancellationReason: body.cancellationReason || order.cancellationReason || 'Cancelled by administrator' } : { cancelledAt: null, cancellationReason: null }),
      } });
      if (order.payment && (verifiedDeposit !== order.payment.amountVerified || paymentStatus !== order.payment.status)) {
        await tx.payment.update({
          where: { id: order.payment.id },
          data: {
            amountVerified: verifiedDeposit,
            status: paymentStatus,
            reviewerName: session.name,
            reviewerNotes: autoConfirmation ? 'Automatically confirmed when order status changed to confirmed.' : order.payment.reviewerNotes,
            reviewedAt: new Date(),
          },
        });
        if (autoConfirmation && order.payment.status !== 'VERIFIED') {
          await tx.paymentVerificationEvent.create({
            data: {
              paymentId: order.payment.id,
              previousStatus: order.payment.status,
              newStatus: 'VERIFIED',
              adminEmail: session.email,
              reason: 'Automatically confirmed when order status changed to confirmed.',
            },
          });
        }
      }
      const updated = await tx.order.findUniqueOrThrow({ where: { id }, include: orderEditorRelations });
      const before = { ...order };
      delete (before as Record<string, unknown>).payment;
      delete (before as Record<string, unknown>).whatsAppConfirmation;
      const after = { ...updated };
      delete (after as Record<string, unknown>).payment;
      await tx.adminAuditLog.create({ data: { adminEmail: session.email, action: 'ORDER_EDITED', entityType: 'Order', entityId: id, detailsJson: JSON.stringify({ orderNumber: order.orderNumber, before, after }) } });
      return updated;
    });
    revalidatePath('/admin/orders');
    revalidatePath(`/admin/orders/${id}`);
    // Storefront pages only change when stock moved; status/address/payment edits leave them as they are.
    await revalidateStorefrontStock(stockChangedVariantIds);
    return NextResponse.json({ success: true, order: saved });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update order.';
    const status = error instanceof EditError ? error.status : error instanceof WhatsAppOrderError ? 409 : message.startsWith('UNAUTHORIZED') ? 401 : error instanceof SyntaxError ? 400 : 500;
    if (status === 500) console.error('Order edit error:', error);
    return NextResponse.json({ error: status === 500 ? 'Could not save the order. Please try again.' : message }, { status });
  }
}
