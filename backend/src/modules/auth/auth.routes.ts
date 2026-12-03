import crypto from "crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  login,
  unlockScreen,
  forgotPassword,
  resetPassword,
  getMe,
  updateMe,
  verifyMyPassword,
  changeMyPassword,
  refreshAccessToken,
  logout,
  logoutAllDevices,
  revokeSession,
  listSessions,
} from "./auth.controller";
import { tenantMiddleware, tenantPlanAccessMiddleware } from "../../shared/middleware/tenant.middleware";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { validate } from "../../shared/middleware/validate.middleware";
import { idParamSchema } from "../../shared/validators/common.validation";
import {
  loginSchema,
  unlockSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  updateMeSchema,
  verifyMyPasswordSchema,
  changeMyPasswordSchema,
  refreshTokenSchema,
  logoutSchema,
  logoutAllSchema,
} from "./auth.validation";
import { t } from "../../shared/i18n";

const router = Router();

/* LOGIN - rate-limited per IP in addition to the account-level lockout
   in AuthService.login() (see MAX_FAILED_LOGIN_ATTEMPTS). The IP limit
   catches credential-stuffing across many different accounts; the
   account lockout catches repeated guesses against one account. */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  // Only failed attempts count. A whole madrasa office shares one public IP
  // (and custom admin domains reach us through one proxy), so counting
  // successful logins locked everyone out after ~20 normal sign-ins.
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  // A function so the text follows the request language (Accept-Language).
  message: () => ({ message: t({ bn: "অনেকবার লগইনের চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।", en: "Too many login attempts. Please try again later." }) }),
});

router.post("/login", loginLimiter, tenantPlanAccessMiddleware, validate(loginSchema), login);

/* UNLOCK SCREEN */
router.post("/unlock", tenantMiddleware, authMiddleware, validate(unlockSchema), unlockScreen);

/* FORGOT / RESET PASSWORD - stricter rate limit since these are
   pre-auth, abuse-prone endpoints (email enumeration / token guessing). */
const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: () => ({ message: t({ bn: "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।", en: "Too many attempts. Please try again later." }) }),
});

router.post(
  "/forgot-password",
  passwordResetLimiter,
  tenantMiddleware,
  validate(forgotPasswordSchema),
  forgotPassword,
);
router.post(
  "/reset-password",
  passwordResetLimiter,
  tenantMiddleware,
  validate(resetPasswordSchema),
  resetPassword,
);

/* REFRESH / LOGOUT - same stricter pre-auth rate limit as password reset:
   /refresh and /logout are called with just a refresh token, no password. */
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30,
  // Per session (refresh token), not per IP: every signed-in user refreshes
  // every ~15 minutes, so a shared office IP used to exhaust 30/15min and
  // the failed refresh logged people out. Guessing a 256-bit token is not a
  // brute-force risk, so keying by it loses nothing.
  keyGenerator: (req) => {
    const raw = req.cookies?.refresh_token || req.body?.refreshToken;
    return typeof raw === "string" && raw
      ? `rt:${crypto.createHash("sha256").update(raw).digest("hex")}`
      : req.ip || "unknown";
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: () => ({ message: t({ bn: "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।", en: "Too many attempts. Please try again later." }) }),
});

router.post(
  "/refresh",
  refreshLimiter,
  tenantPlanAccessMiddleware,
  validate(refreshTokenSchema),
  refreshAccessToken,
);
router.post("/logout", refreshLimiter, tenantPlanAccessMiddleware, validate(logoutSchema), logout);

/* LOGOUT FROM ALL DEVICES - body.keep_current=true revokes every OTHER
   session and leaves this one signed in; omitted/false revokes this one too. */
router.post(
  "/logout-all",
  tenantMiddleware,
  authMiddleware,
  validate(logoutAllSchema),
  logoutAllDevices,
);

/* ACTIVE SESSIONS - device list shown on the profile page. */
router.get("/sessions", tenantMiddleware, authMiddleware, listSessions);
router.delete(
  "/sessions/:id",
  tenantMiddleware,
  authMiddleware,
  validate(idParamSchema),
  revokeSession,
);

/* MY PROFILE - any authenticated user manages their own account here,
   deliberately without rbacMiddleware("users.*") since that permission
   only covers admins managing OTHER users (see users module). */
router.get("/me", tenantMiddleware, authMiddleware, getMe);
router.patch("/me", tenantMiddleware, authMiddleware, validate(updateMeSchema), updateMe);
router.post(
  "/change-password",
  tenantMiddleware,
  authMiddleware,
  validate(changeMyPasswordSchema),
  changeMyPassword,
);

/* VERIFY PASSWORD - step-up re-confirmation before a destructive in-app
   action (e.g. resetting a whole class's entered marks), not a password
   change. Same auth/tenant guards as the rest of "my account", no
   separate rate limiter (mirrors /unlock above). */
router.post(
  "/verify-password",
  tenantMiddleware,
  authMiddleware,
  validate(verifyMyPasswordSchema),
  verifyMyPassword,
);

export default router;
