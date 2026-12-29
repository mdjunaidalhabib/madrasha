import publicPlansRoutes from "../modules/public-plans/public-plans.routes";
import { Router } from "express";
import leadRoutes from "../modules/leads/lead.routes";

/* =========================
   IMPORT ROUTES
========================= */

// 🔐 Auth & Core
import authRoutes from "../modules/auth/auth.routes";
import dashboardRoutes from "../modules/dashboard/dashboard.routes";
import userRoutes from "../modules/users/user.routes";
import settingsRoutes from "../modules/settings/settings.routes";
import noticeRoutes from "../modules/notices/notice.routes";
import questionPaperRoutes from "../modules/question-paper/question-paper.routes";
import questionPaperSubmissionRoutes from "../modules/question-paper/submissions/qp-submission.routes";
import teacherPortalAdminExtrasRoutes from "../modules/teacher-portal/teacher-portal-admin-extras.routes";
import onlineClassRoutes from "../modules/online-class/online-class.routes";
import donorMemberRoutes from "../modules/donor-member/donor-member.routes";
import donorMemberClaimsRoutes from "../modules/donor-member/donor-member-claims.routes";
import donorPortalRoutes from "../modules/donor-portal/donor-portal.routes";
import donorMemberImportRoutes from "../modules/donor-member/donor-member-import.routes";
import activityRoutes from "../modules/activity/activity.routes";
import sidebarRoutes from "../modules/sidebar/sidebar.routes";

// 👨‍🎓 Student & Admission
import studentRoutes from "../modules/students/student.routes";

// 👨‍🎓 teacher Admission
import teacherRoutes from "../modules/teacher/teacher.routes";
import teacherAssignmentRoutes from "../modules/TeacherAssignment/teacher-assignment.routes";

// 🧑‍💼 Staff (শিক্ষক স্টাফ - non-academic staff)
import staffRoutes from "../modules/staff/staff.routes";

// 💰 Accounts & Talimat
import accountRoutes from "../modules/accounts/account.routes";
import talimatRoutes from "../modules/talimat/talimat.routes";

// 🏫 Academic Structure
import classPanalRoutes from "../modules/classPanal/class-panel.routes";

import reportsRoutes from "../modules/reports/report.routes";
import { downloadReportPdf, getReportPdfDownloadStatus } from "../modules/reports/controllers/report-export.controller";
// 👑 Super Admin
import superadminRoutes from "../modules/super-admin/superadmin.routes";
import superAdminAuthRoutes from "../modules/super-admin/superadmin.auth.routes";
import examRoutes from "../modules/ExamPanel/exam.routes";
import resultsRoutes from "../modules/ResultPanel/result-panel.routes";
import resultWorkflowRoutes from "../modules/ResultPanel/result-workflow.routes";
import markComponentRoutes from "../modules/ResultPanel/mark-component.routes";
import resultCorrectionRoutes from "../modules/ResultPanel/result-correction.routes";
import websiteRoutes from "../modules/public-website/website.routes";
import platformBrandRoutes from "../modules/super-admin/platform-brand.routes";
import { getPublicSmsLimits } from "../modules/super-admin/sms-limits.controller";

// 🗓️ Phase 1: Attendance, Routine, Promotion
import attendanceRoutes from "../modules/attendance/attendance.routes";
import attendanceDeviceRoutes from "../modules/attendance-device/attendance-device.routes";
import attendanceQrRoutes from "../modules/attendance-qr/attendance-qr.routes";
import attendanceSessionRoutes from "../modules/attendance-session/attendance-session.routes";
import attendanceAnalyticsRoutes from "../modules/attendance-analytics/attendance-analytics.routes";
import attendanceLeaveRoutes from "../modules/attendance-leave/attendance-leave.routes";
import routineRoutes from "../modules/routine/routine.routes";
import promotionRoutes from "../modules/promotion/promotion.routes";
import sessionRoutes from "../modules/session/session.routes";

// 🗓️ Exam Operations: Room, Invigilator, Seat, Exam Attendance
import examRoomRoutes from "../modules/exam-room/exam-room.routes";
import examInvigilatorRoutes from "../modules/exam-invigilator/exam-invigilator.routes";
import examSeatRoutes from "../modules/exam-seat/exam-seat.routes";
import examAttendanceRoutes from "../modules/exam-attendance/exam-attendance.routes";

// 💰 Phase 2: Fee Management
import feeRoutes from "../modules/fee/fee.routes";
import payrollRoutes from "../modules/payroll/payroll.routes";

// 📚 Library Management
import libraryRoutes from "../modules/library/library.routes";

// 🔐 Phase 3: Role & Permission Enhancement
import roleRoutes from "../modules/roles/role.routes";

// 📣 Phase 4: SMS/Email Notifications
import notificationRoutes from "../modules/notifications/notification.routes";

