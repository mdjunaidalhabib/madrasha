-- প্রশ্নপত্র জমা (teacher portal) + per-exam deadline. Additive only.
ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "question_paper_deadline" TIMESTAMP(3);

DO $$ BEGIN
  CREATE TYPE "QuestionPaperSubmissionStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'RETURNED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "question_paper_submissions" (
    "id" SERIAL NOT NULL,
    "madrasa_id" INTEGER NOT NULL,
    "exam_id" INTEGER NOT NULL,
    "class_id" INTEGER NOT NULL,
    "book_id" INTEGER NOT NULL,
    "teacher_id" INTEGER NOT NULL,
    "status" "QuestionPaperSubmissionStatus" NOT NULL DEFAULT 'DRAFT',
    "files" JSONB NOT NULL DEFAULT '[]',
    "note" TEXT,
    "submitted_at" TIMESTAMP(3),
    "reviewed_by" INTEGER,
    "reviewed_at" TIMESTAMP(3),
    "review_comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "question_paper_submissions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_qp_submission_exam_class_book_teacher" ON "question_paper_submissions"("exam_id", "class_id", "book_id", "teacher_id");
CREATE INDEX IF NOT EXISTS "idx_qp_submissions_madrasa_exam_status" ON "question_paper_submissions"("madrasa_id", "exam_id", "status");
CREATE INDEX IF NOT EXISTS "idx_qp_submissions_teacher" ON "question_paper_submissions"("teacher_id");
DO $$ BEGIN
  ALTER TABLE "question_paper_submissions" ADD CONSTRAINT "question_paper_submissions_madrasa_id_fkey" FOREIGN KEY ("madrasa_id") REFERENCES "madrasas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "question_paper_submissions" ADD CONSTRAINT "question_paper_submissions_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "question_paper_submissions" ADD CONSTRAINT "question_paper_submissions_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "question_paper_submissions" ADD CONSTRAINT "question_paper_submissions_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "question_paper_submissions" ADD CONSTRAINT "question_paper_submissions_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "teachers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
