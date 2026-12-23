-- ক্লাস শিক্ষক + teacher-portal student attendance. Additive only.
ALTER TABLE "madrasa_classes" ADD COLUMN IF NOT EXISTS "class_teacher_id" INTEGER;
CREATE INDEX IF NOT EXISTS "idx_madrasa_classes_class_teacher" ON "madrasa_classes"("madrasa_id", "class_teacher_id");
DO $$ BEGIN
  ALTER TABLE "madrasa_classes" ADD CONSTRAINT "madrasa_classes_class_teacher_id_fkey" FOREIGN KEY ("class_teacher_id") REFERENCES "teachers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "attendances" ADD COLUMN IF NOT EXISTS "marked_by_teacher_id" INTEGER;
ALTER TABLE "attendance_changes" ADD COLUMN IF NOT EXISTS "changed_by_teacher_id" INTEGER;
ALTER TABLE "attendance_policies" ADD COLUMN IF NOT EXISTS "class_teacher_marking" BOOLEAN NOT NULL DEFAULT true;
