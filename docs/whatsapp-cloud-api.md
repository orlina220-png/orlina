# ORLINA WhatsApp Cloud API

## What ships

ORLINA uses Meta's Cloud API directly. An unchecked, optional checkout control records order-specific consent against the primary phone number. Checkout saves consent, the response deadline and the initial Utility message in the same PostgreSQL transaction as the order. The API send happens after checkout responds. Existing orders retain their message history and are excluded from automatic sends until a new order captures consent. Replying `STOP` withdraws consent for the existing orders attached to that number. [WhatsApp Business Messaging Policy](https://business.whatsapp.com/policy)

Confirmation and delivery have independent histories. One valid customer decision closes the order's original interaction. Each button is authenticated, scoped to its message and order revision, and checked against the sender, account, phone ID, message context and deadline. If Meta omits a sender's phone, the integration uses the business-scoped ID previously bound by a signed delivery event to the verified recipient. The acknowledgment is queued as a service reply inside the customer's 24-hour reply window. [Meta message endpoint](https://developers.facebook.com/documentation/business-messaging/whatsapp/reference/whatsapp-business-phone-number/message-api) · [Meta message webhook reference](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages)

COD confirmation moves the order to `CONFIRMED`. A confirmation with an unverified deposit leaves the order in its existing payment-review workflow. Cancelled orders release reserved items once. If an upfront payment was involved, ORLINA preserves payment proof and verification amounts, and opens a refund-review notification for an administrator to reconcile the transfer. The application has no automated refund provider. The repository's shipping setup consists of governorate rules and manual fulfillment updates. When an operator uses an external courier portal, mark the order `SHIPPED` in ORLINA before submitting it there. A provider booking that exists only outside ORLINA is invisible to the application.

Cloudflare's private backend runs a five-minute Cron Trigger for outstanding messages, retries, reminder scheduling and expirations. The first reminder is due after Meta accepts the first send. Reminders run only while the order is eligible. Automatic cancellation defaults to off. When enabled, it applies only to unanswered cash orders without an upfront transfer where the current message revision was delivered before expiry. A send already in flight can complete after the order closes. [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

Explicit throttling responses retry with exponential backoff and respect `Retry-After`. Network timeouts, HTTP 5xx responses, and interrupted sends enter an uncertain state. The sender correlates later Meta webhooks through opaque callback data. ORLINA holds uncertain sends for reconciliation because Meta may already have accepted them. The admin dashboard identifies these cases separately. Webhook deduplication records contain IDs and timestamps, and new rows expire after 30 days. Existing webhook data and order audit records are retained.

## Runtime environment

Set these at runtime on the private Cloudflare Worker (`orlina-backend`) or on the Vercel project serving the webhook. Use each environment's secret manager and retain any existing credentials already configured. The primary names take precedence when both are set.

| Primary name | Existing compatibility alias or purpose |
| --- | --- |
| `WHATSAPP_ACCESS_TOKEN` | `META_WHATSAPP_TOKEN`. System-user token with the messaging and management permissions. |
| `WHATSAPP_PHONE_NUMBER_ID` | `META_WHATSAPP_PHONE_NUMBER_ID`. Meta phone number ID, separate from the displayed number. |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | `META_WHATSAPP_BUSINESS_ACCOUNT_ID`. WABA ID used to validate events and look up approved templates. |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | `META_WHATSAPP_VERIFY_TOKEN` or `WHATSAPP_VERIFY_TOKEN`. The value entered when configuring the callback. |
| `WHATSAPP_APP_SECRET` | `META_WHATSAPP_APP_SECRET`. App secret for POST signature validation and button tokens. |
| `WHATSAPP_TEMPLATE_NAME` | `META_WHATSAPP_TEMPLATE_NAME`. Fallback when no confirmation template is saved in admin. |
| `WHATSAPP_TEMPLATE_LANGUAGE` | `META_WHATSAPP_TEMPLATE_LANGUAGE`. Set to `ar` for the Arabic-only server template. Leave it empty to use the checkout language with an approved bilingual template. |
| `WHATSAPP_API_VERSION` | `META_WHATSAPP_API_VERSION`. Defaults to `v27.0`. Check support for the version configured in the target environment. |
| `CRON_SECRET` | Private scheduler authorization. The Worker invokes the endpoint internally. Vercel's scheduler passes the bearer automatically when configured. |
| `WHATSAPP_TEST_RECIPIENT` | Optional, controlled Meta test recipient in international format. The dashboard only sends the standard `hello_world` template to this server-configured number. |
| `DATABASE_URL`, `DIRECT_URL` | Existing PostgreSQL runtime and migration connections. Use the direct or session-pooler URL for migration. |

