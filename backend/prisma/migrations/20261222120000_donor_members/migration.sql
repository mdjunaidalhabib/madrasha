-- দাতা সদস্য (donor member) module - types, members, pledges, payments, waivers.
-- Purely additive (new enums/tables only).

-- CreateEnum
CREATE TYPE "DonorFrequency" AS ENUM ('MONTHLY', 'QUARTERLY', 'YEARLY', 'ONE_TIME');

-- CreateEnum
CREATE TYPE "DonorMemberStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'DECEASED', 'CANCELLED');

-- CreateTable
CREATE TABLE "donor_member_types" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "frequency" "DonorFrequency" NOT NULL,
    "default_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "fund_name" VARCHAR(120),
    "category_name" VARCHAR(120),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_member_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donor_members" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "member_no" INTEGER NOT NULL,
    "type_id" INTEGER,
    "name" VARCHAR(200) NOT NULL,
    "phone" VARCHAR(30),
    "alt_phone" VARCHAR(30),
    "address" VARCHAR(255),
    "area" VARCHAR(120),
    "photo_url" VARCHAR(500),
    "reference_name" VARCHAR(200),
    "join_date" DATE,
    "status" "DonorMemberStatus" NOT NULL DEFAULT 'ACTIVE',
    "sms_opt_in" BOOLEAN NOT NULL DEFAULT true,
    "note" VARCHAR(500),
    "created_by" INTEGER,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donor_pledges" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "member_id" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "frequency" "DonorFrequency" NOT NULL,
    "start_month" DATE NOT NULL,
    "end_month" DATE,
    "created_by" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_pledges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donor_payments" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "member_id" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paid_on" DATE NOT NULL,
    "method" VARCHAR(80),
    "receipt_no" VARCHAR(40) NOT NULL,
    "account_id" INTEGER,
    "note" VARCHAR(500),
    "collected_by" INTEGER,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donor_waivers" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "member_id" INTEGER NOT NULL,
    "period_start" DATE NOT NULL,
    "reason" VARCHAR(255) NOT NULL,
    "created_by" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_waivers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_donor_member_types_madrasa_sort" ON "donor_member_types"("madrasa_id", "sort_order");

-- CreateIndex
CREATE INDEX "idx_donor_members_madrasa_deleted" ON "donor_members"("madrasa_id", "deleted_at");

-- CreateIndex
CREATE INDEX "idx_donor_members_madrasa_area" ON "donor_members"("madrasa_id", "area");

-- CreateIndex
CREATE INDEX "idx_donor_members_type" ON "donor_members"("type_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_members_madrasa_member_no" ON "donor_members"("madrasa_id", "member_no");

-- CreateIndex
CREATE INDEX "idx_donor_pledges_member_start" ON "donor_pledges"("member_id", "start_month");

-- CreateIndex
CREATE INDEX "idx_donor_pledges_madrasa" ON "donor_pledges"("madrasa_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_payments_account" ON "donor_payments"("account_id");

-- CreateIndex
CREATE INDEX "idx_donor_payments_member_deleted" ON "donor_payments"("member_id", "deleted_at");

-- CreateIndex
CREATE INDEX "idx_donor_payments_madrasa_paid_on" ON "donor_payments"("madrasa_id", "paid_on");

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_payments_madrasa_receipt" ON "donor_payments"("madrasa_id", "receipt_no");

-- CreateIndex
CREATE INDEX "idx_donor_waivers_madrasa" ON "donor_waivers"("madrasa_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_waivers_member_period" ON "donor_waivers"("member_id", "period_start");

-- AddForeignKey
ALTER TABLE "donor_member_types" ADD CONSTRAINT "donor_member_types_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_members" ADD CONSTRAINT "donor_members_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_members" ADD CONSTRAINT "donor_members_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "donor_member_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_pledges" ADD CONSTRAINT "donor_pledges_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_pledges" ADD CONSTRAINT "donor_pledges_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "donor_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_payments" ADD CONSTRAINT "donor_payments_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_payments" ADD CONSTRAINT "donor_payments_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "donor_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_payments" ADD CONSTRAINT "donor_payments_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_waivers" ADD CONSTRAINT "donor_waivers_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_waivers" ADD CONSTRAINT "donor_waivers_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "donor_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

