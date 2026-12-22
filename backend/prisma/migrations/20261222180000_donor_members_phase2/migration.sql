-- দাতা সদস্য Phase 2 - এলাকা, আদায়কারী, জমা মেলানো, রসিদ বই, রিমাইন্ডার SMS.
-- Additive only (new enum/tables/nullable columns) + hand-written parts at the end:
-- a partial unique index for receipt-book leaves and the donor_areas backfill.
-- CreateEnum
CREATE TYPE "DonorReceiptBookStatus" AS ENUM ('ACTIVE', 'RETURNED', 'CLOSED');

-- AlterTable
ALTER TABLE "donor_members" ADD COLUMN     "area_id" INTEGER,
ADD COLUMN     "collector_id" INTEGER;

-- AlterTable
ALTER TABLE "donor_payments" ADD COLUMN     "book_id" INTEGER,
ADD COLUMN     "book_receipt_no" INTEGER,
ADD COLUMN     "collector_id" INTEGER,
ADD COLUMN     "handover_id" INTEGER,
ADD COLUMN     "is_cash" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "donor_areas" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "default_collector_id" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donor_collectors" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "phone" VARCHAR(30),
    "user_id" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "note" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_collectors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donor_handovers" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "handover_no" INTEGER NOT NULL,
    "collector_id" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "handed_on" DATE NOT NULL,
    "received_by" INTEGER,
    "note" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "donor_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donor_receipt_books" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "book_no" VARCHAR(40) NOT NULL,
    "start_no" INTEGER NOT NULL,
    "end_no" INTEGER NOT NULL,
    "collector_id" INTEGER,
    "issued_on" DATE,
    "status" "DonorReceiptBookStatus" NOT NULL DEFAULT 'ACTIVE',
    "note" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_receipt_books_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donor_receipt_voids" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "book_id" INTEGER NOT NULL,
    "leaf_no" INTEGER NOT NULL,
    "reason" VARCHAR(255) NOT NULL,
    "created_by" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_receipt_voids_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donor_reminder_settings" (
    "madrasa_id" INTEGER NOT NULL,
    "auto_enabled" BOOLEAN NOT NULL DEFAULT false,
    "day_of_month" INTEGER NOT NULL DEFAULT 5,
    "min_due_months" INTEGER NOT NULL DEFAULT 1,
    "template" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_reminder_settings_pkey" PRIMARY KEY ("madrasa_id")
);

