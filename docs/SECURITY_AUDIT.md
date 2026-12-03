# ORLINA defensive security review

| Finding | Resolution or remaining work |
|---|---|
| Order tracking used partial phone matching | Requires a valid Egyptian phone and an exact match to the stored or normalized complete number. Token lookup is preserved. Private tracking and receipt routes receive no-store and no-referrer headers. |
| Concurrent checkouts could reuse one proof | Conditional claim now checks proof ownership and expiry inside the order transaction. A failed claim rolls back the reservation and order. |
| Checkout retries used a fresh key and could expose another customer's tracking reference | Checkout reuses its key for the same attempted payload. Replay checks ownership and returns a generic conflict for a different customer. Unexpected errors return a generic response. |
| Payment review could overwrite a more recent order state | Uses an optimistic order revision claim and updates payment fields before updating related audit records. |
| Payment proof uploads buffered multipart bodies before applying a size limit | Streaming body cap bounds buffering. Checkout still accepts a 25 MB source image and compresses it to a 4 MB transfer. |
| Git ignore rules missed local credential backups and proof files | Expanded ignore rules and standalone source-tree check in CI. Credentials are provisioned through Worker secrets. |
| OpenNext generated a module containing local dotenv fallbacks | The Cloudflare build removes values from the generated module and the deployment script checks the empty exports. The scanned upload bundle and static assets contained zero matches for local secret values. |
| Authentication and public checkout routes needed Cloudflare throttling | Worker rate-limit bindings cover admin credentials and checkout/proof writes. Verify Cloudflare's per-location enforcement and add account-wide controls if abuse warrants them. |

The post-update npm production audit reported zero advisories. The full development audit reported moderate advisories only. Remaining review covers admin session revocation, email and token handling, private image retention, push endpoint outbound restrictions, Supabase Data API grants/RLS, and deployed access controls. No live customer records or real submissions were used for security testing.

[Cloudflare rate limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
