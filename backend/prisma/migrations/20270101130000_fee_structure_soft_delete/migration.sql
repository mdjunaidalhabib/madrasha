-- A deleted fee that already has invoices is hidden instead of removed, so its
-- invoices keep their link and the same fee is never billed twice. Additive only.
ALTER TABLE "fee_structures" ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP(3);