-- CreateTable
CREATE TABLE "donor_reminder_logs" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "member_id" INTEGER NOT NULL,
    "month" DATE NOT NULL,
    "channel" VARCHAR(20) NOT NULL DEFAULT 'SMS',
    "kind" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "error" VARCHAR(255),
    "created_by" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "donor_reminder_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_donor_areas_madrasa_sort" ON "donor_areas"("madrasa_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_areas_madrasa_name" ON "donor_areas"("madrasa_id", "name");

-- CreateIndex
CREATE INDEX "idx_donor_collectors_madrasa" ON "donor_collectors"("madrasa_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_collectors_madrasa_user" ON "donor_collectors"("madrasa_id", "user_id");

-- CreateIndex
CREATE INDEX "idx_donor_handovers_collector" ON "donor_handovers"("madrasa_id", "collector_id", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_handovers_madrasa_no" ON "donor_handovers"("madrasa_id", "handover_no");

-- CreateIndex
CREATE INDEX "idx_donor_receipt_books_madrasa_status" ON "donor_receipt_books"("madrasa_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_receipt_books_madrasa_book" ON "donor_receipt_books"("madrasa_id", "book_no");

-- CreateIndex
CREATE INDEX "idx_donor_receipt_voids_madrasa" ON "donor_receipt_voids"("madrasa_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_receipt_voids_book_leaf" ON "donor_receipt_voids"("book_id", "leaf_no");

-- CreateIndex
CREATE INDEX "idx_donor_reminder_logs_madrasa_created" ON "donor_reminder_logs"("madrasa_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "uq_donor_reminder_logs_member_month_kind" ON "donor_reminder_logs"("member_id", "month", "kind");

-- CreateIndex
CREATE INDEX "idx_donor_members_area_id" ON "donor_members"("area_id");

-- CreateIndex
CREATE INDEX "idx_donor_members_collector" ON "donor_members"("collector_id");

-- CreateIndex
CREATE INDEX "idx_donor_payments_collector_handover" ON "donor_payments"("collector_id", "handover_id");

-- CreateIndex
CREATE INDEX "idx_donor_payments_book_leaf" ON "donor_payments"("book_id", "book_receipt_no");

-- CreateIndex
CREATE INDEX "idx_donor_payments_handover" ON "donor_payments"("handover_id");

-- AddForeignKey
ALTER TABLE "donor_members" ADD CONSTRAINT "donor_members_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "donor_areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_members" ADD CONSTRAINT "donor_members_collector_id_fkey" FOREIGN KEY ("collector_id") REFERENCES "donor_collectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_payments" ADD CONSTRAINT "donor_payments_collector_id_fkey" FOREIGN KEY ("collector_id") REFERENCES "donor_collectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_payments" ADD CONSTRAINT "donor_payments_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "donor_receipt_books"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_payments" ADD CONSTRAINT "donor_payments_handover_id_fkey" FOREIGN KEY ("handover_id") REFERENCES "donor_handovers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_areas" ADD CONSTRAINT "donor_areas_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_areas" ADD CONSTRAINT "donor_areas_default_collector_id_fkey" FOREIGN KEY ("default_collector_id") REFERENCES "donor_collectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_collectors" ADD CONSTRAINT "donor_collectors_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_collectors" ADD CONSTRAINT "donor_collectors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_handovers" ADD CONSTRAINT "donor_handovers_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_handovers" ADD CONSTRAINT "donor_handovers_collector_id_fkey" FOREIGN KEY ("collector_id") REFERENCES "donor_collectors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_receipt_books" ADD CONSTRAINT "donor_receipt_books_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_receipt_books" ADD CONSTRAINT "donor_receipt_books_collector_id_fkey" FOREIGN KEY ("collector_id") REFERENCES "donor_collectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_receipt_voids" ADD CONSTRAINT "donor_receipt_voids_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_receipt_voids" ADD CONSTRAINT "donor_receipt_voids_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "donor_receipt_books"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_reminder_settings" ADD CONSTRAINT "donor_reminder_settings_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_reminder_logs" ADD CONSTRAINT "donor_reminder_logs_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donor_reminder_logs" ADD CONSTRAINT "donor_reminder_logs_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "donor_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: a receipt-book leaf can back at most one live payment
-- (partial index - Prisma cannot model it; the service also checks first).
CREATE UNIQUE INDEX "uq_donor_payments_book_leaf_live" ON "donor_payments"("book_id", "book_receipt_no")
WHERE "deleted_at" IS NULL AND "book_id" IS NOT NULL AND "book_receipt_no" IS NOT NULL;

-- Backfill: one donor_areas row per distinct non-empty trimmed (madrasa_id, area)
-- of existing members (trash included), then link the members to it.
INSERT INTO "donor_areas" ("madrasa_id", "name", "sort_order", "is_active", "created_at", "updated_at")
SELECT a."madrasa_id", a."name",
       ROW_NUMBER() OVER (PARTITION BY a."madrasa_id" ORDER BY a."name") AS "sort_order",
       true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT "madrasa_id", LEFT(BTRIM("area"), 120) AS "name"
    FROM "donor_members"
    WHERE "area" IS NOT NULL AND BTRIM("area") <> ''
) a
ON CONFLICT ("madrasa_id", "name") DO NOTHING;

UPDATE "donor_members" m
SET "area_id" = a."id",
    "area" = a."name"
FROM "donor_areas" a
WHERE a."madrasa_id" = m."madrasa_id"
  AND a."name" = LEFT(BTRIM(m."area"), 120)
  AND m."area_id" IS NULL;
