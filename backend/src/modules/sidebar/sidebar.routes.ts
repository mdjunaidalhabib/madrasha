import { Router } from "express";
import { getSidebar, streamSidebarChanges, getMenuLabels, updateMenuLabels } from "./sidebar.controller";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware } from "../../shared/middleware/rbac.middleware";

const router = Router();

/* GET /api/sidebar */

router.get("/", tenantMiddleware, authMiddleware, getSidebar);
router.get("/events", tenantMiddleware, authMiddleware, streamSidebarChanges);

/* সেটিংস -> মেনুর নাম: per-tenant custom module/menu names */
router.get("/labels", tenantMiddleware, authMiddleware, getMenuLabels);
router.put("/labels", tenantMiddleware, authMiddleware, rbacMiddleware("settings.manage"), updateMenuLabels);

export default router;
