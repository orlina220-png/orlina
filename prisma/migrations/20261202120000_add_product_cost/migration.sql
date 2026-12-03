-- Private purchase cost per product. Statements are separated by "-- statement" so the upgrade
-- script can run them one at a time (a prepared statement holds a single command).
CREATE TABLE IF NOT EXISTS "ProductCost" (
  "productId" TEXT NOT NULL,
  "costPrice" DOUBLE PRECISION NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductCost_pkey" PRIMARY KEY ("productId")
);
-- statement
DO $$ BEGIN
  ALTER TABLE "ProductCost" ADD CONSTRAINT "ProductCost_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
