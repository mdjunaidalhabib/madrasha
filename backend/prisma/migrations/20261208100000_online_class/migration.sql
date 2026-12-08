-- অনলাইন ক্লাস (Online Class) - লিংক-ভিত্তিক লাইভ ক্লাস (Google Meet / Zoom / অন্যান্য)।
-- ক্লাসের সময়সূচি, অভিভাবক পোর্টাল থেকে যোগদান-হাজিরা, রেকর্ডিং লিংক ও উপকরণ।
-- শুধু নতুন টেবিল/টাইপ যোগ হয় - বিদ্যমান কোনো ডেটা পরিবর্তন হয় না।


-- CreateEnum
CREATE TYPE "OnlineClassPlatform" AS ENUM ('GOOGLE_MEET', 'ZOOM', 'OTHER');

-- CreateEnum
CREATE TYPE "OnlineClassStatus" AS ENUM ('SCHEDULED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OnlineClassAttendanceStatus" AS ENUM ('PRESENT', 'LATE', 'ABSENT');

-- CreateEnum
CREATE TYPE "OnlineClassAttendanceSource" AS ENUM ('AUTO', 'MANUAL');

-- CreateEnum
CREATE TYPE "OnlineClassMaterialKind" AS ENUM ('FILE', 'LINK', 'TEXT');

-- CreateTable
CREATE TABLE "online_classes" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "session_id" INTEGER,
    "series_id" UUID,
    "class_id" INTEGER NOT NULL,
    "section_id" INTEGER,
    "book_id" INTEGER,
    "teacher_id" INTEGER,
    "title" VARCHAR(200),
    "platform" "OnlineClassPlatform" NOT NULL,
    "meeting_url" VARCHAR(500) NOT NULL,
    "meeting_password" VARCHAR(100),
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "status" "OnlineClassStatus" NOT NULL DEFAULT 'SCHEDULED',
    "recording_url" VARCHAR(500),
    "sms_reminder" BOOLEAN NOT NULL DEFAULT false,
    "push_reminder" BOOLEAN NOT NULL DEFAULT false,
    "auto_attendance" BOOLEAN NOT NULL DEFAULT true,
    "purdah_notice" BOOLEAN NOT NULL DEFAULT false,
    "reminder_sent_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "cancelled_by" INTEGER,
    "created_by" INTEGER,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "online_classes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "online_class_attendances" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "online_class_id" INTEGER NOT NULL,
    "student_id" INTEGER NOT NULL,
    "status" "OnlineClassAttendanceStatus" NOT NULL,
    "source" "OnlineClassAttendanceSource" NOT NULL,
    "joined_at" TIMESTAMP(3),
    "marked_by" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "online_class_attendances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "online_class_materials" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "online_class_id" INTEGER NOT NULL,
    "kind" "OnlineClassMaterialKind" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "url" VARCHAR(1000),
    "body" TEXT,
    "file_size" INTEGER,
    "created_by" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "online_class_materials_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_online_class_madrasa_start" ON "online_classes"("madrasa_id", "deleted_at", "starts_at");

-- CreateIndex
CREATE INDEX "idx_online_class_madrasa_class_start" ON "online_classes"("madrasa_id", "class_id", "starts_at");

-- CreateIndex
CREATE INDEX "idx_online_class_madrasa_teacher_start" ON "online_classes"("madrasa_id", "teacher_id", "starts_at");

-- CreateIndex
CREATE INDEX "idx_online_class_madrasa_series" ON "online_classes"("madrasa_id", "series_id");

-- CreateIndex
CREATE INDEX "idx_online_class_status_start" ON "online_classes"("status", "starts_at");

-- CreateIndex
CREATE INDEX "idx_online_class_attendance_madrasa_student" ON "online_class_attendances"("madrasa_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "uniq_online_class_attendance_student" ON "online_class_attendances"("online_class_id", "student_id");

-- CreateIndex
CREATE INDEX "idx_online_class_material_class" ON "online_class_materials"("madrasa_id", "online_class_id");

-- AddForeignKey
ALTER TABLE "online_classes" ADD CONSTRAINT "online_classes_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_classes" ADD CONSTRAINT "online_classes_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_classes" ADD CONSTRAINT "online_classes_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_classes" ADD CONSTRAINT "online_classes_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_classes" ADD CONSTRAINT "online_classes_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "teachers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_class_attendances" ADD CONSTRAINT "online_class_attendances_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_class_attendances" ADD CONSTRAINT "online_class_attendances_online_class_id_fkey" FOREIGN KEY ("online_class_id") REFERENCES "online_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_class_attendances" ADD CONSTRAINT "online_class_attendances_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_class_materials" ADD CONSTRAINT "online_class_materials_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_class_materials" ADD CONSTRAINT "online_class_materials_online_class_id_fkey" FOREIGN KEY ("online_class_id") REFERENCES "online_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Sanity checks Prisma cannot express.
ALTER TABLE "online_classes" ADD CONSTRAINT "chk_online_class_time_range" CHECK ("ends_at" > "starts_at");
ALTER TABLE "online_classes" ADD CONSTRAINT "chk_online_class_duration" CHECK ("duration_minutes" BETWEEN 15 AND 240);
