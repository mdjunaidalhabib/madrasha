import { Router } from "express";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware } from "../../shared/middleware/rbac.middleware";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import {
  approveClaim,
  getMemberPortal,
  getPendingCount,
  getPortalSettings,
  listClaims,
  rejectClaim,
  rejectOwnScoped,
  resetMemberPortalPassword,
  updatePortalSettings,
} from "./donor-member-claims.controller";
import { DONOR_PERMISSIONS as P } from "./donor-member.scope";

/**
 * দাতা সদস্য Phase 3 admin routes (অনলাইন আবেদন + সদস্য পোর্টাল), mounted at
 * /api/donor-members in core/router.ts BEFORE donor-member.routes.ts. The
 * middleware is per route (not router.use) so every other /donor-members
 * request passes straight through to the main router without running
 * tenant/auth twice. WEBSITE_ONLY tenants are refused by authMiddleware.
 */
const router = Router();

const base = [tenantMiddleware, authMiddleware];
const collect = [...base, rbacMiddleware(P.COLLECT), rejectOwnScoped];
const manage = [...base, rbacMiddleware(P.MANAGE)];

router.get("/claims", ...collect, listClaims);
router.get("/claims/pending-count", ...collect, getPendingCount);
router.post("/claims/:id(\\d+)/approve", ...collect, approveClaim);
router.post("/claims/:id(\\d+)/reject", ...collect, rejectClaim);

router.get("/portal/settings", ...manage, getPortalSettings);
router.put("/portal/settings", ...manage, updatePortalSettings);
router.get("/:memberNo(\\d+)/portal", ...manage, getMemberPortal);
router.post("/:memberNo(\\d+)/portal/reset-password", ...manage, resetMemberPortalPassword);

export default router;
