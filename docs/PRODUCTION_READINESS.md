# ORLINA production readiness

**NO-GO for customer traffic.** The [Cloudflare preview](https://orlina-preview.orlina-luxury-store.workers.dev) is read-only. The control-plane deployment succeeded and 22 available local values were verified as `secret_text` bindings. End-to-end checkout writes, admin workflows, runtime cache invalidation, recovery and required integrations still need isolated validation. Worker Tail measured 97 ms CPU for one shop request and 41 ms for one checkout request, above the documented 10 ms Workers Free budget.

The work includes OpenNext/Wrangler packaging, conditional Prisma generation, a PostgreSQL runtime adapter, read-only preview boundaries, packaging protections, order-tracking privacy, proof-upload bounds, atomic checkout claims, idempotency and revision-safe payment review. Separate runtime, security, and QA code-review passes supplied the baseline findings.

Cloudflare release approval also depends on independently verifying current secrets, cache freshness, and full integration behavior. Local source and report findings do not attest to settings or traffic on the existing site. Current limits and the baseline are documented in the accompanying reports.

GitHub is connected to the preview Worker. A successful Git-triggered build requires publishing the OpenNext build commands and supplying `DATABASE_URL` as a build secret. Runtime Worker secrets remain independent of that setting.
