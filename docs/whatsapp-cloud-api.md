# WhatsApp Cloud API

## What this integration does

- Creates one WhatsApp confirmation record in the same PostgreSQL transaction as each successfully created order.
- Sends the configured approved template after the order response, without making checkout success depend on WhatsApp availability.
- Uses a database claim and unique order relation to prevent repeat sends for an order.
- Saves the Cloud API message ID and tracks `SENT`, `DELIVERED`, `READ`, `FAILED`, and uncertain outcomes.
- Verifies Meta webhook challenge requests and HMAC-SHA256 POST signatures.
- Stores inbound message IDs and message status events idempotently. It does not store inbound message content or implement an automated reply flow.

The sender does not fall back to a free-form message if template configuration is missing or rejected. A network timeout is recorded as `UNKNOWN`, not retried automatically, because Meta may have accepted a request before the connection failed. HTTP 429 responses are retried up to two times only when the retry delay is at most two seconds.

## Template contract

Set `META_WHATSAPP_TEMPLATE_NAME` and `META_WHATSAPP_TEMPLATE_LANGUAGE` to an approved template and the exact language code shown by WhatsApp Manager. The implementation supplies five **body** text parameters in this order:

1. Customer name
2. Order number
3. Order items, with each available product name, color, quantity, and line subtotal
4. Final total formatted in EGP
5. Delivery address, from the saved street, building details, city, and governorate

Create an approved **Utility** template in WhatsApp Manager with exactly five body placeholders, for example:

```text
مرحبًا {{1}}، استلمنا طلبك رقم {{2}}.
المنتجات: {{3}}
الإجمالي: {{4}}
عنوان التوصيل: {{5}}
```

Use the exact template name and language selected in WhatsApp Manager in the Vercel variables. Submit the template for review and wait until it is approved before expecting order messages to send. Do not configure `hello_world` as the order template. The template body must use the placeholder order above; a different parameter structure will not be compatible.

## Environment variables

Set these in **Vercel → Project → Settings → Environment Variables** for each environment where sending or webhooks are enabled. Keep the token and secrets server-only; do not prefix them with `NEXT_PUBLIC_`.

| Variable | Required | Notes |
| --- | --- | --- |
| `META_WHATSAPP_TOKEN` | Yes for sending | Permanent/system-user access token with WhatsApp messaging permissions. |
| `META_WHATSAPP_PHONE_NUMBER_ID` | Yes for sending | Phone Number ID used by `/{PHONE_NUMBER_ID}/messages`. |
| `META_WHATSAPP_TEMPLATE_NAME` | Yes for sending | Exact name of the approved five-parameter template. |
| `META_WHATSAPP_TEMPLATE_LANGUAGE` | Recommended | Exact approved language code; the implementation defaults to `ar` if omitted. |
| `META_WHATSAPP_VERIFY_TOKEN` | Yes for webhook GET | Preferred name. A strong, randomly generated value chosen by you and entered in Meta's webhook setup. This is **not** the access token. The existing `WHATSAPP_VERIFY_TOKEN` name is also accepted as a compatibility alias. |
| `META_WHATSAPP_APP_SECRET` | Yes for webhook POST | App Secret from Meta Developers → App settings → Basic. Used to verify `X-Hub-Signature-256`. |
| `META_WHATSAPP_BUSINESS_ACCOUNT_ID` | Meta setup | WABA ID for the WhatsApp Business Account. The route does not need it to send or validate callbacks. |
| `META_WHATSAPP_API_VERSION` | Optional | Graph API version; defaults to `v27.0`. Check Meta's [Graph API version changelog](https://developers.facebook.com/documentation/development/graph-api/changelog) before changing it. |
| `DATABASE_URL` | Yes | Runtime connection. For Supabase/Vercel, use the transaction pooler (port `6543`) and add `pgbouncer=true&connection_limit=1` to avoid exhausting session connections during builds. |
| `DIRECT_URL` | Yes for Prisma commands | Migration connection. Use Supabase's direct endpoint, or its session pooler (port `5432` if direct IPv6 is unavailable); do not use the transaction pooler. |

Use separate credentials and WhatsApp test numbers in Preview; do not copy production secrets into untrusted preview deployments.

The local `.env` currently overrides the API version to `v21.0`. Meta's version table lists that version through January 21, 2027; for a new long-lived deployment, set Vercel's `META_WHATSAPP_API_VERSION` to `v27.0` or another version currently supported by Meta.

## Meta webhook setup

1. Deploy the application and apply the Prisma migration below.
2. In Meta Developers, open the app connected to the WhatsApp Business Account, then **WhatsApp → Configuration → Webhooks**.
3. Set the Callback URL to `https://orlina-store.vercel.app/api/webhooks/whatsapp` if `orlina-store.vercel.app` is the production domain assigned to this Vercel project. If Vercel shows another production domain, use that domain with the same `/api/webhooks/whatsapp` path. The current checked-out environment only has a localhost site URL, so the production domain cannot be verified from this workspace.
4. Set Verify Token to the exact `META_WHATSAPP_VERIFY_TOKEN` value configured in Vercel, or `WHATSAPP_VERIFY_TOKEN` if retaining the existing name. Meta sends that value as `hub.verify_token`; the route compares it independently of the access token.
5. Complete Meta's verification challenge. The route returns the challenge only when `hub.mode=subscribe` and the verify token match.
6. Subscribe the app to the WhatsApp Business Account's `messages` webhook field. It includes incoming messages and outgoing message status changes.
7. Copy the App Secret from **App settings → Basic** to `META_WHATSAPP_APP_SECRET`, then redeploy. POST events are rejected unless their raw-body signature matches.
8. Configure the approved order template and the variables described above.

Webhook callback path: `/api/webhooks/whatsapp`.

## Database and deployment

The migration adds per-order send state and an idempotent webhook event table. Apply it against the target database before deploying code that uses the new Prisma models:

```powershell
npx prisma migrate deploy --schema prisma\schema.prisma
```

For an existing database that has not yet been baselined, first follow
[the database baseline instructions](./database-upgrades.md). Do not run
`migrate deploy` against a non-empty database with no Prisma migration history.

Vercel's normal build runs Prisma Client generation and therefore needs both `DATABASE_URL` and `DIRECT_URL`. Add/update the environment variables in Vercel, apply the migration to the same database used by that deployment, then deploy the branch. Do not point Preview at Production when applying the migration.

## Verification checklist

1. **Webhook GET:** In Meta, run the webhook verification. Confirm it receives HTTP 200 and the exact challenge when the verify token matches; confirm a wrong token is rejected.
2. **Webhook POST:** Send a signed sample event through Meta's test tool. Confirm HTTP 200. An unsigned or modified-body request must receive HTTP 401.
3. **API connection:** Confirm a server-side test message request succeeds using the configured phone number ID and token. Never paste the token into browser code or client-side tools.
4. **Approved template:** Use a recipient allowed by the WhatsApp test/production account and verify the configured template language and five placeholders.
5. **Test order:** Place a valid test order using an available product and complete checkout successfully.
6. **Single confirmation:** Confirm exactly one send for the order; replay the same checkout idempotency key and verify it does not send another message.
7. **Failures and duplicates:** Test an expired token, invalid recipient/template, a rate limit, a network timeout, duplicate signed POST events, and delayed `sent`/`delivered`/`read` status events. Checkout must still succeed if WhatsApp fails; inspect the `WhatsAppOrderConfirmation` row for delivery outcome and message ID.

Meta credentials, template approval, the production Vercel domain, deployment, and delivery to a real recipient must be verified in the corresponding accounts; they cannot be established from the local source tree alone.
