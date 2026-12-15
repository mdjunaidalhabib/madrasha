-- Manual suspension details (super admin): when, why, and an optional note
-- shown to the institution's account owner. All nullable - existing rows unaffected.
ALTER TABLE "madrasas" ADD COLUMN IF NOT EXISTS "suspended_at" TIMESTAMP(3);
ALTER TABLE "madrasas" ADD COLUMN IF NOT EXISTS "suspension_reason" VARCHAR(30);
ALTER TABLE "madrasas" ADD COLUMN IF NOT EXISTS "suspension_note" TEXT;

-- Expiry-reminder SMS bookkeeping (7 / 3 days before the plan ends).
ALTER TABLE "madrasa_subscriptions" ADD COLUMN IF NOT EXISTS "expiry_reminder_end_date" DATE;
ALTER TABLE "madrasa_subscriptions" ADD COLUMN IF NOT EXISTS "expiry_reminder_stage" INTEGER;
