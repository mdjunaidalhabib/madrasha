-- দাতা সদস্য Phase 3: সদস্য পোর্টাল (ফোন + পাসওয়ার্ড, অভিভাবকের মতো), অনলাইন চাঁদা জমার আবেদন, পুরনো দাতা আমদানি.
-- Additive only.

-- CreateEnum
CREATE TYPE "DonorClaimStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "donor_payments" ADD COLUMN "source" VARCHAR(20) NOT NULL DEFAULT 'OFFICE',
ADD COLUMN "is_legacy" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "donor_portal_settings" (
    "madrasa_id" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "allow_online_claim" BOOLEAN NOT NULL DEFAULT true,
    "pay_instructions" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_portal_settings_pkey" PRIMARY KEY ("madrasa_id")
);

-- CreateTable
CREATE TABLE "donor_portal_accounts" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMP(3),
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMP(3),
    "password_reset_at" TIMESTAMP(3),
    "password_reset_by" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_portal_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donor_payment_claims" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "member_id" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" VARCHAR(40) NOT NULL,
    "sender_number" VARCHAR(40),
    "trx_id" VARCHAR(80),
    "paid_on" DATE NOT NULL,
    "note" VARCHAR(500),
    "status" "DonorClaimStatus" NOT NULL DEFAULT 'PENDING',
    "reviewed_by" INTEGER,
    "reviewed_at" TIMESTAMP(3),
    "reject_reason" VARCHAR(255),
    "payment_id" INTEGER,
    "submitted_phone" VARCHAR(30),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_payment_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_portal_accounts_phone" ON "donor_portal_accounts"("madrasa_id", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_payment_claims_payment" ON "donor_payment_claims"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_payment_claims_trx" ON "donor_payment_claims"("madrasa_id", "method", "trx_id");

-- CreateIndex
CREATE INDEX "idx_donor_payment_claims_status" ON "donor_payment_claims"("madrasa_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "idx_donor_payment_claims_member" ON "donor_payment_claims"("member_id");

-- AddForeignKey
ALTER TABLE "donor_portal_settings" ADD CONSTRAINT "donor_portal_settings_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_portal_accounts" ADD CONSTRAINT "donor_portal_accounts_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_payment_claims" ADD CONSTRAINT "donor_payment_claims_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_payment_claims" ADD CONSTRAINT "donor_payment_claims_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "donor_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_payment_claims" ADD CONSTRAINT "donor_payment_claims_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "donor_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
