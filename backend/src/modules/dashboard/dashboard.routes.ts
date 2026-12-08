import { Router } from "express";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { subscriptionCheck } from "../../shared/middleware/subscription.middleware";
import { getDashboard, getDashboardTrends } from "./dashboard.controller";
import { getPublicVendorPromo } from "../super-admin/vendor-promo.controller";
import { listTenantTutorialVideos } from "../super-admin/tutorial-video.controller";

const router = Router();
router.get("/", tenantMiddleware, authMiddleware, subscriptionCheck, getDashboard);
router.get("/trends", tenantMiddleware, authMiddleware, subscriptionCheck, getDashboardTrends);
// Super-Admin-authored "Hikmah IT" promo card content - same auth chain as
// the dashboard itself, read-only for tenant users.
router.get("/vendor-promo", tenantMiddleware, authMiddleware, subscriptionCheck, getPublicVendorPromo);
// Super-Admin-authored YouTube tutorial videos (admin panel "টিউটোরিয়াল ভিডিও"
// page + per-page "ভিডিও গাইড" button). Under /dashboard so WEBSITE_ONLY
// tenants reach it too (the service filters their videos by module).
router.get("/tutorial-videos", tenantMiddleware, authMiddleware, subscriptionCheck, listTenantTutorialVideos);
export default router;
