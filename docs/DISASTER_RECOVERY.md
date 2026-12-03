# ORLINA disaster recovery

Keep Cloudflare version identifiers and a copy of the deployable source and lockfile for each release. To restore a known-good Cloudflare version, verify the account and Worker, use `npx wrangler deployments list --name orlina-preview`, then `npx wrangler rollback <VERSION_ID> --name orlina-preview`. Verify the storefront, access rules, private routes, and required binding names after rollback.

Cloudflare code rollback does not restore PostgreSQL data or reverse payment, inventory or messaging side effects. Use Supabase backup restore or point-in-time recovery through its approved recovery procedure. Establish RPO and RTO in a dedicated recovery drill before relying on them.

The existing storefront host stays operational through preview validation. No automated failover is configured. Any switch of customer traffic requires explicit DNS and callback approval. Check session cookies, canonical URLs, WhatsApp callback destinations, and catalog cache freshness when changing hosts.

[Cloudflare version rollback](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) · [Supabase database backups](https://supabase.com/docs/guides/platform/backups)
