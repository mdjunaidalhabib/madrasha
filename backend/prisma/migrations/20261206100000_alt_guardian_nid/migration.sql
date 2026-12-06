-- বিকল্প অভিভাবকের NID / জন্ম নিবন্ধন নম্বর
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "alt_guardian_nid" VARCHAR(50);
