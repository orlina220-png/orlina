-- Customer restrictions (blacklist). Additive and idempotent: safe to rerun, never touches
-- existing rows. Statements are separated by "-- statement" so the upgrade script can run them
-- one at a time. Rollback: prisma/migrations/20261207120000_add_customer_restrictions/down.sql
CREATE TABLE IF NOT EXISTS "CustomerRestriction" (
  "id" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "reasonCode" TEXT NOT NULL,
  "reasonDetail" VARCHAR(300),
  "internalNotes" VARCHAR(2000),
  "customerId" TEXT,
  "subjectName" VARCHAR(120),
  "expiresAt" TIMESTAMP(3),
  "createdByEmail" TEXT NOT NULL,
  "updatedByEmail" TEXT,
  "liftedAt" TIMESTAMP(3),
  "liftedByEmail" TEXT,
  "liftReason" VARCHAR(300),
  "blockedAttempts" INTEGER NOT NULL DEFAULT 0,
  "lastAttemptAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CustomerRestriction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomerRestriction_scope_check" CHECK ("scope" IN ('ORDER', 'SITE')),
  CONSTRAINT "CustomerRestriction_status_check" CHECK ("status" IN ('ACTIVE', 'LIFTED'))
);
-- statement
CREATE TABLE IF NOT EXISTS "CustomerRestrictionIdentifier" (
  "id" TEXT NOT NULL,
  "restrictionId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "valueHash" CHAR(64) NOT NULL,
  "valueHint" VARCHAR(80) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomerRestrictionIdentifier_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomerRestrictionIdentifier_kind_check" CHECK ("kind" IN ('CUSTOMER', 'PHONE', 'EMAIL', 'IP', 'DEVICE'))
);
-- statement
CREATE TABLE IF NOT EXISTS "CustomerRestrictionEvent" (
  "id" TEXT NOT NULL,
  "restrictionId" TEXT,
  "type" TEXT NOT NULL,
  "actorEmail" TEXT,
  "detailsJson" TEXT,
  "count" INTEGER NOT NULL DEFAULT 1,
  "bucketKey" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomerRestrictionEvent_pkey" PRIMARY KEY ("id")
);
-- statement
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "clientDeviceHash" CHAR(64);
-- statement
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "clientIpHash" CHAR(64);
-- statement
CREATE INDEX IF NOT EXISTS "CustomerRestriction_status_expiresAt_idx" ON "CustomerRestriction"("status", "expiresAt");
-- statement
CREATE INDEX IF NOT EXISTS "CustomerRestriction_customerId_idx" ON "CustomerRestriction"("customerId");
-- statement
CREATE INDEX IF NOT EXISTS "CustomerRestriction_createdAt_idx" ON "CustomerRestriction"("createdAt");
-- statement
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerRestrictionIdentifier_restrictionId_kind_valueHash_key" ON "CustomerRestrictionIdentifier"("restrictionId", "kind", "valueHash");
-- statement
CREATE INDEX IF NOT EXISTS "CustomerRestrictionIdentifier_valueHash_idx" ON "CustomerRestrictionIdentifier"("valueHash");
-- statement
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerRestrictionEvent_bucketKey_key" ON "CustomerRestrictionEvent"("bucketKey");
-- statement
CREATE INDEX IF NOT EXISTS "CustomerRestrictionEvent_restrictionId_createdAt_idx" ON "CustomerRestrictionEvent"("restrictionId", "createdAt");
-- statement
CREATE INDEX IF NOT EXISTS "CustomerRestrictionEvent_type_createdAt_idx" ON "CustomerRestrictionEvent"("type", "createdAt");
-- statement
DO $$ BEGIN
  ALTER TABLE "CustomerRestriction" ADD CONSTRAINT "CustomerRestriction_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
-- statement
DO $$ BEGIN
  ALTER TABLE "CustomerRestrictionIdentifier" ADD CONSTRAINT "CustomerRestrictionIdentifier_restrictionId_fkey"
    FOREIGN KEY ("restrictionId") REFERENCES "CustomerRestriction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
-- statement
DO $$ BEGIN
  ALTER TABLE "CustomerRestrictionEvent" ADD CONSTRAINT "CustomerRestrictionEvent_restrictionId_fkey"
    FOREIGN KEY ("restrictionId") REFERENCES "CustomerRestriction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
-- statement
-- The app reaches these tables as the PostgreSQL owner; the Supabase Data API must not.
ALTER TABLE "CustomerRestriction" ENABLE ROW LEVEL SECURITY;
-- statement
ALTER TABLE "CustomerRestrictionIdentifier" ENABLE ROW LEVEL SECURITY;
-- statement
ALTER TABLE "CustomerRestrictionEvent" ENABLE ROW LEVEL SECURITY;
