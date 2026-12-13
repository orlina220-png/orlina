import { createHmac, randomUUID } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// This suite deliberately refuses non-loopback databases and requires an explicit test URL.
const qa = vi.hoisted(() => {
  const url = process.env.WHATSAPP_TEST_DATABASE_URL;
  if (url) {
    const parsed = new URL(url);
    if (!['127.0.0.1', 'localhost'].includes(parsed.hostname) || !/^\/orlina_whatsapp_[a-z0-9_]+$/.test(parsed.pathname)) {
      throw new Error('WhatsApp integration tests require a disposable local orlina_whatsapp_* database.');
    }
    process.env.DATABASE_URL = url;
    process.env.DIRECT_URL = url;
  }
  return { url, after: [] as Array<() => Promise<void>>, admin: true };
});

vi.mock('next/server', async original => ({ ...await original<typeof import('next/server')>(), after: (task: () => Promise<void>) => qa.after.push(task) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/catalog-cache', () => ({ revalidateStorefrontStock: vi.fn(async () => undefined) }));
vi.mock('@/lib/admin-push', () => ({ sendAdminOrderPush: vi.fn(async () => undefined) }));
vi.mock('@/lib/auth', () => {
  const admin = { role: 'ADMIN', email: 'qa@example.invalid', name: 'Synthetic Admin', userId: 'qa' };
  return { getAdminSession: async () => qa.admin ? admin : null, requireAdminSession: async () => {
    if (!qa.admin) throw new Error('UNAUTHORIZED');
    return admin;
  } };
});

import { POST as checkout } from '@/app/api/orders/create/route';
import { POST as webhook } from '@/app/api/webhooks/whatsapp/route';
import { POST as orderAction } from '@/app/api/admin/orders/[id]/whatsapp/route';
import { POST as bulkStatus } from '@/app/api/admin/orders/bulk-status/route';
import { POST as settingsAction } from '@/app/api/admin/whatsapp/settings/route';
import { GET as cron } from '@/app/api/internal/whatsapp/jobs/route';
import { prisma } from '@/lib/prisma';
import { dispatchWhatsAppOrderConfirmation, prepareDueWhatsAppOrders } from '@/lib/whatsapp-delivery';
import { getWhatsAppSettings, HOUR, WHATSAPP_SETTINGS_KEY } from '@/lib/whatsapp-settings';
import { getWhatsAppSummary } from '@/lib/whatsapp-admin';
import { whatsappResendUnavailable } from '@/lib/whatsapp-orders';
import { WHATSAPP_CHECKOUT_SUBMIT_CONSENT } from '@/lib/whatsapp';

const origin = 'https://orlina.example';
const secret = 'synthetic-whatsapp-secret';
const customerPhone = '01000000991';
const digits = '201000000991';
const runKey = `waqa-${randomUUID()}`;
const testPhoneId = '99441';
const testWabaId = '99442';
let variantId: string;
let sender: ReturnType<typeof vi.fn>;

function request(path: string, body: object) {
  return new NextRequest(`${origin}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

async function configure(changes = {}) {
  const value = JSON.stringify({ enabled: true, automaticConfirmation: true, defaultLanguage: 'ar', ...changes });
  await prisma.siteSetting.upsert({ where: { key: WHATSAPP_SETTINGS_KEY }, create: { key: WHATSAPP_SETTINGS_KEY, value }, update: { value } });
}

async function place(options: Record<string, unknown> = {}) {
  const checkoutInput = {
    fullName: 'WhatsApp QA', primaryPhone: customerPhone, governorateCode: runKey, city: 'Cairo', streetAddress: '12 Synthetic Street',
    buildingDetails: 'Unit 1', paymentMethod: 'COD', items: [{ colorVariantId: variantId, quantity: 1 }], whatsAppConsent: true,
    preferredLanguage: 'en', idempotencyKey: `${runKey}-${randomUUID()}`, ...options,
  };
  const response = await checkout(request('/api/orders/create', checkoutInput));
  expect(response.status).toBe(200);
  const result = await response.json();
  const order = await prisma.order.findUniqueOrThrow({ where: { idempotencyKey: String(checkoutInput.idempotencyKey) }, include: { whatsAppConfirmation: true } });
  return { ...order, result, checkoutInput };
}

async function send(orderId: string) {
  await dispatchWhatsAppOrderConfirmation(orderId);
  const [, init] = sender.mock.calls.at(-1)!;
  const body = JSON.parse(init.body);
  return { body, job: await prisma.whatsAppMessage.findUniqueOrThrow({ where: { id: body.biz_opaque_callback_data } }) };
}

type Sent = Awaited<ReturnType<typeof send>>;
function button(sent: Sent, action: 'confirm' | 'cancel', overrides = {}) {
  return { id: `inbound-${randomUUID()}`, from: digits, timestamp: String(Math.floor(Date.now() / 1000)), type: 'button',
    context: { id: sent.job.messageId }, button: { payload: sent.body.template.components[action === 'confirm' ? 1 : 2].parameters[0].payload, text: 'Ignored visible button text' }, ...overrides };
}

async function incoming(value: { messages?: object[]; statuses?: object[] }, businessId = testWabaId, phoneId = testPhoneId) {
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: businessId, changes: [{ field: 'messages', value: {
    metadata: { phone_number_id: phoneId }, ...value,
  } }] }] });
  const signature = createHmac('sha256', secret).update(body).digest('hex');
  const response = await webhook(new Request(`${origin}/api/webhooks/whatsapp`, { method: 'POST', body, headers: { 'x-hub-signature-256': `sha256=${signature}` } }));
  expect(response.status).toBe(200);
}

function state(orderId: string) {
  return prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { whatsAppConfirmation: true, payment: true, items: true } });
}

function stock() {
  return prisma.productColorVariant.findUniqueOrThrow({ where: { id: variantId } }).then(variant => variant.stock);
}

describe.skipIf(!qa.url)('WhatsApp order workflow with PostgreSQL and signed webhooks', () => {
  beforeAll(async () => {
    const product = await prisma.product.create({ data: { slug: runKey, nameEn: 'QA Bag', nameAr: 'حقيبة', descriptionEn: 'QA', descriptionAr: 'اختبار', basePrice: 100,
      colorVariants: { create: { sku: runKey, colorNameEn: 'Rose', colorNameAr: 'وردي', colorHex: '#a87b89', stock: 100 } } }, include: { colorVariants: true } });
    variantId = product.colorVariants[0].id;
    await prisma.shippingGovernorate.create({ data: { code: runKey, nameEn: 'Cairo QA', nameAr: 'القاهرة', shippingFee: 30 } });
  });

  beforeEach(async () => {
    qa.admin = true;
    qa.after.length = 0;
    for (const [key, value] of Object.entries({ WHATSAPP_ACCESS_TOKEN: 'synthetic-only', WHATSAPP_PHONE_NUMBER_ID: testPhoneId,
      WHATSAPP_BUSINESS_ACCOUNT_ID: testWabaId, WHATSAPP_APP_SECRET: secret, WHATSAPP_WEBHOOK_VERIFY_TOKEN: 'qa-verify', WHATSAPP_TEMPLATE_NAME: 'orlina_order_confirmation_v1',
      WHATSAPP_TEMPLATE_LANGUAGE: '', META_WHATSAPP_TEMPLATE_LANGUAGE: '',
      CRON_SECRET: 'qa-scheduler-secret', META_PIXEL_ID: '', NEXT_PUBLIC_META_PIXEL_ID: '', META_ACCESS_TOKEN: '' })) vi.stubEnv(key, value);
    sender = vi.fn(async () => Response.json({ messages: [{ id: `wamid.${randomUUID()}` }] }));
    vi.stubGlobal('fetch', sender);
    await configure();
  });

  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('accepts the approved Arabic-only fallback and uses it for an English checkout', async () => {
    const name = 'orlina_order_confirmation';
    vi.stubEnv('WHATSAPP_TEMPLATE_NAME', '');
    vi.stubEnv('META_WHATSAPP_TEMPLATE_NAME', name);
    vi.stubEnv('META_WHATSAPP_TEMPLATE_LANGUAGE', 'ar');
    sender.mockResolvedValueOnce(Response.json({ data: [{ id: testPhoneId }] }));
    sender.mockResolvedValueOnce(Response.json({ data: [{
      name, language: 'ar', status: 'APPROVED', category: 'UTILITY', parameter_format: 'POSITIONAL',
      components: [
        { type: 'BODY', text: 'أهلاً {{1}}. تفاصيل الطلب {{2}}: {{3}}، الإجمالي {{4}}، الدفع {{5}}، العنوان {{6}}. يرجى الرد.' },
        { type: 'BUTTONS', buttons: [
          { type: 'QUICK_REPLY', text: 'تأكيد الطلب' }, { type: 'QUICK_REPLY', text: 'إلغاء الطلب' },
        ] },
      ],
    }] }));
    const settings = await getWhatsAppSettings();
    const saved = await settingsAction(request('/api/admin/whatsapp/settings', { action: 'save', settings }));
    expect(saved.status).toBe(200);

    const order = await place({ preferredLanguage: 'en', whatsAppConsent: WHATSAPP_CHECKOUT_SUBMIT_CONSENT });
    expect(order.whatsAppConfirmation?.consentVersion).toBe(WHATSAPP_CHECKOUT_SUBMIT_CONSENT);
    const sent = await send(order.id);
    expect(sent.body.template).toMatchObject({ name, language: { code: 'ar' } });
    await incoming({ messages: [button(sent, 'confirm')] });
    const acknowledgment = await prisma.whatsAppMessage.findFirstOrThrow({ where: { orderId: order.id, kind: 'ACK_CONFIRMED' } });
    expect(acknowledgment.language).toBe('ar');
  });

  it('queues checkout consent atomically, deduplicates sends, and confirms an authenticated button response once', async () => {
    const order = await place();
    expect(order.whatsAppConfirmation).toMatchObject({ responseStatus: 'PENDING', consentPhone: `+${digits}`, language: 'en_US' });
    const replay = await checkout(request('/api/orders/create', order.checkoutInput));
    expect((await replay.json()).orderNumber).toBe(order.orderNumber);
    expect(await prisma.whatsAppMessage.count({ where: { orderId: order.id } })).toBe(1);
    await Promise.all([dispatchWhatsAppOrderConfirmation(order.id), dispatchWhatsAppOrderConfirmation(order.id)]);
    expect(sender).toHaveBeenCalledOnce();
    const sent = await send(order.id);
    const event = button(sent, 'confirm');
    await Promise.all([incoming({ messages: [event] }), incoming({ messages: [event] })]);
    await incoming({ messages: [button(sent, 'cancel')] });
    expect(await state(order.id)).toMatchObject({ orderStatus: 'CONFIRMED', whatsAppConfirmation: { responseStatus: 'CONFIRMED', responseSource: 'WHATSAPP', confirmedAt: expect.any(Date) } });
    expect(await prisma.whatsAppMessage.count({ where: { orderId: order.id, kind: 'ACK_CONFIRMED' } })).toBe(1);
    await dispatchWhatsAppOrderConfirmation(order.id);
    expect(JSON.parse(sender.mock.calls.at(-1)![1].body)).toMatchObject({ type: 'text', text: { body: expect.stringContaining(order.orderNumber) } });
    expect((await getWhatsAppSummary()).confirmed).toBeGreaterThan(0);
  });

  it('does not send without explicit consent or while disabled, and a failed API attempt leaves checkout intact', async () => {
    const without = await place({ whatsAppConsent: 'true' });
    expect(without.whatsAppConfirmation).toBeNull();
    expect(whatsappResendUnavailable(without, true)).toBe('WhatsApp permission was not recorded for this order.');
    await configure({ enabled: false });
    expect((await place()).whatsAppConfirmation).toBeNull();
    await configure();
    const order = await place();
    sender.mockRejectedValueOnce(new Error('Synthetic transport failure'));
    await Promise.all(qa.after.map(task => task()));
    expect((await state(order.id)).orderStatus).toBe('PENDING');
    expect(await prisma.whatsAppMessage.findFirst({ where: { orderId: order.id } })).toMatchObject({ status: 'UNKNOWN', attempts: 1 });
    await dispatchWhatsAppOrderConfirmation(order.id);
    expect(sender).toHaveBeenCalledOnce();
  });

  it('rejects the wrong sender, wrong business, missing or wrong context, and buttons from another order', async () => {
    const first = await send((await place()).id);
    const second = await send((await place()).id);
    await incoming({ messages: [button(first, 'cancel', { from: '201000009992' })] });
    await incoming({ messages: [button(first, 'cancel')] }, '99443');
    await incoming({ messages: [button(first, 'cancel')] }, testWabaId, '99444');
    await incoming({ messages: [button(first, 'cancel', { context: null }), button(first, 'cancel', { context: { id: second.job.messageId } })] });
    expect((await state(first.job.orderId)).orderStatus).toBe('PENDING');
    expect((await state(second.job.orderId)).orderStatus).toBe('PENDING');
    await incoming({ messages: [button(first, 'confirm')] });
    expect((await state(first.job.orderId)).orderStatus).toBe('CONFIRMED');
    expect((await state(second.job.orderId)).orderStatus).toBe('PENDING');
  });

  it('cancels and restores a reservation exactly once even with simultaneous distinct replies', async () => {
    const order = await place();
    const sent = await send(order.id);
    const before = await stock();
    await Promise.all([incoming({ messages: [button(sent, 'cancel')] }), incoming({ messages: [button(sent, 'cancel')] })]);
    expect(await stock()).toBe(before + 1);
    const cancelled = await state(order.id);
    expect(cancelled).toMatchObject({ orderStatus: 'CANCELLED', cancelledAt: expect.any(Date), whatsAppConfirmation: { responseStatus: 'CANCELLED', customerResponse: 'CANCEL' } });
    expect(cancelled.items[0]).toMatchObject({ stockRestocked: true, stockReserved: false });
    expect(await prisma.whatsAppMessage.count({ where: { orderId: order.id, kind: 'ACK_CANCELLED' } })).toBe(1);
    const dispatch = await bulkStatus(request('/api/admin/orders/bulk-status', { orderIds: [order.id], orderStatus: 'SHIPPED' }));
    expect(dispatch.status).toBe(409);
  });

  it('gates shipping and makes an admin/customer race act on one order revision', async () => {
    const order = await place();
    const sent = await send(order.id);
    expect((await bulkStatus(request('/api/admin/orders/bulk-status', { orderIds: [order.id], orderStatus: 'SHIPPED' }))).status).toBe(409);
    const [admin] = await Promise.all([
      orderAction(request(`/api/admin/orders/${order.id}/whatsapp`, { action: 'CONFIRM', expectedUpdatedAt: order.updatedAt.toISOString() }), { params: Promise.resolve({ id: order.id }) }),
      incoming({ messages: [button(sent, 'cancel')] }),
    ]);
    const result = await state(order.id);
    expect(result.orderStatus).toBe(admin.status === 200 ? 'CONFIRMED' : 'CANCELLED');
    expect(await prisma.adminAuditLog.count({ where: { entityId: order.id, action: { in: ['ORDER_CONFIRMED', 'ORDER_CANCELLED'] } } })).toBe(1);
  });

  it('allows the existing dispatch workflow after confirmation and ignores old buttons on shipped or expired orders', async () => {
    const expired = await place();
    const older = await send(expired.id);
    await prisma.whatsAppOrderConfirmation.update({ where: { orderId: expired.id }, data: { expiresAt: new Date(Date.now() - HOUR) } });
    await incoming({ messages: [button(older, 'cancel')] });
    await prepareDueWhatsAppOrders(await getWhatsAppSettings(), new Date());
    expect(await state(expired.id)).toMatchObject({ orderStatus: 'PENDING', whatsAppConfirmation: { responseStatus: 'EXPIRED' } });
    const order = await place();
    const sent = await send(order.id);
    await incoming({ messages: [button(sent, 'confirm')] });
    expect((await bulkStatus(request('/api/admin/orders/bulk-status', { orderIds: [order.id], orderStatus: 'SHIPPED' }))).status).toBe(200);
    await incoming({ messages: [button(sent, 'cancel')] });
    expect((await state(order.id)).orderStatus).toBe('SHIPPED');
  });

  it('preserves prepaid transfer information and flags cancellation for manual refund review', async () => {
    const order = await place();
    await prisma.$transaction([
      prisma.order.update({ where: { id: order.id }, data: { paymentMethod: 'INSTAPAY', paymentStatus: 'VERIFIED', requiredDeposit: 130, verifiedDeposit: 130 } }),
      prisma.payment.update({ where: { orderId: order.id }, data: { status: 'VERIFIED', amountVerified: 130 } }),
    ]);
    await incoming({ messages: [button(await send(order.id), 'cancel')] });
    expect(await state(order.id)).toMatchObject({ orderStatus: 'CANCELLED', paymentStatus: 'VERIFIED', verifiedDeposit: 130, payment: { amountVerified: 130 } });
    expect(await prisma.notification.count({ where: { orderId: order.id, type: 'WHATSAPP_REFUND_REVIEW' } })).toBe(1);
  });

  it('resends an expired consented confirmation once and accepts replies only to the new revision', async () => {
    const order = await place();
    const older = await send(order.id);
    const past = new Date(Date.now() - HOUR);
    await prisma.whatsAppMessage.update({ where: { id: older.job.id }, data: { createdAt: past } });
    await prisma.whatsAppOrderConfirmation.update({
      where: { orderId: order.id },
      data: { expiresAt: past, responseStatus: 'EXPIRED', responseSource: 'EXPIRATION' },
    });
    qa.after.length = 0;

    const resend = () => orderAction(
      request(`/api/admin/orders/${order.id}/whatsapp`, { action: 'RESEND', expectedUpdatedAt: order.updatedAt.toISOString() }),
      { params: Promise.resolve({ id: order.id }) },
    );
    const responses = await Promise.all([resend(), resend()]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
    expect(qa.after).toHaveLength(1);
    await qa.after[0]();
    expect(sender).toHaveBeenCalledTimes(2);
    const body = JSON.parse(sender.mock.calls.at(-1)![1].body);
    const fresh = await prisma.whatsAppMessage.findUniqueOrThrow({ where: { id: body.biz_opaque_callback_data } });
    expect(fresh).toMatchObject({ kind: 'RESEND', revision: older.job.revision + 1, status: 'SENT' });
    await incoming({ messages: [button(older, 'cancel')] });
    expect((await state(order.id)).orderStatus).toBe('PENDING');
    await incoming({ messages: [button({ job: fresh, body }, 'confirm')] });
    expect((await state(order.id)).orderStatus).toBe('CONFIRMED');
  });

  it('keeps an unverified transfer pending when the buyer confirms', async () => {
    const order = await place();
    await prisma.order.update({ where: { id: order.id }, data: { paymentMethod: 'WALLET', paymentStatus: 'PENDING', requiredDeposit: 130 } });
    await incoming({ messages: [button(await send(order.id), 'confirm')] });
    expect(await state(order.id)).toMatchObject({ orderStatus: 'PENDING', paymentStatus: 'PENDING', whatsAppConfirmation: { responseStatus: 'CONFIRMED' } });
    expect((await bulkStatus(request('/api/admin/orders/bulk-status', { orderIds: [order.id], orderStatus: 'SHIPPED' }))).status).toBe(409);
  });

  it('recovers a timed-out send from provider status and keeps read ahead of older delivery events', async () => {
    const order = await place();
    sender.mockRejectedValueOnce(new Error('Synthetic connection failure'));
    await dispatchWhatsAppOrderConfirmation(order.id);
    const job = await prisma.whatsAppMessage.findFirstOrThrow({ where: { orderId: order.id } });
    const base = { id: `wamid.${randomUUID()}`, recipient_id: digits, biz_opaque_callback_data: job.id };
    const now = Math.floor(Date.now() / 1000);
    const read = { ...base, status: 'read', timestamp: String(now), pricing: { type: 'regular' } };
    await incoming({ statuses: [read, { ...base, status: 'sent', timestamp: String(now - 10) }, read] });
    expect(await prisma.whatsAppMessage.findUniqueOrThrow({ where: { id: job.id } })).toMatchObject({ status: 'READ', messageId: base.id, sentAt: new Date((now - 10) * 1000), pricingType: 'regular' });
    expect(await prisma.whatsAppWebhookEvent.count({ where: { messageId: base.id } })).toBe(2);
  });

  it('accepts a username-only sender after a signed status binds their scoped ID to the checkout number', async () => {
    const order = await place();
    const sent = await send(order.id);
    const userId = 'EG.9911122233334444';
    await incoming({ statuses: [{ id: sent.job.messageId, status: 'delivered', timestamp: String(Math.floor(Date.now() / 1000)),
      recipient_user_id: userId, recipient_id: digits }] });
    await incoming({ messages: [button(sent, 'cancel', { from: undefined, from_user_id: 'EG.1112223334445556' })] });
    expect((await state(order.id)).orderStatus).toBe('PENDING');
    await incoming({ messages: [button(sent, 'confirm', { from: undefined, from_user_id: userId })] });
    expect((await state(order.id)).orderStatus).toBe('CONFIRMED');
  });

  it('records a signed delivery failure by an already-bound message ID when Meta omits the recipient', async () => {
    const order = await place();
    const sent = await send(order.id);
    await incoming({ statuses: [{ id: sent.job.messageId, status: 'failed', timestamp: String(Math.floor(Date.now() / 1000)), errors: [{ code: 131026 }] }] });
    expect(await prisma.whatsAppMessage.findUniqueOrThrow({ where: { id: sent.job.id } })).toMatchObject({ status: 'FAILED', errorCode: '131026' });
    expect((await state(order.id)).orderStatus).toBe('PENDING');
  });

  it('schedules one reminder across concurrent ticks and stops it immediately after consent is withdrawn', async () => {
    await configure({ automaticReminders: true, reminderHours: 1 });
    const order = await place();
    const sent = await send(order.id);
    await prisma.whatsAppOrderConfirmation.update({ where: { orderId: order.id }, data: { nextReminderAt: new Date(Date.now() - 1000) } });
    const settings = await getWhatsAppSettings();
    await Promise.all([prepareDueWhatsAppOrders(settings, new Date()), prepareDueWhatsAppOrders(settings, new Date())]);
    expect(await prisma.whatsAppMessage.count({ where: { orderId: order.id, kind: 'REMINDER' } })).toBe(1);
    await incoming({ messages: [{ ...button(sent, 'confirm'), type: 'text', text: { body: 'STOP' } }] });
    await dispatchWhatsAppOrderConfirmation(order.id);
    expect(sender).toHaveBeenCalledOnce();
    expect(await prisma.whatsAppMessage.findFirst({ where: { orderId: order.id, kind: 'REMINDER' } })).toMatchObject({ status: 'SKIPPED' });
  });

  it('uses durable backoff and never allows an unauthenticated admin or scheduler action', async () => {
    const order = await place();
    const started = Date.now();
    sender.mockResolvedValueOnce(Response.json({ error: { code: 130429 } }, { status: 429, headers: { 'Retry-After': '90' } }));
    await dispatchWhatsAppOrderConfirmation(order.id);
    const job = await prisma.whatsAppMessage.findFirstOrThrow({ where: { orderId: order.id } });
    expect(job).toMatchObject({ status: 'QUEUED', attempts: 1 });
    expect(job.availableAt.getTime()).toBeGreaterThanOrEqual(started + 90_000);
    await dispatchWhatsAppOrderConfirmation(order.id);
    expect(sender).toHaveBeenCalledOnce();
    qa.admin = false;
    expect((await orderAction(request(`/api/admin/orders/${order.id}/whatsapp`, { action: 'CANCEL' }), { params: Promise.resolve({ id: order.id }) })).status).toBe(401);
    expect((await settingsAction(request('/api/admin/whatsapp/settings', { action: 'test' }))).status).toBe(401);
    expect((await cron(new Request(`${origin}/api/internal/whatsapp/jobs`))).status).toBe(401);
    expect((await state(order.id)).orderStatus).toBe('PENDING');
  });

  it('automatically cancels only expired delivered cash orders when the policy is enabled', async () => {
    await configure({ autoCancel: true });
    const cash = await place();
    const prepaid = await place();
    const unsent = await place();
    await prisma.order.update({ where: { id: prepaid.id }, data: { requiredDeposit: 30, paymentStatus: 'PENDING' } });
    for (const order of [cash, prepaid, unsent]) {
      if (order.id !== unsent.id) {
        const sent = await send(order.id);
        await prisma.whatsAppMessage.update({ where: { id: sent.job.id }, data: { status: 'DELIVERED', deliveredAt: new Date(Date.now() - 2 * HOUR) } });
      }
      await prisma.whatsAppOrderConfirmation.update({ where: { orderId: order.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    }
    const before = await stock();
    await prepareDueWhatsAppOrders(await getWhatsAppSettings(), new Date());
    expect(await stock()).toBe(before + 1);
    expect(await state(cash.id)).toMatchObject({ orderStatus: 'CANCELLED', whatsAppConfirmation: { responseSource: 'EXPIRATION' } });
    for (const order of [prepaid, unsent]) {
      expect(await state(order.id)).toMatchObject({ orderStatus: 'PENDING', whatsAppConfirmation: { responseStatus: 'EXPIRED' } });
    }
  });
});
