-- Madrasa: তালিমী মুরুব্বি; school/college/KG: রেফারেন্স (same columns, label differs).
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "reference_name" VARCHAR(200);
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "reference_phone" VARCHAR(20);
