import { Router } from "express";
import { tenantMiddleware } from "../../../shared/middleware/tenant.middleware";
import { authMiddleware } from "../../../shared/middleware/auth.middleware";
import { rbacMiddleware } from "../../../shared/middleware/rbac.middleware";
import {
  approveQpSubmission,
  downloadQpSubmissionFile,
  getQpSubmission,
  listQpSubmissions,
  remindQpSubmissions,
  returnQpSubmission,
} from "./qp-submission.controller";

/**
 * প্রশ্নপত্র জমা - exam office review (mounted at /api/question-paper-submissions).
 * Admin token only (authMiddleware rejects teacher/guardian tokens); exam
 * permission keys (Talimat implies them). Files stream through here only.
 */
const router = Router();

router.use(tenantMiddleware, authMiddleware);

router.get("/", rbacMiddleware("exam.read"), listQpSubmissions);
router.post("/remind", rbacMiddleware("exam.manage"), remindQpSubmissions);
router.get("/:id", rbacMiddleware("exam.read"), getQpSubmission);
router.get("/:id/files/:fileId/download", rbacMiddleware("exam.read"), downloadQpSubmissionFile);
router.post("/:id/approve", rbacMiddleware("exam.manage"), approveQpSubmission);
router.post("/:id/return", rbacMiddleware("exam.manage"), returnQpSubmission);

export default router;
