import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  guardianLogin,
  guardianChangePassword,
  getMyChildren,
  getChildAttendance,
  getChildResults,
  getChildResultDetail,
  getChildExamRoutine,
  getChildFees,
  getChildLibrary,
  getChildPromotion,
  getChildProfile360,
  getChildPersonalProfile,
  getNotices,
  getLeaves,
  createLeave,
  cancelLeave,
  getChildOnlineClasses,
  joinChildOnlineClass,
  getChildOnlineRecordings,
  getMessages,
  markMessageRead,
} from "./guardian.controller";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { guardianAuthMiddleware } from "../../shared/middleware/guardianAuth.middleware";
import { validate } from "../../shared/middleware/validate.middleware";
import { guardianLoginSchema, guardianChangePasswordSchema } from "./guardian.validation";
import { t } from "../../shared/i18n";

const router = Router();

/* LOGIN - rate-limited per IP, same reasoning as auth.routes.ts's
   loginLimiter (the guardian's own account-level lockout, see
   GuardianService.login, catches repeated guesses against one account). */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    const resetTime = (req as any).rateLimit?.resetTime;
    const retryAfterSeconds = Math.max(1, Math.ceil(((resetTime?.getTime() || Date.now() + 15 * 60_000) - Date.now()) / 1000));
    res.status(429).json({
      message: t({ bn: "অনেকবার লগইনের চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।", en: "Too many login attempts. Please try again later." }),
      code: "GUARDIAN_LOGIN_RATE_LIMITED", retryAfterSeconds,
    });
  },
});

router.post("/login", loginLimiter, tenantMiddleware, validate(guardianLoginSchema), guardianLogin);

router.post(
  "/change-password",
  tenantMiddleware,
  guardianAuthMiddleware,
  validate(guardianChangePasswordSchema),
  guardianChangePassword,
);

router.get("/me/children", tenantMiddleware, guardianAuthMiddleware, getMyChildren);
router.get("/students/:studentId/attendance", tenantMiddleware, guardianAuthMiddleware, getChildAttendance);
router.get("/students/:studentId/results", tenantMiddleware, guardianAuthMiddleware, getChildResults);
router.get(
  "/students/:studentId/results/:resultMasterId",
  tenantMiddleware,
  guardianAuthMiddleware,
  getChildResultDetail,
);
router.get(
  "/students/:studentId/exam-routine",
  tenantMiddleware,
  guardianAuthMiddleware,
  getChildExamRoutine,
);
router.get("/students/:studentId/fees", tenantMiddleware, guardianAuthMiddleware, getChildFees);
router.get("/students/:studentId/library", tenantMiddleware, guardianAuthMiddleware, getChildLibrary);
router.get("/students/:studentId/promotion", tenantMiddleware, guardianAuthMiddleware, getChildPromotion);
router.get("/students/:studentId/profile-360", tenantMiddleware, guardianAuthMiddleware, getChildProfile360);
router.get("/students/:studentId/profile", tenantMiddleware, guardianAuthMiddleware, getChildPersonalProfile);
router.get("/notices", tenantMiddleware, guardianAuthMiddleware, getNotices);

// Leave requests for own children (attendance/ATTENDANCE_V3_API.md section 2).
router.get("/leaves", tenantMiddleware, guardianAuthMiddleware, getLeaves);
router.post("/leaves", tenantMiddleware, guardianAuthMiddleware, createLeave);
router.post("/leaves/:id/cancel", tenantMiddleware, guardianAuthMiddleware, cancelLeave);

// অনলাইন ক্লাস (own child's class only; the meeting link is revealed by /join
// alone, inside the join window). "/recordings" is registered before ":id".
router.get("/students/:studentId/online-classes", tenantMiddleware, guardianAuthMiddleware, getChildOnlineClasses);
router.get(
  "/students/:studentId/online-classes/recordings",
  tenantMiddleware,
  guardianAuthMiddleware,
  getChildOnlineRecordings,
);
router.post(
  "/students/:studentId/online-classes/:id/join",
  tenantMiddleware,
  guardianAuthMiddleware,
  joinChildOnlineClass,
);

// অভিভাবককে বার্তা - teacher messages to my own children (GuardianStudent ownership in the service).
router.get("/messages", tenantMiddleware, guardianAuthMiddleware, getMessages);
router.post("/messages/:id(\\d+)/read", tenantMiddleware, guardianAuthMiddleware, markMessageRead);

export default router;
