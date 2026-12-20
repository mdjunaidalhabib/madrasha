-- New-lead alert settings managed from the Super Admin panel (replaces env LEAD_ALERT_PHONES).
CREATE TYPE "LeadAlertChannel" AS ENUM ('SMS', 'EMAIL', 'BOTH');

CREATE TABLE "platform_lead_alert_settings" (
  "id" INTEGER NOT NULL DEFAULT 1 PRIMARY KEY,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "channel" "LeadAlertChannel" NOT NULL DEFAULT 'SMS',
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "platform_lead_alert_recipients" (
  "id" SERIAL PRIMARY KEY,
  "name" VARCHAR(100) NOT NULL,
  "phone" VARCHAR(20),
  "email" VARCHAR(200),
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