// 💳 SMS/Email Billing (packages, subscriptions, credit, usage ledger)
import billingRoutes from "../modules/billing/billing.routes";
import billingAdminRoutes from "../modules/billing/billing-admin.routes";

// 🖼️ Phase 4: Image/File Storage (Cloudflare R2)
import uploadRoutes from "../modules/uploads/upload.routes";
import { platformSettingsService } from "../modules/super-admin/platform-settings.service";
import { CONNECTOR_INSTALLER_KEY, publicUrlFor } from "../shared/storage/r2.service";

// 👨‍👩‍👧 Phase 5: Guardian Portal
import guardianRoutes from "../modules/guardian/guardian.routes";
// 🧑‍🏫 শিক্ষক পোর্টাল (teacher bearer token)
import teacherPortalRoutes from "../modules/teacher-portal/teacher-portal.routes";
import { teacherMessagesRouter, teacherPortalSettingsRouter } from "../modules/teacher-messages/teacher-message.routes";

// 🗑️ Trash (soft-delete) for Students, Teachers, Exams
import trashRoutes from "../modules/trash/trash.routes";

const router = Router();
router.use(leadRoutes);
router.use(publicPlansRoutes);

router.use("/website", websiteRoutes);

// Main admin panel favicon / PWA icons (public) - the Super Admin's own logo
router.use("/platform-brand", platformBrandRoutes);

// Characters per SMS (public) - what every on-screen SMS counter uses
router.get("/sms-limits", getPublicSmsLimits);

/* =========================================================
   👑 SUPER ADMIN ROUTES
========================================================= */

// Super Admin Auth
router.use("/super-admin", superAdminAuthRoutes);

// Super Admin Panel APIs
router.use("/super", superadminRoutes);

/* =========================================================
   🔐 TENANT ROUTES (Subdomain Based)
========================================================= */

// Auth
router.use("/auth", authRoutes);

// Dashboard
router.use("/dashboard", dashboardRoutes);

// Sidebar (UI config)
router.use("/sidebar", sidebarRoutes);

/* =========================================================
   👨‍👩‍👧 GUARDIAN PORTAL
   Mounted here (before any "/"-root-mounted router below, e.g.
   examRoutes/routineRoutes/feeRoutes/roleRoutes) on purpose. Those
   routers apply a blanket `router.use(tenantMiddleware, authMiddleware)`
   with no path prefix, so once Express enters ANY router mounted at
   "/", that router's own top-level middleware runs for every request
   that reaches it - including ones meant for routes registered further
   down the chain, like /guardian/login (deliberately public) and every
   other /guardian/* route (guarded by guardianAuthMiddleware, not the
   admin authMiddleware, which now explicitly rejects guardian tokens).
   Mounting /guardian before those routers ensures Express matches it
   first, so it's never accidentally shadowed by an unrelated module's
   auth check.
========================================================= */
router.use("/guardian", guardianRoutes);
// দাতা সদস্য পোর্টাল (donor bearer token) - same reasoning as /guardian above.
router.use("/donor-portal", donorPortalRoutes);
// শিক্ষক পোর্টাল (teacher bearer token, FULL package only) - same reasoning as /guardian above.
router.use("/teacher-portal", teacherPortalRoutes);

/* =========================================================
   💳 SMS/EMAIL BILLING
   Mounted here for the same reason as /guardian above: several
   modules further down (examRoutes, classPanalRoutes, routineRoutes,
   feeRoutes, libraryRoutes, roleRoutes) are mounted at "/" with their
   own blanket tenantMiddleware/authMiddleware, which would otherwise
   intercept every request - including /billing/* and
   /super/message-billing/* - before it ever reaches these routers.
========================================================= */
router.use("/billing", billingRoutes);
router.use("/super/message-billing", billingAdminRoutes);

/* =========================================================
   🖐️ ATTENDANCE DEVICES (ZKTeco K40 via local Connector)
   Mounted here for the same reason as /guardian and /billing above: the
   connector authenticates with a device key (no JWT), so it must be matched
   before the "/"-root routers below whose blanket authMiddleware would
   reject it. The router applies its own tenantMiddleware + per-route auth.
========================================================= */
router.use("/attendance-devices", attendanceDeviceRoutes);
router.use("/attendance-qr", attendanceQrRoutes);

/* Public, stable link to the Windows connector installer: redirects to the
   copy CI uploads to the platform R2 bucket. Public on purpose - the
   installer is useless without a pairing code from the admin panel. */
router.get("/downloads/attendance-connector", async (_req, res) => {
  const credentials = await platformSettingsService.resolveStorageCredentials().catch(() => null);
  if (!credentials) return res.status(503).json({ success: false, message: "Download not available yet" });
  return res.redirect(302, publicUrlFor(credentials, CONNECTOR_INSTALLER_KEY));
});

