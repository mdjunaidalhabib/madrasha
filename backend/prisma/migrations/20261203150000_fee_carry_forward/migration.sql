-- আগের সেশনের বকেয়া স্থানান্তর (carry forward). Additive only: a new audit
-- table plus a nullable pointer on invoices. No existing invoice, payment or
-- account row is changed.
CREATE TABLE IF NOT EXISTS "fee_carry_forwards" (
  "id" SERIAL NOT NULL,
  "madrasa_id" INTEGER NOT NULL,
  "student_id" INTEGER NOT NULL,
  "from_session_id" INTEGER NOT NULL,
  "to_session_id" INTEGER NOT NULL,
  "amount" DECIMAL(10,2) NOT NULL,
  "invoice_count" INTEGER NOT NULL,
  "source" VARCHAR(20) NOT NULL,
  "created_by" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fee_carry_forwards_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fee_carry_forwards_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fee_carry_forwards_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fee_carry_forwards_from_session_id_fkey" FOREIGN KEY ("from_session_id") REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "fee_carry_forwards_to_session_id_fkey" FOREIGN KEY ("to_session_id") REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "uniq_fee_carry_forward_student_sessions" ON "fee_carry_forwards"("student_id", "from_session_id", "to_session_id");
CREATE INDEX IF NOT EXISTS "idx_fee_carry_forward_madrasa_to_session" ON "fee_carry_forwards"("madrasa_id", "to_session_id");

ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "carry_forward_id" INTEGER;
CREATE INDEX IF NOT EXISTS "idx_invoice_carry_forward" ON "invoices"("carry_forward_id");
DO $$ BEGIN
  ALTER TABLE "invoices" ADD CONSTRAINT "invoices_carry_forward_id_fkey" FOREIGN KEY ("carry_forward_id") REFERENCES "fee_carry_forwards"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
