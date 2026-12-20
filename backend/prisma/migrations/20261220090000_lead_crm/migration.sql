-- Lead CRM: timeline, assignment, lost reason, re-enquiry, conversion link.
CREATE TYPE "LeadLostReason" AS ENUM ('PRICE', 'COMPETITOR', 'UNREACHABLE', 'NOT_NOW', 'NO_NEED', 'OTHER');
CREATE TYPE "LeadSource" AS ENUM ('WEBSITE', 'PHONE', 'REFERRAL', 'EVENT', 'SOCIAL', 'OTHER');
CREATE TYPE "LeadActivityType" AS ENUM ('CREATED', 'NOTE', 'CALL', 'WHATSAPP', 'SMS', 'MEETING', 'DEMO', 'STATUS_CHANGE', 'ASSIGNED', 'FOLLOW_UP_SET', 'RE_ENQUIRY', 'CONVERTED');

ALTER TABLE "platform_leads"
  ADD COLUMN "source" "LeadSource" NOT NULL DEFAULT 'WEBSITE',
  ADD COLUMN "lost_reason" "LeadLostReason",
  ADD COLUMN "lost_note" VARCHAR(500),
  ADD COLUMN "enquiry_count" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "last_enquiry_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "first_contacted_at" TIMESTAMP(3),
  ADD COLUMN "converted_at" TIMESTAMP(3),
  ADD COLUMN "assigned_to_id" INTEGER,
  ADD COLUMN "converted_madrasa_id" INTEGER;

-- Backfill: existing rows' last enquiry = creation; contacted/converted best-effort from updated_at.
UPDATE "platform_leads" SET "last_enquiry_at" = "created_at";
UPDATE "platform_leads" SET "first_contacted_at" = "updated_at" WHERE "status" <> 'NEW';
UPDATE "platform_leads" SET "converted_at" = "updated_at" WHERE "status" = 'CONVERTED';

ALTER TABLE "platform_leads" ADD CONSTRAINT "platform_leads_assigned_to_id_fkey"
  FOREIGN KEY ("assigned_to_id") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "platform_leads" ADD CONSTRAINT "platform_leads_converted_madrasa_id_fkey"
  FOREIGN KEY ("converted_madrasa_id") REFERENCES "madrasas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "platform_leads_assigned_to_id_status_idx" ON "platform_leads"("assigned_to_id", "status");
CREATE INDEX "platform_leads_converted_madrasa_id_idx" ON "platform_leads"("converted_madrasa_id");

CREATE TABLE "platform_lead_activities" (
  "id" SERIAL PRIMARY KEY,
  "lead_id" INTEGER NOT NULL,
  "type" "LeadActivityType" NOT NULL,
  "body" TEXT,
  "meta" JSONB,
  "actor_id" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_lead_activities_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "platform_leads"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "platform_lead_activities_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "platform_lead_activities_lead_id_created_at_idx" ON "platform_lead_activities"("lead_id", "created_at");

-- Seed each existing lead's timeline with a CREATED row (and its legacy notes as a NOTE).
INSERT INTO "platform_lead_activities" ("lead_id", "type", "created_at")
  SELECT "id", 'CREATED', "created_at" FROM "platform_leads";
INSERT INTO "platform_lead_activities" ("lead_id", "type", "body", "created_at")
  SELECT "id", 'NOTE', "notes", "updated_at" FROM "platform_leads" WHERE "notes" IS NOT NULL AND btrim("notes") <> '';
