-- Optional district from the public demo form (Bangla name, e.g. "ঢাকা").
ALTER TABLE "platform_leads" ADD COLUMN IF NOT EXISTS "district" VARCHAR(60);
