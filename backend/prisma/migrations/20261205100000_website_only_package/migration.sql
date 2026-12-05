-- "Website-only" service package: an institution can buy only the public website.
ALTER TABLE "madrasas" ADD COLUMN IF NOT EXISTS "service_package" VARCHAR(20) NOT NULL DEFAULT 'FULL';

-- Manually entered teacher profiles for the public website.
CREATE TABLE IF NOT EXISTS "website_teachers" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "name" VARCHAR(190) NOT NULL,
    "designation" VARCHAR(190),
    "subject" VARCHAR(190),
    "qualification" VARCHAR(255),
    "photo_url" VARCHAR(255),
    "phone" VARCHAR(20),
    "email" VARCHAR(190),
    "bio" TEXT,
    "is_published" INTEGER DEFAULT 1,
    "sort_order" INTEGER DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_teachers_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_website_teachers_madrasa" ON "website_teachers"("madrasa_id", "is_published", "sort_order");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'website_teachers_madrasa_id_fkey') THEN
        ALTER TABLE "website_teachers" ADD CONSTRAINT "website_teachers_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
