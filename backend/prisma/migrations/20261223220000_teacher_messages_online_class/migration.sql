-- অভিভাবককে বার্তা + teacher-portal settings + teacher-created online classes. Additive only.
ALTER TABLE "online_classes" ADD COLUMN IF NOT EXISTS "created_by_teacher_id" INTEGER;

CREATE TABLE IF NOT EXISTS "teacher_portal_settings" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "guardian_messaging" BOOLEAN NOT NULL DEFAULT true,
    "teacher_sms" BOOLEAN NOT NULL DEFAULT false,
    "sms_daily_limit" INTEGER NOT NULL DEFAULT 100,
    "online_class_create" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "teacher_portal_settings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_teacher_portal_settings_madrasa" ON "teacher_portal_settings"("madrasa_id");
DO $$ BEGIN
  ALTER TABLE "teacher_portal_settings" ADD CONSTRAINT "teacher_portal_settings_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "teacher_messages" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "teacher_id" INTEGER NOT NULL,
    "class_id" INTEGER,
    "audience" VARCHAR(20) NOT NULL DEFAULT 'CLASS',
    "title" VARCHAR(200),
    "body" TEXT NOT NULL,
    "send_sms" BOOLEAN NOT NULL DEFAULT false,
    "recipient_count" INTEGER NOT NULL DEFAULT 0,
    "sms_sent" INTEGER NOT NULL DEFAULT 0,
    "sms_failed" INTEGER NOT NULL DEFAULT 0,
    "deleted_at" TIMESTAMP(3),
    "deleted_by" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "teacher_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "idx_teacher_messages_madrasa_created" ON "teacher_messages"("madrasa_id", "created_at");
CREATE INDEX IF NOT EXISTS "idx_teacher_messages_teacher_created" ON "teacher_messages"("teacher_id", "created_at");
DO $$ BEGIN
  ALTER TABLE "teacher_messages" ADD CONSTRAINT "teacher_messages_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "teacher_messages" ADD CONSTRAINT "teacher_messages_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "teachers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "teacher_message_recipients" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "message_id" INTEGER NOT NULL,
    "student_id" INTEGER NOT NULL,
    "guardian_id" INTEGER,
    "read_at" TIMESTAMP(3),
    "sms_status" VARCHAR(20),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "teacher_message_recipients_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_teacher_message_recipient" ON "teacher_message_recipients"("message_id", "student_id");
CREATE INDEX IF NOT EXISTS "idx_teacher_msg_recipient_student" ON "teacher_message_recipients"("madrasa_id", "student_id");
CREATE INDEX IF NOT EXISTS "idx_teacher_msg_recipient_guardian" ON "teacher_message_recipients"("guardian_id", "read_at");
DO $$ BEGIN
  ALTER TABLE "teacher_message_recipients" ADD CONSTRAINT "teacher_message_recipients_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "teacher_message_recipients" ADD CONSTRAINT "teacher_message_recipients_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "teacher_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "teacher_message_recipients" ADD CONSTRAINT "teacher_message_recipients_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
