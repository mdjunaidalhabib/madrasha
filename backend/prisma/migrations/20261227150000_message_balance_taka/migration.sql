-- SMS/Email billing: message credits -> Taka balance without expiry.
-- Additive: the old credit columns stay as they were (frozen history).
-- The ADD COLUMNs deliberately have no IF NOT EXISTS: a second run must fail
-- instead of converting (and paying out) the balances twice.

ALTER TABLE "platform_message_pricing"
  ADD COLUMN "low_balance_threshold" DECIMAL(10,2) NOT NULL DEFAULT 50,
  ADD COLUMN "min_recharge" DECIMAL(10,2) NOT NULL DEFAULT 100;
UPDATE "platform_message_pricing"
  SET "low_balance_threshold" = ROUND("low_credit_threshold" * "selling_price", 2);

-- Packages: pay `price`, get `balance_amount` (the difference is the bonus).
-- An existing package keeps buying at least as many messages as before, and
-- never gives less balance than what is paid for it.
ALTER TABLE "message_packages" ADD COLUMN "balance_amount" DECIMAL(12,2) NOT NULL DEFAULT 0;
UPDATE "message_packages" p
  SET "balance_amount" = GREATEST(
    p."price",
    ROUND(p."credit" * COALESCE((SELECT g."selling_price" FROM "platform_message_pricing" g WHERE g."channel" = p."channel"), 0.5), 2)
  );

-- Requests: package is optional (any-amount recharge); balance_amount is what
-- approval adds, fixed when the request is made (NULL = requested before this).
ALTER TABLE "message_purchase_requests"
  ALTER COLUMN "package_id" DROP NOT NULL,
  ADD COLUMN "balance_amount" DECIMAL(12,2);

ALTER TABLE "message_usage_logs" ALTER COLUMN "total_cost" TYPE DECIMAL(12,4);

ALTER TABLE "billing_transactions"
  ALTER COLUMN "credit_delta" SET DEFAULT 0,
  ALTER COLUMN "balance_after" SET DEFAULT 0,
  ADD COLUMN "balance_delta" DECIMAL(14,4),
  ADD COLUMN "balance_after_amount" DECIMAL(14,4);

-- Wallets: every credit still usable today becomes Taka at that institution's
-- own price per message, so nobody loses a single message. Credits of an
-- already expired package were not usable and are not converted (they stay
-- readable in remaining_credit).
ALTER TABLE "message_subscriptions"
  ALTER COLUMN "expiry_date" DROP NOT NULL,
  ADD COLUMN "balance" DECIMAL(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN "total_added" DECIMAL(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN "total_spent" DECIMAL(14,4) NOT NULL DEFAULT 0;

UPDATE "message_subscriptions" s
  SET "balance" = s."remaining_credit" * r."rate",
      "total_added" = s."remaining_credit" * r."rate"
  FROM (
    SELECT w."id", COALESCE(o."selling_price", g."selling_price", 0.5) AS "rate"
    FROM "message_subscriptions" w
    LEFT JOIN "madrasa_message_pricing" o ON o."madrasa_id" = w."madrasa_id" AND o."channel" = w."channel"
    LEFT JOIN "platform_message_pricing" g ON g."channel" = w."channel"
  ) r
  WHERE r."id" = s."id" AND s."status" = 'ACTIVE' AND s."expiry_date" >= NOW() AND s."remaining_credit" > 0;

INSERT INTO "billing_transactions"
  ("madrasa_id", "channel", "type", "credit_delta", "balance_after", "balance_delta", "balance_after_amount", "note", "performed_by_type")
  SELECT "madrasa_id", "channel", 'MANUAL_CREDIT', 0, 0, "balance", "balance",
         'আগের ' || "remaining_credit" || 'টি মেসেজ ক্রেডিট টাকায় রূপান্তর', 'SYSTEM'
  FROM "message_subscriptions" WHERE "balance" > 0;

DROP INDEX IF EXISTS "idx_message_subscription_expiry";
