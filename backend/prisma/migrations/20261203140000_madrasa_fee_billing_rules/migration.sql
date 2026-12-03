ALTER TABLE "madrasas" ADD COLUMN IF NOT EXISTS "fee_billing_rules" JSONB;
ALTER TABLE "fee_categories" ADD COLUMN IF NOT EXISTS "is_session_charge" BOOLEAN NOT NULL DEFAULT false;
