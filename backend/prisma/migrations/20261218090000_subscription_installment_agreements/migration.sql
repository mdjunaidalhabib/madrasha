ALTER TABLE "madrasa_subscriptions"
  ADD COLUMN "agreed_amount" DECIMAL(10,2);

UPDATE "madrasa_subscriptions"
SET "agreed_amount" = COALESCE("price_paid", 0);
