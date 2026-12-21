-- Meta (Facebook) Pixel for the EMS marketing site, managed from Super Admin
-- → Settings. Singleton row id = 1, created on first save.
CREATE TABLE "platform_meta_pixel" (
  "id" INTEGER NOT NULL DEFAULT 1 PRIMARY KEY,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "pixel_id" VARCHAR(20),
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
