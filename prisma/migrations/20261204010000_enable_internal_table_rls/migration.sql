-- Application requests reach these tables through the PostgreSQL owner, not the Data API.
ALTER TABLE IF EXISTS public."ProductCost" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."Review" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."WhatsAppOrderConfirmation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."WhatsAppWebhookEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public._prisma_migrations ENABLE ROW LEVEL SECURITY;
