-- সিস্টেম ফি ধরণের স্থায়ী পরিচয় (system_key): the name becomes a renameable
-- label. Existing rows are keyed by their current default name/flag; when a
-- tenant somehow has two candidates, the oldest row gets the key.
ALTER TABLE "fee_categories" ADD COLUMN "system_key" VARCHAR(30);

UPDATE "fee_categories" SET "system_key" = 'SESSION_CHARGE'
WHERE "id" IN (SELECT MIN("id") FROM "fee_categories" WHERE "is_session_charge" = true GROUP BY "madrasa_id");

UPDATE "fee_categories" SET "system_key" = 'ADMISSION_FEE'
WHERE "system_key" IS NULL AND "id" IN (
  SELECT MIN("id") FROM "fee_categories" WHERE "is_admission_type" = true AND "name" = 'ভর্তি ফি' GROUP BY "madrasa_id");

UPDATE "fee_categories" SET "system_key" = 'ADMISSION_FORM'
WHERE "system_key" IS NULL AND "id" IN (
  SELECT MIN("id") FROM "fee_categories" WHERE "is_admission_type" = true AND "name" = 'ভর্তি ফরম' GROUP BY "madrasa_id");

UPDATE "fee_categories" SET "system_key" = 'EXAM_FEE'
WHERE "system_key" IS NULL AND "id" IN (
  SELECT MIN("id") FROM "fee_categories" WHERE "name" = 'পরীক্ষার ফি' GROUP BY "madrasa_id");

CREATE UNIQUE INDEX "uniq_fee_category_system_key" ON "fee_categories"("madrasa_id", "system_key");
