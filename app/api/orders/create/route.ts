import { after, NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { calculateFinancials, roundEgp } from '@/lib/money';
import { PaymentProofTokenError, validateAndConsumeProofToken } from '@/lib/proof';
import { requiresShippingPrepayment } from '@/lib/shipping-prepayment';
import { decrementStockForOrder, InventoryUnavailableError } from '@/lib/inventory';
import { isValidEgyptianPhone, normalizeEgyptianPhone } from '@/lib/phone';
import { createNextOrderNumber } from '@/lib/order-number';
import { cartItemsSchema, CartQuoteError, quoteCart } from '@/lib/cart-quote';
import { dispatchWhatsAppOrderConfirmation, startWhatsAppConfirmation } from '@/lib/whatsapp-delivery';
import { WHATSAPP_CHECKOUT_SUBMIT_CONSENT } from '@/lib/whatsapp';
import { CONSENT_VERSION } from '@/lib/whatsapp-settings';
import { sendAdminOrderPush } from '@/lib/admin-push';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { revalidateStorefrontStock } from '@/lib/catalog-cache';
import { purchaseEventId, type MetaBrowserEvent } from '@/lib/analytics/meta-config';
import { ensureDeviceCookie, newDeviceId, readDeviceId, trustedClientIp } from '@/lib/request-identity';
import { deviceHash, identifierHash } from '@/lib/restrictions/identifiers';
import { CUSTOMER_RESTRICTED_MESSAGE } from '@/lib/restrictions/policy';
import {
  applyAccessMarker,
  assertNotRestrictedInTransaction,
  buildSubject,
  checkRestrictions,
  CustomerRestrictedError,
  recordBlockedAttempt,
  RestrictionCheckUnavailableError,
  type RestrictionMatch,
} from '@/lib/restrictions/enforcement';
import { buildPurchaseCustomData, buildPurchaseEvent, getMetaRequestContext, isMetaCapiConfigured, sendMetaEvents } from '@/lib/analytics/meta-capi';

export const maxDuration = 20;

const ORDER_SCOPES = ['ORDER', 'SITE'] as const;

/** Neutral refusal: never says why, which identifier matched or which restriction applies. */
async function restrictedResponse(matches: RestrictionMatch[]) {
  const response = NextResponse.json(
    { error: CUSTOMER_RESTRICTED_MESSAGE, code: 'CHECKOUT_UNAVAILABLE' },
    { status: 403, headers: { 'Cache-Control': 'private, no-store' } },
  );
  await applyAccessMarker(response, matches).catch(() => undefined);
  after(() => recordBlockedAttempt(matches, 'BLOCKED_ORDER'));
  return response;
}

async function replayOrder(idempotencyKey: string, primaryPhone: string) {
  const order = await prisma.order.findUnique({
    where: { idempotencyKey },
    select: { primaryPhone: true, orderNumber: true, trackingToken: true },
  });
  if (!order) return null;
  if (order.primaryPhone !== primaryPhone) {
    return NextResponse.json({ error: 'This checkout reference is already in use.' }, { status: 409 });
  }
  return NextResponse.json({ success: true, orderNumber: order.orderNumber, trackingToken: order.trackingToken });
}

async function createOrder(req: NextRequest) {
  let checkoutKey: string | undefined;
  let normalizedPrimary = '';
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid checkout request.' }, { status: 400 });
    }

    const {
      fullName,
      primaryPhone,
      secondaryPhone,
      governorateCode,
      city,
      streetAddress,
      buildingDetails,
      deliveryNotes,
      transferFromName,
      transferFromAccount,
      paymentMethod,
      proofUploadToken,
      items,
      idempotencyKey,
      expectedSubtotal,
      expectedShippingFee,
      expectedShippingPrepayment,
      whatsAppConsent,
      preferredLanguage,
    } = body;

    // 1. Validate customer input
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 3) {
      return NextResponse.json({ error: 'Please enter a valid full name.' }, { status: 400 });
    }

    if (typeof primaryPhone !== 'string' || !isValidEgyptianPhone(primaryPhone)) {
      return NextResponse.json({ error: 'Please enter a valid Egyptian mobile phone number.' }, { status: 400 });
    }

    normalizedPrimary = normalizeEgyptianPhone(primaryPhone);
    if (secondaryPhone && (typeof secondaryPhone !== 'string' || !isValidEgyptianPhone(secondaryPhone))) {
      return NextResponse.json({ error: 'Please enter a valid secondary phone number.' }, { status: 400 });
    }
    const normalizedSecondary = secondaryPhone ? normalizeEgyptianPhone(secondaryPhone) : null;

    if (!governorateCode || typeof governorateCode !== 'string') {
      return NextResponse.json({ error: 'Please select a valid Egyptian governorate.' }, { status: 400 });
    }

    if (typeof city !== 'string' || city.trim().length < 2) {
      return NextResponse.json({ error: 'Please enter your city or district.' }, { status: 400 });
    }

    if (typeof streetAddress !== 'string' || streetAddress.trim().length < 5) {
      return NextResponse.json({ error: 'Please provide a detailed delivery street address.' }, { status: 400 });
    }

    if (typeof buildingDetails !== 'string' || buildingDetails.trim().length < 2) {
      return NextResponse.json({ error: 'Please enter your building, floor, and apartment details.' }, { status: 400 });
    }

    if (!['COD', 'INSTAPAY', 'WALLET'].includes(paymentMethod)) {
      return NextResponse.json({ error: 'Invalid payment method selected.' }, { status: 400 });
    }

    if (paymentMethod !== 'COD') {
      if (typeof transferFromName !== 'string' || transferFromName.trim().length < 2 || transferFromName.trim().length > 200) {
        return NextResponse.json({ error: 'Please enter the name on the sending account.' }, { status: 400 });
      }

      if (typeof transferFromAccount !== 'string' || transferFromAccount.trim().length < 5 || transferFromAccount.trim().length > 200) {
        return NextResponse.json({ error: 'Please enter a valid sending account or wallet number.' }, { status: 400 });
      }
    }

    const parsedItems = cartItemsSchema.safeParse(items);
    if (!parsedItems.success) return NextResponse.json({ error: 'Check your cart items and quantities.' }, { status: 400 });
    if (expectedSubtotal !== undefined && (typeof expectedSubtotal !== 'number' || !Number.isFinite(expectedSubtotal) || expectedSubtotal < 0)) {
      return NextResponse.json({ error: 'Invalid checkout total.' }, { status: 400 });
    }
    if ((expectedShippingFee !== undefined && (typeof expectedShippingFee !== 'number' || !Number.isFinite(expectedShippingFee) || expectedShippingFee < 0)) ||
        (expectedShippingPrepayment !== undefined && typeof expectedShippingPrepayment !== 'boolean')) {
      return NextResponse.json({ error: 'Invalid checkout shipping details.' }, { status: 400 });
    }

    if (paymentMethod !== 'COD' && (typeof proofUploadToken !== 'string' || !proofUploadToken.trim())) {
      return NextResponse.json(
        { error: 'A payment screenshot is required.' },
        { status: 400 }
      );
    }

    // 3. Idempotency Guard
    if (idempotencyKey !== undefined && idempotencyKey !== null && (typeof idempotencyKey !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(idempotencyKey))) {
      return NextResponse.json({ error: 'Invalid checkout reference.' }, { status: 400 });
    }
    if (idempotencyKey) {
      checkoutKey = idempotencyKey;
      const replay = await replayOrder(idempotencyKey, normalizedPrimary);
      if (replay) return replay;
    }

    // 4. Customer restrictions: authoritative database check (never cached). Matches on the
    // normalized phones, the customer record, the checkout device cookie and the platform-supplied
    // client IP. Logging out or checking out as a guest cannot avoid the phone match.
    const deviceId = readDeviceId(req);
    const checkoutDeviceId = deviceId ?? newDeviceId();
    const checkoutIp = trustedClientIp(req.headers);
    const existingCustomer = await prisma.customer.findUnique({ where: { primaryPhone: normalizedPrimary }, select: { id: true } });
    const restrictionSubject = buildSubject({
      phones: [normalizedPrimary, normalizedSecondary],
      customerId: existingCustomer?.id,
      deviceId,
      ip: checkoutIp,
    });
    const restrictionCheck = await checkRestrictions(restrictionSubject, ORDER_SCOPES);
    if (restrictionCheck.matches.length) return restrictedResponse(restrictionCheck.matches);

    // 5. Fetch authoritative governorate shipping fee from database
    const governorate = await prisma.shippingGovernorate.findUnique({
      where: { code: governorateCode.toLowerCase().trim() },
      select: { code: true, nameEn: true, nameAr: true, shippingFee: true, isActive: true, requiresShippingPrepayment: true },
    });

    if (!governorate || !governorate.isActive) {
      return NextResponse.json(
        { error: 'Delivery is currently unavailable to the selected governorate.', code: 'SHIPPING_CHANGED' },
        { status: 400 }
      );
    }

    // Some governorates require COD customers to transfer the delivery fee first. The setting is
    // read from the database here, so a stale checkout page can never skip the receipt.
    const shippingPrepaymentRequired = requiresShippingPrepayment(governorate, paymentMethod);
    if ((expectedShippingFee !== undefined && roundEgp(expectedShippingFee) !== roundEgp(governorate.shippingFee)) ||
        (expectedShippingPrepayment !== undefined && expectedShippingPrepayment !== shippingPrepaymentRequired)) {
      return NextResponse.json({
        error: 'Delivery fees or payment requirements changed. Review the updated amount before placing your order.',
        code: 'SHIPPING_CHANGED',
      }, { status: 409 });
    }
    const requiresTransfer = paymentMethod !== 'COD' || shippingPrepaymentRequired;
    if (shippingPrepaymentRequired) {
      const prepaymentError = (error: string) => NextResponse.json(
        { error, code: 'SHIPPING_PREPAYMENT_REQUIRED' },
        { status: 400 },
      );
      if (typeof transferFromName !== 'string' || transferFromName.trim().length < 2 || transferFromName.trim().length > 200) {
        return prepaymentError(`Delivery to ${governorate.nameEn} requires the delivery fee in advance. Please enter the name on the sending account.`);
      }
      if (typeof transferFromAccount !== 'string' || transferFromAccount.trim().length < 5 || transferFromAccount.trim().length > 200) {
        return prepaymentError(`Delivery to ${governorate.nameEn} requires the delivery fee in advance. Please enter the sending account or wallet number.`);
      }
      if (typeof proofUploadToken !== 'string' || !proofUploadToken.trim()) {
        return prepaymentError(`Delivery to ${governorate.nameEn} requires the delivery fee in advance. Upload the transfer screenshot to place your order.`);
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      // Re-check under a per-phone advisory lock shared with restriction creation, so a block that
      // commits before this order is always seen and a block committed after it cannot race it.
      if (restrictionCheck.installed) await assertNotRestrictedInTransaction(tx, restrictionSubject, ORDER_SCOPES);

      // Prices, active promotions and stock are resolved server-side at order time.
      const quote = await quoteCart(parsedItems.data, tx);
      if (expectedSubtotal !== undefined && Math.round(expectedSubtotal * 100) !== Math.round(quote.total * 100)) {
        throw new CartQuoteError('Prices or offers changed. Review the updated total and place your order again.', 409, 'PRICE_CHANGED');
      }
      const validatedItems = quote.lines.map(line => ({ ...line, unitPrice: roundEgp(line.subtotal / line.quantity) }));
      const financials = calculateFinancials({
        items: validatedItems,
        shippingFee: governorate.shippingFee,
        discountTotal: quote.discountTotal,
        paymentMethod,
        shippingPrepaymentRequired,
      });

      // A. Validate upfront transfer proof (full total, or the delivery fee for prepay governorates)
      const proofRecord = requiresTransfer
        ? await validateAndConsumeProofToken(proofUploadToken, tx)
        : null;

      // The quote already validated these variants in this transaction. The conditional
      // decrement checks availability again as it acquires each stock row's write lock.
      await decrementStockForOrder(validatedItems.map(({ productId, colorVariantId, quantity }) => ({ productId, colorVariantId, quantity })), tx, 'validated-quote');

      // C. Upsert customer
      let customer = await tx.customer.findUnique({
        where: { primaryPhone: normalizedPrimary },
        select: { id: true },
      });

      if (!customer) {
        customer = await tx.customer.create({
          data: {
            fullName: fullName.trim(),
            primaryPhone: normalizedPrimary,
            secondaryPhone: normalizedSecondary,
            email: '',
            totalSpent: 0,
            ordersCount: 1,
          },
          select: { id: true },
        });
      } else {
        await tx.customer.update({
          where: { id: customer.id },
          data: {
            ordersCount: { increment: 1 },
            fullName: fullName.trim(), // update latest name
          },
        });
      }

      // D. Generate a sequential order number & tracking token
      const orderNumber = await createNextOrderNumber(tx);
      const trackingToken = crypto.randomBytes(16).toString('hex');

      // E. Create order
      const initialOrderStatus = 'PENDING';
      const initialPaymentStatus = requiresTransfer ? 'PENDING' : 'NOT_REQUIRED';
      const verifiedDeposit = 0;
      const remainingDue = roundEgp(financials.finalTotal - verifiedDeposit);

      const order = await tx.order.create({
        data: {
          orderNumber,
          customerId: customer.id,
          customerName: fullName.trim(),
          primaryPhone: normalizedPrimary,
          secondaryPhone: normalizedSecondary,
          email: '',
          governorateCode: governorate.code,
          governorateNameEn: governorate.nameEn,
          governorateNameAr: governorate.nameAr,
          city: city.trim(),
          streetAddress: streetAddress.trim(),
          buildingDetails: buildingDetails.trim(),
          deliveryNotes: typeof deliveryNotes === 'string' ? deliveryNotes.trim() || null : null,
          orderStatus: initialOrderStatus,
          paymentStatus: initialPaymentStatus,
          paymentMethod,
          internalNotes: quote.appliedOffer ? 'Promotion: ' + quote.appliedOffer.nameEn + ' | ' + quote.appliedOffer.descriptionEn + ' | Savings: ' + quote.discountTotal + ' EGP' : null,
          subtotal: financials.subtotal,
          discountTotal: financials.discountTotal,
          shippingFee: financials.shippingFee,
          finalTotal: financials.finalTotal,
          requiredDeposit: financials.requiredDeposit,
          verifiedDeposit,
          remainingDue,
          trackingToken,
          idempotencyKey: idempotencyKey || null,
          ...(restrictionCheck.installed && { clientDeviceHash: deviceHash(checkoutDeviceId) }),
          ...(restrictionCheck.installed && checkoutIp && { clientIpHash: identifierHash('IP', checkoutIp) }),
          items: {
            create: validatedItems.map((item) => ({
              productId: item.productId,
              colorVariantId: item.colorVariantId,
              productNameEn: item.productNameEn,
              productNameAr: item.productNameAr,
              colorNameEn: item.colorNameEn,
              colorNameAr: item.colorNameAr,
              colorHex: item.colorHex,
              sku: item.sku,
              unitPrice: item.unitPrice,
              quantity: item.quantity,
              subtotal: item.subtotal,
              productImage: item.imageUrl,
              stockRestocked: false,
              stockReserved: true,
            })),
          },
        },
      });

      const consentVersion = whatsAppConsent === WHATSAPP_CHECKOUT_SUBMIT_CONSENT ? WHATSAPP_CHECKOUT_SUBMIT_CONSENT
        : whatsAppConsent === true ? CONSENT_VERSION : null;
      const whatsAppQueued = Boolean(consentVersion && await startWhatsAppConfirmation(tx, order.id, normalizedPrimary, preferredLanguage, consentVersion));

      // E. Create Payment record
      const payment = await tx.payment.create({
        data: {
          orderId: order.id,
          method: paymentMethod,
          amountClaimed: financials.claimedDeposit,
          amountVerified: verifiedDeposit,
          transferFromName: requiresTransfer ? transferFromName.trim() : null,
          transferFromAccount: requiresTransfer ? transferFromAccount.trim() : null,
          status: initialPaymentStatus,
        },
      });

      if (proofRecord) {
        const claim = await tx.paymentProof.updateMany({
          where: { id: proofRecord.proofId, paymentId: null, isUsed: false, expiresAt: { gt: new Date() } },
          data: { paymentId: payment.id, isUsed: true },
        });
        if (claim.count !== 1) throw new PaymentProofTokenError('This screenshot reference is no longer available. Please upload the receipt again.');
      }

      // F. In-dashboard notification for admin
      await tx.notification.create({
        data: {
          type: 'NEW_ORDER',
          titleEn: `New Order #${orderNumber}`,
          titleAr: `طلب جديد #${orderNumber}`,
          messageEn: `${fullName.trim()} placed order for ${financials.finalTotal} EGP via ${paymentMethod}${shippingPrepaymentRequired ? ` (delivery fee ${financials.requiredDeposit} EGP transferred in advance)` : ''}.`,
          messageAr: `قام ${fullName.trim()} بطلب بقيمة ${financials.finalTotal} ج.م عبر ${paymentMethod}${shippingPrepaymentRequired ? ` (تم تحويل مصاريف الشحن ${financials.requiredDeposit} ج.م مقدمًا)` : ''}.`,
          orderId: order.id,
          isRead: false,
        },
      });

      return {
        order,
        financials,
        proofRecord,
        lines: validatedItems,
        productSlugs: quote.productSlugs,
        whatsAppQueued,
      };
    }, { timeout: 15000 });

    // Stock just moved: refresh only the sold products' pages and the listings so "Only N left"
    // and sold-out states are current. Never let a cache refresh failure affect the placed order.
    try {
      await revalidateStorefrontStock(parsedItems.data.map((item) => item.colorVariantId), result.productSlugs);
    } catch (err) {
      console.error('Storefront revalidation after order failed:', err instanceof Error ? err.message : err);
    }

    // Meta Purchase policy: one Purchase per newly created order (every payment method, including COD),
    // sent only here after the order transaction commits. Idempotent replays above return early and
    // never reach this point. The event ID is derived from the order ID, so the browser copy and any
    // retry are deduplicated by Meta. Requires the visitor's advertising consent.
    const metaContext = getMetaRequestContext(req);
    const metaPurchaseId = purchaseEventId(result.order.id);
    const metaPurchaseInput = {
      order: { ...result.order, createdAt: new Date() },
      lines: result.lines.map((line) => ({ colorVariantId: line.colorVariantId, quantity: line.quantity, subtotal: line.subtotal })),
    };
    const metaPurchase: MetaBrowserEvent | null = metaContext.marketingAllowed
      ? { eventName: 'Purchase', eventId: metaPurchaseId, customData: buildPurchaseCustomData(metaPurchaseInput.order, metaPurchaseInput.lines) }
      : null;
    const sendMetaPurchase = metaContext.marketingAllowed && isMetaCapiConfigured();

    after(async () => {
      await Promise.all([
        sendMetaPurchase
          ? sendMetaEvents([buildPurchaseEvent({ ...metaPurchaseInput, eventId: metaPurchaseId, context: metaContext })], { logSuccess: true })
            .catch(() => console.error('[Meta CAPI] Unexpected Purchase dispatch error'))
          : Promise.resolve(),
        sendAdminOrderPush({
          orderId: result.order.id,
          orderNumber: result.order.orderNumber,
          customerName: result.order.customerName,
          finalTotal: result.order.finalTotal,
          paymentMethod: result.order.paymentMethod,
        }).catch((err) => console.error('[Admin push] Unexpected dispatch error:', err)),
        result.whatsAppQueued ? dispatchWhatsAppOrderConfirmation(result.order.id).catch(() => console.error(
          JSON.stringify({ event: 'whatsapp_checkout_dispatch_failed' }),
        )) : Promise.resolve(),
      ]);
    });

    const response = NextResponse.json({
      success: true,
      orderId: result.order.id,
      paymentProofId: result.proofRecord?.proofId || null,
      orderNumber: result.order.orderNumber,
      trackingToken: result.order.trackingToken,
      orderStatus: result.order.orderStatus,
      paymentStatus: result.order.paymentStatus,
      finalTotal: result.order.finalTotal,
      paymentMethod: result.order.paymentMethod,
      requiredDeposit: result.order.requiredDeposit,
      remainingDue: result.order.remainingDue,
      expectedRemainingDue: result.financials.expectedRemainingDue,
      metaPurchase,
    });
    // Later orders from this browser can be linked to the same checkout device.
    if (restrictionCheck.installed) ensureDeviceCookie(req, response, checkoutDeviceId);
    return response;
  } catch (err: unknown) {
    if (err instanceof CustomerRestrictedError) return restrictedResponse(err.matches);
    if (err instanceof RestrictionCheckUnavailableError) {
      return NextResponse.json(
        { error: 'We could not verify your order right now. Please try again in a moment.' },
        { status: 503, headers: { 'Cache-Control': 'private, no-store', 'Retry-After': '10' } },
      );
    }
    const proofConflict = err instanceof PaymentProofTokenError;
    const writeConflict = err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
    if (checkoutKey && (proofConflict || writeConflict || err instanceof CartQuoteError || err instanceof InventoryUnavailableError)) {
      const replay = await replayOrder(checkoutKey, normalizedPrimary).catch(() => null);
      if (replay) return replay;
    }
    if (err instanceof CartQuoteError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    if (proofConflict) return NextResponse.json({ error: err.message, code: 'PROOF_UNAVAILABLE' }, { status: 409 });
    // Another customer bought the last unit first; the transaction rolled back, so nothing was charged.
    if (err instanceof InventoryUnavailableError) return NextResponse.json({ error: err.message, code: 'OUT_OF_STOCK' }, { status: 409 });
    console.error('Order creation error:', err instanceof Error ? err.name : 'UnknownError');
    return NextResponse.json(
      { error: 'An unexpected error occurred while placing your order.' },
      { status: 500 }
    );
  }
}

export const POST = withDatabaseDiagnostics('api.orders.create', createOrder);
