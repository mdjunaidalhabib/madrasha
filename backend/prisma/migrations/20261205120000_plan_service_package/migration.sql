-- Plans belong to a service package ("FULL" | "WEBSITE_ONLY"): an institution
-- can only be given a plan of its own package.
ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "service_package" VARCHAR(20) NOT NULL DEFAULT 'FULL';

-- One-time backfill, same rule the super-admin UI used to guess website plans
-- by name (isWebsitePlan) before this column existed.
UPDATE "plans"
SET "service_package" = 'WEBSITE_ONLY'
WHERE "service_package" = 'FULL'
  AND (LOWER("name") LIKE '%website%' OR COALESCE("name_bn", '') LIKE '%ওয়েবসাইট%');

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'plans_service_package_check') THEN
        ALTER TABLE "plans" ADD CONSTRAINT "plans_service_package_check" CHECK ("service_package" IN ('FULL', 'WEBSITE_ONLY'));
    END IF;
END $$;
