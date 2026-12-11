-- Rollback for 20261207120000_add_customer_restrictions. Deletes all restriction data and the
-- order device/IP hashes. Export the blacklist first (Admin > Customer blacklist > Export).
DROP TABLE IF EXISTS "CustomerRestrictionEvent";
DROP TABLE IF EXISTS "CustomerRestrictionIdentifier";
DROP TABLE IF EXISTS "CustomerRestriction";
ALTER TABLE "Order" DROP COLUMN IF EXISTS "clientDeviceHash";
ALTER TABLE "Order" DROP COLUMN IF EXISTS "clientIpHash";
