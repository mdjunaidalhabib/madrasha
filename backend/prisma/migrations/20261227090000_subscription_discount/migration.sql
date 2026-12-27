-- Negotiated discount of one term. agreed_amount stays the net total to pay;
-- NULL = no discount was ever recorded for the term.
ALTER TABLE "madrasa_subscriptions"
  ADD COLUMN IF NOT EXISTS "discount_amount" DECIMAL(10,2);
