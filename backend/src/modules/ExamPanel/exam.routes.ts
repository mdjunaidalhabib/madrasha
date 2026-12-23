import { Router } from "express";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware } from "../../shared/middleware/rbac.middleware";
import { validate } from "../../shared/middleware/validate.middleware";
import {
  createExamSchema,
  updateExamSchema,
  deleteExamSchema,
  reorderExamsSchema,
  saveGeneralGradeSchema,
  updateGeneralGradeSchema,
  deleteGeneralGradeSchema,
  saveMadrasaGradeSchema,
  updateMadrasaGradeSchema,
  deleteMadrasaGradeSchema,
  updateFailMarkSchema,
  updateDivisionFailMarkSchema,
} from "./exam.validation";
import {
  getExams,
  createExam,
  updateExam,
  deleteExam,
  reorderExams,
  getGeneralGrades,
  saveGeneralGrade,
  updateGeneralGrade,
  deleteGeneralGrade,
  getMadrasaGrades,
  saveMadrasaGrade,
  updateMadrasaGrade,
  deleteMadrasaGrade,
  getFailMark,
  updateFailMark,
  getDivisionFailMarks,
  updateDivisionFailMark,
} from "./exam.controller";
import { updateQuestionPaperDeadline } from "../question-paper/submissions/qp-submission.controller";

const router = Router();

router.use(tenantMiddleware, authMiddleware);

// NOTE: MUHTAMIM/SUPER_ADMIN always bypass rbacMiddleware, and TALIMAT
// has a fallback covering exam.* (see rbac-policy.ts).

/* ================= EXAM ================= */
router.get("/exams", rbacMiddleware("exam.read"), getExams);
router.post("/exams", rbacMiddleware("exam.manage"), validate(createExamSchema), createExam);
router.put("/exams/reorder", rbacMiddleware("exam.manage"), validate(reorderExamsSchema), reorderExams);
router.put("/exams/:id", rbacMiddleware("exam.manage"), validate(updateExamSchema), updateExam);
// প্রশ্নপত্র জমার শেষ সময় (teacher portal question-paper submissions).
router.put("/exams/:id/question-paper-deadline", rbacMiddleware("exam.manage"), updateQuestionPaperDeadline);
router.delete("/exams/:id", rbacMiddleware("exam.manage"), validate(deleteExamSchema), deleteExam);

/* ================= GENERAL GRADES ================= */
router.get("/general-grades", rbacMiddleware("exam.read"), getGeneralGrades);
router.post("/general-grades", rbacMiddleware("exam.manage"), validate(saveGeneralGradeSchema), saveGeneralGrade);
router.put(
  "/general-grades/:id",
  rbacMiddleware("exam.manage"),
  validate(updateGeneralGradeSchema),
  updateGeneralGrade,
);
router.delete(
  "/general-grades/:id",
  rbacMiddleware("exam.manage"),
  validate(deleteGeneralGradeSchema),
  deleteGeneralGrade,
);

/* ================= MADRASA GRADES ================= */
router.get("/madrasa-grades", rbacMiddleware("exam.read"), getMadrasaGrades);
router.post("/madrasa-grades", rbacMiddleware("exam.manage"), validate(saveMadrasaGradeSchema), saveMadrasaGrade);
router.put(
  "/madrasa-grades/:id",
  rbacMiddleware("exam.manage"),
  validate(updateMadrasaGradeSchema),
  updateMadrasaGrade,
);
router.delete(
  "/madrasa-grades/:id",
  rbacMiddleware("exam.manage"),
  validate(deleteMadrasaGradeSchema),
  deleteMadrasaGrade,
);

/* ================= SETTINGS ================= */
router.get("/fail-mark", rbacMiddleware("exam.read"), getFailMark);
router.post("/fail-mark", rbacMiddleware("exam.manage"), validate(updateFailMarkSchema), updateFailMark);
router.get("/fail-mark/divisions", rbacMiddleware("exam.read"), getDivisionFailMarks);
router.post(
  "/fail-mark/divisions/:divisionId",
  rbacMiddleware("exam.manage"),
  validate(updateDivisionFailMarkSchema),
  updateDivisionFailMark,
);

export default router;
