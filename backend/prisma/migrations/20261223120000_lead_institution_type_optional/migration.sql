-- The short demo form (name, phone, institution, optional email) no longer
-- asks for the institution type. Existing rows keep their value; nothing is
-- dropped. Safe to run before the new backend (old code always sends a type).
ALTER TABLE "platform_leads" ALTER COLUMN "institution_type" DROP NOT NULL;
