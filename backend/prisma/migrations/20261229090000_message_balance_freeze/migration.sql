-- Super admin can freeze an institution's SMS/Email balance. Additive only.
ALTER TABLE "message_subscriptions" ADD COLUMN IF NOT EXISTS "frozen_at" TIMESTAMP(3);
ALTER TABLE "message_subscriptions" ADD COLUMN IF NOT EXISTS "freeze_note" VARCHAR(300);