/* =========================================================
   📄 REPORT PDF DOWNLOAD (public, id-guarded)
   Mounted here for the same reason as /guardian and /billing above: a
   plain browser-triggered file download can't carry an Authorization
   header, so this one route can't sit behind tenantMiddleware/
   authMiddleware at all - it's protected instead by its own short-lived,
   unguessable id (see report-export.store.ts). It must be
   matched before the blanket-`tenantMiddleware`-at-"/" routers below
   (examRoutes etc.), or one of those swallows it first and rejects it
   for having no madrasa slug.
========================================================= */
router.get("/reports/export-pdf/:downloadId/status", getReportPdfDownloadStatus);
router.get("/reports/export-pdf/:downloadId", downloadReportPdf);

/* =========================
   CORE MODULES
========================= */

router.use("/users", userRoutes);
router.use("/settings", settingsRoutes);
router.use("/notices", noticeRoutes);
router.use("/question-papers", questionPaperRoutes);
// প্রশ্নপত্র জমা review (exam office) - prefixed mount before the "/"-root routers.
router.use("/question-paper-submissions", questionPaperSubmissionRoutes);
// শিক্ষক পোর্টাল admin helpers: teacher-list portal column + নম্বর জমার রিমাইন্ডার (staff token).
router.use("/teacher-portal-admin", teacherPortalAdminExtrasRoutes);
// অনলাইন ক্লাস - prefixed mount before the "/"-root routers below, so their
// blanket tenant/auth middleware never runs twice for these requests.
router.use("/online-classes", onlineClassRoutes);
// শিক্ষক পোর্টাল সেটিংস + শিক্ষকের বার্তা (admin) - same reasoning as /online-classes.
router.use("/teacher-portal-settings", teacherPortalSettingsRouter);
router.use("/teacher-messages", teacherMessagesRouter);
// দাতা সদস্য - same reasoning as /online-classes above.
// পুরনো দাতা আমদানি: static prefix first so "/import" never reaches "/:memberNo".
router.use("/donor-members/import", donorMemberImportRoutes);
// অনলাইন আবেদন + পোর্টাল settings/reset: per-route middleware, so every other
// /donor-members request falls through to the main router untouched.
router.use("/donor-members", donorMemberClaimsRoutes);
router.use("/donor-members", donorMemberRoutes);
router.use("/activity", activityRoutes);

/* =========================
   STUDENT MODULE
========================= */

router.use("/students", studentRoutes);
/* =========================
   TEACHER MODULE
========================= */
router.use("/teachers", teacherRoutes);
router.use("/teacher-assignments", teacherAssignmentRoutes);
router.use("/staff", staffRoutes);
/* =========================
   FINANCE & TALIMAT
========================= */

router.use("/accounts", accountRoutes);
router.use("/talimat", talimatRoutes);
router.use("/", examRoutes);
router.use("/results", resultsRoutes);
// Additive workflow/component/correction routers, mounted at the same
// "/results" prefix as result-panel.routes above (see each router's own
// file for its specific sub-paths - kept separate per concern instead of
// growing result-panel.routes.ts into an unrelated grab-bag).
router.use("/results", resultWorkflowRoutes);
router.use("/results", markComponentRoutes);
router.use("/results", resultCorrectionRoutes);

router.use("/reports", reportsRoutes);

/* =========================
   ACADEMIC STRUCTURE
========================= */
router.use("/", classPanalRoutes);
router.use("/sessions", sessionRoutes);

/* =========================
   PHASE 1: ATTENDANCE, ROUTINE, PROMOTION
========================= */
router.use("/attendance", attendanceRoutes);
router.use("/attendance-sessions", attendanceSessionRoutes);
router.use("/attendance-analytics", attendanceAnalyticsRoutes);
router.use("/attendance-leaves", attendanceLeaveRoutes);
router.use("/", routineRoutes);
router.use("/promotion", promotionRoutes);

/* =========================
   EXAM OPERATIONS: ROOM, INVIGILATOR, SEAT, EXAM ATTENDANCE
========================= */
router.use("/exam-rooms", examRoomRoutes);
router.use("/exam-invigilators", examInvigilatorRoutes);
router.use("/exam-seats", examSeatRoutes);
router.use("/exam-attendance", examAttendanceRoutes);

/* =========================
   PHASE 2: FEE MANAGEMENT
========================= */
router.use("/", feeRoutes);
router.use("/payroll", payrollRoutes);

/* =========================
   LIBRARY MANAGEMENT
========================= */
router.use("/", libraryRoutes);

/* =========================
   PHASE 3: ROLE & PERMISSION
========================= */
router.use("/", roleRoutes);

/* =========================
   PHASE 4: NOTIFICATIONS
========================= */
router.use("/notifications", notificationRoutes);

/* =========================
   PHASE 4: FILE STORAGE
========================= */
router.use("/uploads", uploadRoutes);

/* =========================
   TRASH (SOFT-DELETE)
========================= */
router.use("/trash", trashRoutes);

export default router;
