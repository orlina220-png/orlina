-- Prisma executes this upgrade as a single prepared statement.
ALTER TABLE "Payment"
  ADD COLUMN IF NOT EXISTS "transferFromName" TEXT,
  ADD COLUMN IF NOT EXISTS "transferFromAccount" TEXT;