Keep server variables out of public build settings and `NEXT_PUBLIC_*`. The checkout language selects `ar` or `en_US`. The admin language is the fallback for checkout clients that omit a preference. [Meta Graph API version changelog](https://developers.facebook.com/documentation/development/graph-api/changelog)

## Meta dashboard setup

1. In Meta for Developers, open **My Apps** and select the business app attached to ORLINA's WABA. For a new app, choose **Connect with customers through WhatsApp** during app creation. Select the business portfolio, then open **Customize use case → Connect on WhatsApp → Quickstart → Start using the API**. In **API Setup**, record the **Phone number ID** and **WhatsApp Business Account ID**. Add a team-controlled **To** number if you are using Meta's test sender. [Meta App Dashboard](https://developers.facebook.com/apps/) · [Meta WhatsApp setup](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)
2. In **Business Settings → Users → System Users**, select the existing system user with access to the app and WABA. Assign those assets if this is a new setup. Use a token with `whatsapp_business_messaging` for sends and `whatsapp_business_management` for the WABA and template checks. In **App settings → Basic**, locate the app secret for the same app. Set the corresponding runtime configuration on the approved environment. [Meta WhatsApp authentication](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)
3. In **Customize use case → Connect on WhatsApp → Configuration → Webhooks**, choose **Edit** or **Configure**. Set the callback to the public site URL followed by `/api/webhooks/whatsapp`. The repository's Pages hostname gives `https://orlina-store.pages.dev/api/webhooks/whatsapp`. Enter the configured verify token and select **Verify and save**. In the webhook fields for **WhatsApp Business Account**, subscribe to `messages`. Confirm that this app is subscribed to the selected WABA. If a shared Meta app already delivers production traffic to Vercel, coordinate any callback cutover after the new endpoint is verified and the previous deployment is retired. [Meta callback verification](https://developers.facebook.com/docs/graph-api/webhooks/getting-started) · [WABA subscribed apps](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/subscribed_apps)
4. Open **WhatsApp Manager → Message templates** and check for a compatible approved template. If needed, create the Arabic Utility template below. Use positional variables and add the supplied examples and two **Quick reply** buttons in order. Submit it for review and wait for `APPROVED`. [Meta template categories](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization) · [Meta template components](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/)
5. In ORLINA, open **Admin → WhatsApp → WhatsApp settings**. Select **Test API connection** to verify Meta access. Leave the confirmation and reminder names blank to use the server-configured Arabic template for both. Set an explicit name to select a different approved bilingual template. **Send test message** sends only to the configured test recipient. Confirm the test message and a signed Meta callback on a controlled environment before enabling automatic sending for customer orders.

ORLINA's Messaging Account uses Meta's account-level callback override to route `messages` to the Cloudflare Pages URL. Verify the app and `override_callback_uri` through the account's `subscribed_apps` endpoint. Meta still uses the app's default callback for fields that do not support an override. [Meta webhook overrides](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/override)

## Utility templates for Meta review

Set the header type to **Text** with no variables. Keep the six positional body variables and keep the quick replies in this exact order so the server can associate each reply with the right action. Send only transactional order details, without promotion. Meta makes the approval decision. If you use bilingual templates, use the same name for both languages.

### `orlina_order_confirmation_v1` · English (US), `en_US`

**Header** `ORLINA — Order Confirmation`

```text
Hello {{1}},

Thank you for shopping with ORLINA. We received your order.

Order Number: {{2}}
Products: {{3}}
Total: {{4}} EGP
Payment Method: {{5}}
Delivery Address: {{6}}

Please confirm or cancel your order using the buttons below.
```

**Quick replies** `Confirm Order` then `Cancel Order`

**Body examples in order** `Mariam Hassan` · `ORL-1025` · `Leather handbag (Black) ×1` · `1065.00` · `Cash on delivery` · `12 Example Street, Building 3, Maadi, Cairo`

### `orlina_order_confirmation` · Arabic, `ar`

**Header** `تأكيد طلب ORLINA`

```text
أهلاً {{1}} 🤍

شكراً لاختيارك ORLINA.

تفاصيل طلبك:

رقم الطلب: {{2}}
المنتجات: {{3}}
الإجمالي: {{4}} جنيه
طريقة الدفع: {{5}}
عنوان التوصيل: {{6}}

يرجى تأكيد أو إلغاء طلبك باستخدام الأزرار بالأسفل.
```

**Quick replies** `تأكيد الطلب` then `إلغاء الطلب`

**Body examples in order** `مريم حسن` · `ORL-1025` · `حقيبة جلدية (أسود) ×1` · `1065.00` · `الدفع عند الاستلام` · `١٢ شارع المثال، مبنى ٣، المعادي، القاهرة`

For a bilingual `orlina_order_confirmation_v1` template, use this Arabic content under that name alongside its English version.

### `orlina_order_reminder_v1` · both languages

Clone the approved contract, including the examples and quick replies. Use header `ORLINA — Order Reminder` and replace the first paragraph after the English greeting with `Your ORLINA order is awaiting your confirmation.` Use header `أورلينا — تذكير بتأكيد الطلب` and replace the first paragraph after the Arabic greeting with `طلبك من أورلينا بانتظار تأكيدك.` Submit both variants as Utility. The existing confirmation template can also serve as the reminder if no separate name is selected.

Meta prices delivered messages according to category, recipient market and any applicable free window or allowance. The dashboard counts messages Meta classified as billable where pricing metadata is available. Use the account's rate card and billing data for monetary totals. [Meta WhatsApp platform pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)

## Approved deployment checklist

- Verify the staged artifact, the intended PostgreSQL database, and the migration baseline. Review `prisma/migrations/20261209120000_whatsapp_order_actions/migration.sql` and the runtime PostgreSQL role's access to the RLS-enabled tables. Take the usual backup. [ORLINA database upgrades](./database-upgrades.md) · [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- Apply the migration through the established release process only after explicit approval. Point `DATABASE_URL` and `DIRECT_URL` at the intended database and use `npx prisma migrate deploy --schema prisma/schema.prisma` after checking the existing migration history. The migration adds columns, indexes and the outbox table, and preserves existing rows.
- Deploy the paired private backend and Pages assets using the project runbook. Configure the scheduler secret as an approved runtime setting. Keep the preview environment read-only and disconnected from production WhatsApp and customer data. On Vercel, an approved scheduler may call `GET /api/internal/whatsapp/jobs` with `Authorization: Bearer <CRON_SECRET>`. Vercel Hobby's daily cadence is too coarse for hourly reminders, so keep production scheduling on the Cloudflare backend unless an equivalent schedule is already available. [ORLINA Cloudflare deployment](./DEPLOYMENT_GUIDE.md) · [Vercel Cron usage and pricing](https://vercel.com/docs/cron-jobs/usage-and-pricing)
- Use the verified sender secrets with the interactive release. A secrets-only version created from the previous production Worker still runs its legacy sender. Check the Messaging Account's `health_status` and the Arabic template's approval before enabling live sends. [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Meta WhatsApp Business Account](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/)
- Use the test sender or an approved team-controlled number to check a consented order, a delivered/read callback, both buttons on separate orders, stock restoration, a prepaid refund-review notification, and the next scheduled retry or reminder. Confirm the production callback and account pairing before switching on automatic customer messages. Start with automatic cancellation off.
- Review the scheduler run history, WhatsApp activity and unknown/failed jobs after enabling. Reconcile ambiguous sends with Meta delivery history before any operational decision to send again.

## Rollback

1. Disable WhatsApp in ORLINA settings to stop accepting customer button actions and claiming new sends. Leave active orders available for manual review and confirm that no in-flight sends remain.
2. Roll back the paired Pages and backend artifacts if a code rollback is necessary. Use an artifact with the previous unconsented WhatsApp sender disabled. Preserve the existing Meta configuration and credentials, and coordinate any webhook destination change separately.
3. Retain the additive migration, message history, audit information and inventory changes. Verify order and checkout operations on the rollback build. Reconcile cancelled orders or pending transfers individually through the existing administrative workflow.
