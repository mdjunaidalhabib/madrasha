-- বাণী সেকশনে একাধিক ব্যক্তি (একাধিক পরিচালক/সভাপতি)। Additive: নতুন টেবিল;
-- website_settings-এর পুরনো muhtamim_* / sovapoti_* কলাম অপরিবর্তিত থাকে, শুধু
-- তাদের বিদ্যমান তথ্য নতুন টেবিলে কপি হয়।

-- CreateTable
CREATE TABLE "website_messages" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "section" VARCHAR(20) NOT NULL,
    "name" VARCHAR(190) NOT NULL,
    "designation" VARCHAR(190),
    "photo_url" VARCHAR(255),
    "message" TEXT,
    "is_published" INTEGER DEFAULT 1,
    "sort_order" INTEGER DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_website_messages_madrasa" ON "website_messages"("madrasa_id", "section", "is_published", "sort_order");

-- AddForeignKey
ALTER TABLE "website_messages" ADD CONSTRAINT "website_messages_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Copy existing single-person messages (only rows that actually have content)
INSERT INTO "website_messages" ("madrasa_id", "section", "name", "designation", "photo_url", "message", "is_published", "sort_order")
SELECT "madrasa_id", 'muhtamim', COALESCE(NULLIF(TRIM("muhtamim_name"), ''), 'মুহতামিম'), NULLIF(TRIM("muhtamim_designation"), ''), NULLIF(TRIM("muhtamim_photo"), ''), NULLIF(TRIM("muhtamim_message"), ''), 1, 1
FROM "website_settings"
WHERE NULLIF(TRIM("muhtamim_message"), '') IS NOT NULL OR NULLIF(TRIM("muhtamim_name"), '') IS NOT NULL;

INSERT INTO "website_messages" ("madrasa_id", "section", "name", "designation", "photo_url", "message", "is_published", "sort_order")
SELECT "madrasa_id", 'sovapoti', COALESCE(NULLIF(TRIM("sovapoti_name"), ''), 'সভাপতি'), NULLIF(TRIM("sovapoti_designation"), ''), NULLIF(TRIM("sovapoti_photo"), ''), NULLIF(TRIM("sovapoti_message"), ''), 1, 1
FROM "website_settings"
WHERE NULLIF(TRIM("sovapoti_message"), '') IS NOT NULL OR NULLIF(TRIM("sovapoti_name"), '') IS NOT NULL;
