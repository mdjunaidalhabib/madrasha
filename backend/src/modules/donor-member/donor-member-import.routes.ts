import { Router } from "express";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware } from "../../shared/middleware/rbac.middleware";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { applyImport, getImportCandidates, getImportEntries } from "./donor-member-import.controller";
import { DONOR_PERMISSIONS as P } from "./donor-member.scope";

/**
 * পুরনো দাতা আমদানি - mounted at /api/donor-members/import (core/router.ts),
 * BEFORE the /donor-members router so "/import" never reaches "/:memberNo".
 * Old accounts income entries (donor name, not yet linked) → members + legacy payments.
 */
const router = Router();

router.use(tenantMiddleware, authMiddleware);

const manage = rbacMiddleware(P.MANAGE);

router.get("/candidates", manage, getImportCandidates);
router.get("/candidates/:key/entries", manage, getImportEntries);
router.post("/apply", manage, applyImport);

export default router;
