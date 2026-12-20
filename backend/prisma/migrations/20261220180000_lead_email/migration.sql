-- Demo form now asks for an email (the demo is sent there). Nullable:
-- older and hand-added leads have none.
ALTER TABLE "platform_leads" ADD COLUMN "email" VARCHAR(200);
