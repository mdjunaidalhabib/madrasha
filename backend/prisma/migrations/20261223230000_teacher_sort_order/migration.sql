-- শিক্ষকের প্রদর্শন ক্রম (ক্রম), রেজি. নং থেকে আলাদা। Additive only.
ALTER TABLE "teachers" ADD COLUMN IF NOT EXISTS "sort_order" INTEGER;

-- Existing teachers keep today's order: 1..n per madrasa by registration no.
UPDATE "teachers" t
SET "sort_order" = s.rn
FROM (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "madrasa_id" ORDER BY "registration_no", "id") AS rn
  FROM "teachers"
) s
WHERE t."id" = s."id" AND t."sort_order" IS NULL;

CREATE INDEX IF NOT EXISTS "idx_teachers_madrasa_sort" ON "teachers"("madrasa_id", "sort_order");
