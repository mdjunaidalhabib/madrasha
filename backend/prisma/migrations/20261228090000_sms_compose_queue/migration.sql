-- একক পাঠান: queued manual SMS + saved texts and numbers. Additive only.
ALTER TABLE "sms_queue" ADD COLUMN IF NOT EXISTS "recipient_name" VARCHAR(100);
ALTER TABLE "sms_queue" ADD COLUMN IF NOT EXISTS "created_by" INTEGER;
CREATE INDEX IF NOT EXISTS "idx_sms_queue_madrasa_source" ON "sms_queue"("madrasa_id", "source", "id");

CREATE TABLE IF NOT EXISTS "sms_templates" (
  "id" SERIAL NOT NULL,
  "madrasa_id" INTEGER NOT NULL,
  "title" VARCHAR(100) NOT NULL,
  "message" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sms_templates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sms_templates_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "idx_sms_templates_madrasa" ON "sms_templates"("madrasa_id");

CREATE TABLE IF NOT EXISTS "sms_contacts" (
  "id" SERIAL NOT NULL,
  "madrasa_id" INTEGER NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "phone" VARCHAR(30) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sms_contacts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sms_contacts_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "uniq_sms_contact_phone" ON "sms_contacts"("madrasa_id", "phone");
