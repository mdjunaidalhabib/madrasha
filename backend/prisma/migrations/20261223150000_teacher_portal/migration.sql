-- শিক্ষক পোর্টাল: one login account per teacher + who submitted marks from the portal.
-- Additive only; safe to run before the new backend.
CREATE TABLE IF NOT EXISTS "teacher_portal_accounts" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "teacher_id" INTEGER NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMP(3),
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMP(3),
    "password_reset_at" TIMESTAMP(3),
    "password_reset_by" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "teacher_portal_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_teacher_portal_accounts_teacher" ON "teacher_portal_accounts"("teacher_id");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_teacher_portal_accounts_phone" ON "teacher_portal_accounts"("madrasa_id", "phone");
DO $$ BEGIN
  ALTER TABLE "teacher_portal_accounts" ADD CONSTRAINT "teacher_portal_accounts_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "teacher_portal_accounts" ADD CONSTRAINT "teacher_portal_accounts_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "teachers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "mark_submissions" ADD COLUMN IF NOT EXISTS "submitted_by_teacher_id" INTEGER;
