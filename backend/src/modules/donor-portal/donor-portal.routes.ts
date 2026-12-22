import { Router } from "express";
import rateLimit from "express-rate-limit";
import { t } from "../../shared/i18n";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { donorPortalAuth, requireDonorPortalEnabled } from "./donor-portal.auth";
import { DONOR_PORTAL_CODES } from "./donor-portal.constants";
import { changePassword, getConfig, listClaims, login, logout, me, receipt, statement, submitClaim } from "./donor-portal.controller";

/**
 * দাতা সদস্য পোর্টাল - mounted at /api/donor-portal (core/router.ts), before
 * the "/"-root routers whose blanket admin authMiddleware would reject the
 * donor token (same reasoning as /guardian). Tenant resolved exactly like
 * /api/guardian. No admin user → the auto activity logger records nothing
 * for these routes (portal login/password/claims are not institution actions).
 */
const router = Router();

/* Same per-IP limiter as guardian.routes.ts; the account-level lockout
   (DonorPortalService.login) catches repeated guesses against one phone. */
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
      code: DONOR_PORTAL_CODES.LOGIN_RATE_LIMITED,
      retryAfterSeconds,
    });
  },
});

const portal = [tenantMiddleware, requireDonorPortalEnabled];
const authed = [...portal, donorPortalAuth];

// Public: always 200 ({enabled:false} when off) so the portal can show its notice.
router.get("/config", tenantMiddleware, getConfig);

router.post("/login", loginLimiter, ...portal, login);
router.post("/change-password", ...authed, changePassword);
router.post("/logout", ...authed, logout);

router.get("/me", ...authed, me);
router.get("/members/:memberNo(\\d+)/statement", ...authed, statement);
router.post("/members/:memberNo(\\d+)/claims", ...authed, submitClaim);
router.get("/payments/:id(\\d+)/receipt", ...authed, receipt);
router.get("/claims", ...authed, listClaims);

export default router;
