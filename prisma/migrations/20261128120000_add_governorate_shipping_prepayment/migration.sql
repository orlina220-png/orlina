-- Prisma executes this upgrade as a single prepared statement.
ALTER TABLE "ShippingGovernorate"
  ADD COLUMN IF NOT EXISTS "requiresShippingPrepayment" BOOLEAN NOT NULL DEFAULT false;
