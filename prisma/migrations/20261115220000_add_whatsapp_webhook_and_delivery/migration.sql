CREATE TABLE "WhatsAppOrderConfirmation" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "messageId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "lastAttemptAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppOrderConfirmation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WhatsAppWebhookEvent" (
    "id" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "messageId" TEXT,
    "status" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WhatsAppOrderConfirmation_orderId_key" ON "WhatsAppOrderConfirmation"("orderId");
CREATE UNIQUE INDEX "WhatsAppOrderConfirmation_messageId_key" ON "WhatsAppOrderConfirmation"("messageId");
CREATE INDEX "WhatsAppOrderConfirmation_status_createdAt_idx" ON "WhatsAppOrderConfirmation"("status", "createdAt");
CREATE UNIQUE INDEX "WhatsAppWebhookEvent_eventKey_key" ON "WhatsAppWebhookEvent"("eventKey");
CREATE INDEX "WhatsAppWebhookEvent_messageId_idx" ON "WhatsAppWebhookEvent"("messageId");

ALTER TABLE "WhatsAppOrderConfirmation" ADD CONSTRAINT "WhatsAppOrderConfirmation_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
