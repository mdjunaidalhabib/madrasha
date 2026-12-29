-- Characters per SMS, set once by Super Admin for every institution. Additive only.
CREATE TABLE IF NOT EXISTS "platform_sms_limits" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "unicode_single" INTEGER NOT NULL DEFAULT 70,
    "unicode_multi" INTEGER NOT NULL DEFAULT 67,
    "gsm_single" INTEGER NOT NULL DEFAULT 160,
    "gsm_multi" INTEGER NOT NULL DEFAULT 153,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "platform_sms_limits_pkey" PRIMARY KEY ("id")
);
