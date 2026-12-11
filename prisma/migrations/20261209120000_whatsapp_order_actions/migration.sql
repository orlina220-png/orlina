BEGIN;

ALTER TABLE "WhatsAppOrderConfirmation"
    ADD COLUMN "responseStatus" TEXT NOT NULL DEFAULT 'NOT_REQUESTED',
    ADD COLUMN "responseSource" TEXT,
    ADD COLUMN "customerResponse" TEXT,
    ADD COLUMN "consentAt" TIMESTAMP(3),
    ADD COLUMN "consentVersion" TEXT,
    ADD COLUMN "consentPhone" TEXT,
    ADD COLUMN "consentRevokedAt" TIMESTAMP(3),
    ADD COLUMN "language" TEXT,
    ADD COLUMN "confirmedAt" TIMESTAMP(3),
    ADD COLUMN "cancelledAt" TIMESTAMP(3),
    ADD COLUMN "expiresAt" TIMESTAMP(3),
    ADD COLUMN "nextReminderAt" TIMESTAMP(3),
    ADD COLUMN "reminderCount" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "WhatsAppWebhookEvent"
    ADD COLUMN "occurredAt" TIMESTAMP(3),
    ADD COLUMN "purgeAfter" TIMESTAMP(3);

CREATE TABLE "WhatsAppMessage" (
    "id" TEXT PRIMARY KEY,
    "orderId" TEXT NOT NULL REFERENCES "WhatsAppOrderConfirmation"("orderId") ON DELETE CASCADE ON UPDATE CASCADE,
    "kind" TEXT NOT NULL,
    "dedupKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "messageId" TEXT,
    "recipientUserHash" CHAR(64),
    "templateName" TEXT,
    "language" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "pricingType" TEXT,
    "errorCode" TEXT,
    "lastError" TEXT,
    "revision" INTEGER NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAttemptAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "replyBy" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX "WhatsAppOrderConfirmation_responseStatus_expiresAt_idx" ON "WhatsAppOrderConfirmation"("responseStatus", "expiresAt");
CREATE INDEX "WhatsAppOrderConfirmation_responseStatus_nextReminderAt_idx" ON "WhatsAppOrderConfirmation"("responseStatus", "nextReminderAt");
CREATE INDEX "WhatsAppOrderConfirmation_consentPhone_idx" ON "WhatsAppOrderConfirmation"("consentPhone");
CREATE INDEX "WhatsAppWebhookEvent_purgeAfter_idx" ON "WhatsAppWebhookEvent"("purgeAfter");
CREATE UNIQUE INDEX "WhatsAppMessage_messageId_key" ON "WhatsAppMessage"("messageId");
CREATE UNIQUE INDEX "WhatsAppMessage_dedupKey_key" ON "WhatsAppMessage"("dedupKey");
CREATE INDEX "WhatsAppMessage_status_availableAt_idx" ON "WhatsAppMessage"("status", "availableAt");
CREATE INDEX "WhatsAppMessage_status_lastAttemptAt_idx" ON "WhatsAppMessage"("status", "lastAttemptAt");
CREATE INDEX "WhatsAppMessage_recipientUserHash_idx" ON "WhatsAppMessage"("recipientUserHash");
CREATE INDEX "WhatsAppMessage_orderId_createdAt_idx" ON "WhatsAppMessage"("orderId", "createdAt");
CREATE INDEX "WhatsAppMessage_createdAt_idx" ON "WhatsAppMessage"("createdAt");

ALTER TABLE "WhatsAppMessage" ENABLE ROW LEVEL SECURITY;

COMMIT;
