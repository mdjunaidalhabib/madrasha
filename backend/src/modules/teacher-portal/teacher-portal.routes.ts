import { Router } from "express";
import rateLimit from "express-rate-limit";
import { t } from "../../shared/i18n";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { teacherAuthMiddleware, teacherPortalPackageGuard } from "../../shared/middleware/teacherAuth.middleware";
import { validate } from "../../shared/middleware/validate.middleware";
import { TEACHER_PORTAL_CODES } from "./teacher-portal.constants";
import {
  cancelLeave,
  createLeave,
  getAttendance,
  getClassAttendanceClasses,
  getClassAttendanceReport,
  getClassAttendanceSheet,
  saveClassAttendanceSheet,
  getDashboard,
  getLeaves,
  getMarksSheet,
  getMarksTasks,
  getMe,
  getNotices,
  getPayslip,
  getPayslips,
  getRoutine,
  saveMarksSheet,
  submitMarks,
  teacherChangePassword,
  teacherLogin,
  confirmDuty,
  deleteQuestionPaperFile,
  downloadQuestionPaperFile,
  getDuties,
  getDuty,
  getQuestionPaperSheet,
  getQuestionPaperTasks,
  saveQuestionPaperNote,
  submitQuestionPaper,
  uploadQuestionPaperFiles,
  cancelOnlineClass,
  createOnlineClass,
  getMessage,
  getMessageOptions,
  getMessages,
  getMessageStudents,
  getOnlineClassAttendance,
  getOnlineClasses,
  getOnlineClassOptions,
  saveOnlineClassAttendance,
  sendMessage,
  setOnlineClassRecording,
  updateOnlineClass,
} from "./teacher-portal.controller";
import { memoryMultipart } from "../../shared/middleware/multipart.middleware";
import { QP_CODES, QP_MAX_FILE_BYTES, QP_MAX_FILES } from "../question-paper/submissions/qp-submission.constants";
import { teacherChangePasswordSchema, teacherLoginSchema } from "./teacher-portal.validation";

/**
 * শিক্ষক পোর্টাল - mounted at /api/teacher-portal (core/router.ts), before the
 * "/"-root routers whose blanket admin authMiddleware would reject the
 * teacher token (same reasoning as /guardian). FULL package only. No admin
 * user → the auto activity logger records nothing here; the service writes
 * its own "teacher-portal/..." rows (userId null, teacherId/teacherName in details).
 */
const router = Router();

/* Same per-IP limiter as guardian.routes.ts; the account-level lockout
   (TeacherPortalService.login) catches repeated guesses against one phone. */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    const resetTime = (req as any).rateLimit?.resetTime;
    const retryAfterSeconds = Math.max(1, Math.ceil(((resetTime?.getTime() || Date.now() + 15 * 60_000) - Date.now()) / 1000));
    res.status(429).json({
      success: false,
      message: t({ bn: "অনেকবার লগইনের চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।", en: "Too many login attempts. Please try again later." }),
      code: TEACHER_PORTAL_CODES.LOGIN_RATE_LIMITED,
      retryAfterSeconds,
    });
  },
});

const portal = [tenantMiddleware, teacherPortalPackageGuard];
const authed = [...portal, teacherAuthMiddleware];

router.post("/login", loginLimiter, ...portal, validate(teacherLoginSchema), teacherLogin);
router.post("/change-password", ...authed, validate(teacherChangePasswordSchema), teacherChangePassword);

router.get("/me", ...authed, getMe);
router.get("/dashboard", ...authed, getDashboard);
router.get("/routine", ...authed, getRoutine);
// ক্লাস শিক্ষক: class attendance (registered before the teacher's own GET /attendance).
router.get("/attendance/classes", ...authed, getClassAttendanceClasses);
router.get("/attendance/class-sheet", ...authed, getClassAttendanceSheet);
router.post("/attendance/class-sheet", ...authed, saveClassAttendanceSheet);
router.get("/attendance/class-report", ...authed, getClassAttendanceReport);
router.get("/attendance", ...authed, getAttendance);
router.get("/leaves", ...authed, getLeaves);
router.post("/leaves", ...authed, createLeave);
router.post("/leaves/:id/cancel", ...authed, cancelLeave);
router.get("/payslips", ...authed, getPayslips);
router.get("/payslips/:id", ...authed, getPayslip);
router.get("/notices", ...authed, getNotices);

// Marks entry - TeacherAssignment (class+book) enforced in the service on every call.
router.get("/marks/tasks", ...authed, getMarksTasks);
router.get("/marks/sheet", ...authed, getMarksSheet);
router.post("/marks/sheet", ...authed, saveMarksSheet);
router.post("/marks/submit", ...authed, submitMarks);

// গার্ড ডিউটি - only this teacher's own (TEACHER) invigilator rows.
router.get("/duties", ...authed, getDuties);
router.get("/duties/:id", ...authed, getDuty);
router.post("/duties/:id/confirm", ...authed, confirmDuty);

// প্রশ্নপত্র জমা - TeacherAssignment enforced in the service; files are private
// (streamed back only through the download route, never a storage URL).
const questionPaperUpload = memoryMultipart({
  maxFileBytes: QP_MAX_FILE_BYTES,
  maxFiles: QP_MAX_FILES,
  fileField: "files",
  codes: { tooLarge: QP_CODES.FILE_TOO_LARGE, tooMany: QP_CODES.TOO_MANY_FILES, invalid: QP_CODES.INVALID_UPLOAD },
});
router.get("/question-papers/tasks", ...authed, getQuestionPaperTasks);
router.get("/question-papers/sheet", ...authed, getQuestionPaperSheet);
// Auth runs BEFORE the body is buffered, so anonymous uploads never reach memory.
router.post("/question-papers/files", ...authed, questionPaperUpload, uploadQuestionPaperFiles);
router.get("/question-papers/files/:submissionId/:fileId/download", ...authed, downloadQuestionPaperFile);
router.delete("/question-papers/files/:submissionId/:fileId", ...authed, deleteQuestionPaperFile);
router.put("/question-papers/note", ...authed, saveQuestionPaperNote);
router.post("/question-papers/submit", ...authed, submitQuestionPaper);

// অনলাইন ক্লাস - classes I teach or scheduled; "my class" (assignment / ক্লাস শিক্ষক) enforced in the service.
router.get("/online-classes/options", ...authed, getOnlineClassOptions);
router.get("/online-classes", ...authed, getOnlineClasses);
router.post("/online-classes", ...authed, createOnlineClass);
router.patch("/online-classes/:id(\\d+)", ...authed, updateOnlineClass);
router.post("/online-classes/:id(\\d+)/cancel", ...authed, cancelOnlineClass);
router.put("/online-classes/:id(\\d+)/recording", ...authed, setOnlineClassRecording);
router.get("/online-classes/:id(\\d+)/attendance", ...authed, getOnlineClassAttendance);
router.put("/online-classes/:id(\\d+)/attendance", ...authed, saveOnlineClassAttendance);

// অভিভাবককে বার্তা - static paths before ":id".
router.get("/messages/options", ...authed, getMessageOptions);
router.get("/messages/students", ...authed, getMessageStudents);
router.get("/messages", ...authed, getMessages);
router.get("/messages/:id(\\d+)", ...authed, getMessage);
router.post("/messages", ...authed, sendMessage);

export default router;
