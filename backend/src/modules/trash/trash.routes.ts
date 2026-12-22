import { Router } from "express";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware } from "../../shared/middleware/rbac.middleware";
import {
  getTrashedStaff,
  restoreStaff,
  permanentDeleteStaff,
  getTrashedStudents,
  getTrashedTeachers,
  getTrashedExams,
  getTrashedDivisions,
  getTrashedClasses,
  getTrashedBooks,
  getTrashedResults,
  restoreStudent,
  getStudentRestoreImpact,
  restoreTeacher,
  restoreExam,
  restoreDivision,
  restoreClass,
  restoreBook,
  restoreResult,
  permanentDeleteStudent,
  permanentDeleteTeacher,
  permanentDeleteExam,
  permanentDeleteDivision,
  permanentDeleteClass,
  permanentDeleteBook,
  permanentDeleteResult,
  getTrashedDonorMembers,
  restoreDonorMember,
  permanentDeleteDonorMember,
} from "./trash.controller";

const router = Router();

router.use(tenantMiddleware, authMiddleware);
router.get("/staff", rbacMiddleware("staff.delete"), getTrashedStaff);
router.post("/staff/:id/restore", rbacMiddleware("staff.delete"), restoreStaff);
router.delete("/staff/:id", rbacMiddleware("staff.delete"), permanentDeleteStaff);

// Trash actions for each entity are gated by that entity's own existing
// delete/manage permission — no separate "trash" permission to seed.

/* ================= STUDENTS ================= */
router.get("/students", rbacMiddleware("students.delete"), getTrashedStudents);
router.get("/students/:id/restore-impact", rbacMiddleware("students.delete"), getStudentRestoreImpact);
router.post("/students/:id/restore", rbacMiddleware("students.delete"), restoreStudent);
router.delete("/students/:id", rbacMiddleware("students.delete"), permanentDeleteStudent);

/* ================= TEACHERS ================= */
router.get("/teachers", rbacMiddleware("teachers.delete"), getTrashedTeachers);
router.post("/teachers/:id/restore", rbacMiddleware("teachers.delete"), restoreTeacher);
router.delete("/teachers/:id", rbacMiddleware("teachers.delete"), permanentDeleteTeacher);

/* ================= EXAMS ================= */
router.get("/exams", rbacMiddleware("exam.manage"), getTrashedExams);
router.post("/exams/:id/restore", rbacMiddleware("exam.manage"), restoreExam);
router.delete("/exams/:id", rbacMiddleware("exam.manage"), permanentDeleteExam);

/* ================= DIVISIONS ================= */
router.get("/divisions", rbacMiddleware("talimat.manage"), getTrashedDivisions);
router.post("/divisions/:id/restore", rbacMiddleware("talimat.manage"), restoreDivision);
router.delete("/divisions/:id", rbacMiddleware("talimat.manage"), permanentDeleteDivision);

/* ================= CLASSES ================= */
router.get("/classes", rbacMiddleware("talimat.manage"), getTrashedClasses);
router.post("/classes/:id/restore", rbacMiddleware("talimat.manage"), restoreClass);
router.delete("/classes/:id", rbacMiddleware("talimat.manage"), permanentDeleteClass);

/* ================= BOOKS ================= */
router.get("/books", rbacMiddleware("talimat.manage"), getTrashedBooks);
router.post("/books/:id/restore", rbacMiddleware("talimat.manage"), restoreBook);
router.delete("/books/:id", rbacMiddleware("talimat.manage"), permanentDeleteBook);

/* ================= RESULTS ================= */
router.get("/results", rbacMiddleware("result.manage"), getTrashedResults);
router.post("/results/:id/restore", rbacMiddleware("result.manage"), restoreResult);
router.delete("/results/:id", rbacMiddleware("result.manage"), permanentDeleteResult);

/* ================= DONOR MEMBERS (দাতা সদস্য) ================= */
// :id is the member's row id (trash rows carry both id and memberNo).
router.get("/donor-members", rbacMiddleware("donor_member.manage"), getTrashedDonorMembers);
router.post("/donor-members/:id/restore", rbacMiddleware("donor_member.manage"), restoreDonorMember);
router.delete("/donor-members/:id", rbacMiddleware("donor_member.manage"), permanentDeleteDonorMember);

export default router;
