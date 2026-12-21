-- Automatic confirmation email (with the demo link) to whoever fills the
-- public demo form. Singleton row id = 1, created on first save.
CREATE TABLE "platform_lead_confirm_email" (
  "id" INTEGER NOT NULL DEFAULT 1 PRIMARY KEY,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "subject" VARCHAR(200) NOT NULL,
  "body" TEXT NOT NULL,
  "demo_url" VARCHAR(500),
  "demo_note" VARCHAR(1000),
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
