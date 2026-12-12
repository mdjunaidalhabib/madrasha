-- প্ল্যান গ্রুপ + প্রতি ৫০ জনে আলাদা প্ল্যান।
-- 1. plan_groups টেবিল ও plans.group_id।
-- 2. বিদ্যমান প্রতিটি FULL প্ল্যান (Starter, Basic … Max) = একটি গ্রুপ, আর সেই
--    প্ল্যান তার গ্রুপের সর্বোচ্চ ধাপ। আগের টিয়ার ও এই টিয়ারের মাঝে প্রতি ৫০
--    জনে একটি করে নতুন প্ল্যান তৈরি হয় (যেমন 150, 250, 350 …)।
-- 3. নতুন প্ল্যানের দাম/নবায়ন দাম = পাশের দুই টিয়ারের দামের মাঝে সমানভাবে
--    (লিনিয়ার), ১০০ টাকায় রাউন্ড। অতিরিক্ত শিক্ষার্থী রেট, মেয়াদ, ইউজার
--    সীমা, রং, ট্যাগলাইন ও রেজি. ব্লক উপরের টিয়ার থেকে কপি।
-- বিদ্যমান প্ল্যান, তাদের আইডি, দাম, সাবস্ক্রিপশন ও পেমেন্ট বদলায় না।
-- একই শিক্ষার্থী সীমা বা একই নামের প্ল্যান আগে থাকলে সেটি আর তৈরি হয় না, তাই
-- আবার চালালেও ক্ষতি নেই।

CREATE TABLE IF NOT EXISTS "plan_groups" (
  "id" SERIAL PRIMARY KEY,
  "name" VARCHAR(100) NOT NULL,
  "name_bn" VARCHAR(100),
  "tagline" TEXT,
  "tagline_bn" TEXT,
  "accent_color" VARCHAR(9),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "service_package" VARCHAR(20) NOT NULL DEFAULT 'FULL',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "plan_groups_service_package_check" CHECK ("service_package" IN ('FULL', 'WEBSITE_ONLY'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "uniq_plan_group_name" ON "plan_groups" ("name");

ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "group_id" INTEGER;
CREATE INDEX IF NOT EXISTS "idx_plans_group_id" ON "plans" ("group_id");
DO $$ BEGIN
  ALTER TABLE "plans" ADD CONSTRAINT "plans_group_id_fkey"
    FOREIGN KEY ("group_id") REFERENCES "plan_groups" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
DECLARE
  tier RECORD;
  prev_limit INTEGER := 0;
  prev_price NUMERIC := 0;
  prev_renewal NUMERIC := 0;
  tier_renewal NUMERIC;
  step INTEGER;
  frac NUMERIC;
  gid INTEGER;
  gorder INTEGER := 0;
  new_id INTEGER;
BEGIN
  FOR tier IN
    SELECT * FROM "plans"
    WHERE "deleted_at" IS NULL AND "service_package" = 'FULL' AND "student_limit" > 0
    ORDER BY "student_limit", "id"
  LOOP
    gorder := gorder + 1;
    tier_renewal := COALESCE(tier."renewal_price", tier."price", 0);

    INSERT INTO "plan_groups" ("name", "name_bn", "tagline", "tagline_bn", "accent_color", "sort_order", "service_package")
    VALUES (tier."name", tier."name_bn", tier."tagline", tier."tagline_bn", tier."accent_color", gorder, 'FULL')
    ON CONFLICT ("name") DO NOTHING;
    SELECT "id" INTO gid FROM "plan_groups" WHERE "name" = tier."name";

    UPDATE "plans" SET "group_id" = gid WHERE "id" = tier."id" AND "group_id" IS NULL;

    step := (prev_limit / 50 + 1) * 50;
    WHILE step < tier."student_limit" LOOP
      IF NOT EXISTS (
        SELECT 1 FROM "plans"
        WHERE "deleted_at" IS NULL AND "service_package" = 'FULL' AND "student_limit" = step
      ) THEN
        frac := (step - prev_limit)::NUMERIC / (tier."student_limit" - prev_limit);
        INSERT INTO "plans" (
          "name", "name_bn", "student_limit", "user_limit", "duration_days", "price", "renewal_price",
          "extra_student_price_first", "extra_student_price_renewal", "is_active", "sort_order",
          "tagline", "tagline_bn", "show_on_landing", "is_featured", "accent_color", "service_package", "group_id"
        ) VALUES (
          tier."name" || ' ' || step,
          COALESCE(tier."name_bn", tier."name") || ' ' || translate(step::TEXT, '0123456789', '০১২৩৪৫৬৭৮৯'),
          step, tier."user_limit", tier."duration_days",
          ROUND((prev_price + (COALESCE(tier."price", 0) - prev_price) * frac) / 100) * 100,
          LEAST(
            ROUND((prev_renewal + (tier_renewal - prev_renewal) * frac) / 100) * 100,
            ROUND((prev_price + (COALESCE(tier."price", 0) - prev_price) * frac) / 100) * 100
          ),
          tier."extra_student_price_first", tier."extra_student_price_renewal", tier."is_active", 0,
          tier."tagline", tier."tagline_bn", tier."show_on_landing", 0, tier."accent_color", 'FULL', gid
        )
        ON CONFLICT ("name") DO NOTHING
        RETURNING "id" INTO new_id;

        IF new_id IS NOT NULL THEN
          INSERT INTO "plan_division_reg_blocks" ("plan_id", "division_id", "block_size")
          SELECT new_id, "division_id", "block_size"
          FROM "plan_division_reg_blocks" WHERE "plan_id" = tier."id";
        END IF;
        new_id := NULL;
      END IF;
      step := step + 50;
    END LOOP;

    prev_limit := tier."student_limit";
    prev_price := COALESCE(tier."price", 0);
    prev_renewal := tier_renewal;
  END LOOP;
END $$;

-- Catalogue order: FULL plans by student count, then the website plan(s).
UPDATE "plans" AS p
SET "sort_order" = ordered.position
FROM (
  SELECT "id", ROW_NUMBER() OVER (
    ORDER BY ("service_package" = 'WEBSITE_ONLY'), "student_limit", "sort_order", "id"
  ) AS position
  FROM "plans" WHERE "deleted_at" IS NULL
) AS ordered
WHERE p."id" = ordered."id" AND p."sort_order" IS DISTINCT FROM ordered.position;
