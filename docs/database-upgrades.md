# Database upgrades

## Payment proof storage

The payment screenshot uploader stores image bytes in `PaymentProof.fileData`.
Existing databases created before this field was added need the column upgrade.
`prisma generate` (also run by build and postinstall) generates the client but
does not apply database changes.

With `DATABASE_URL` set to the database for the intended environment, run:

```sh
npm run prisma:upgrade:proof-storage
```

Run this against each existing environment before deploying the database-backed
proof uploader. The upgrade only adds a nullable `BYTEA` column, preserves
existing records, and can be rerun safely. Existing proofs with a null `fileData`
continue to use their legacy files in `uploads/proofs`.

The command uses Prisma Client so it also works with the application's pooled
database connection. It executes the SQL directly without creating Prisma
migration history.

The `prisma/migrations/0_init/migration.sql` baseline records the existing
database schema, including these columns. It allows Prisma Migrate to initialize
new databases and provides a safe starting point for existing databases whose
schema matches that snapshot.

## Establishing migration history

For an existing database that already has the schema represented by `0_init`,
first back up the database and verify that the connection targets the intended
environment. Mark the baseline as applied once, then apply later migrations:

```powershell
npx prisma migrate resolve --applied 0_init --schema prisma\schema.prisma
npx prisma migrate deploy --schema prisma\schema.prisma
```

`migrate resolve` records the baseline in `_prisma_migrations`; it does not run
the baseline SQL against the existing tables. The current baseline reflects the
20 existing public tables. Do not mark it applied on a database with a different
schema. For an empty database, run `migrate deploy` without resolving `0_init`;
Prisma will create the baseline schema and then apply subsequent migrations.

## Payment transfer sender details

Checkout stores the sending account holder's name and the source account,
wallet, or InstaPay identifier in `Payment.transferFromName` and
`Payment.transferFromAccount`. Existing databases need nullable columns before
deploying this change. With `DATABASE_URL` set to the intended environment,
run:

```sh
npm run prisma:upgrade:payment-sender-details
```

The upgrade is safe to rerun and preserves existing payment records. Generate
the Prisma client after updating the schema with `npm run prisma:generate`.

## Delivery fee paid in advance per governorate

Admins can mark a governorate so cash-on-delivery customers must transfer the
delivery fee before the order is placed. The setting is stored in
`ShippingGovernorate.requiresShippingPrepayment`. Existing databases need the
column before deploying this change. With `DATABASE_URL` set to the intended
environment, run:

```sh
npm run prisma:upgrade:shipping-prepayment
```

The upgrade only adds a `BOOLEAN NOT NULL DEFAULT false` column, so every
governorate keeps today's behaviour until it is switched on. It is safe to
rerun.

## Product purchase cost

Admins can record what each product cost the shop. It is stored in its own
`ProductCost` table (not on `Product`) so storefront pages that load whole
products can never expose it. Existing databases need the table before
deploying this change. With `DATABASE_URL` set to the intended environment,
run:

```sh
npm run prisma:upgrade:product-cost
```

The upgrade creates an empty table and is safe to rerun.
