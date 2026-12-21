-- Separate demo link + login per institution type (madrasa/school/college/kindergarten).
ALTER TABLE "platform_lead_confirm_email" ADD COLUMN "demo_by_type" JSONB;
