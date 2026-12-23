import { Request, Response, Router } from "express";
import { z } from "zod";
import { BadRequestError, ValidationError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware, requireAnyPermission } from "../../shared/middleware/rbac.middleware";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { localizeZodFlatten } from "../../shared/validators/messages";
import { teacherPortalAdminExtrasService } from "./teacher-portal-admin-extras.service";

/* Admin (staff token) endpoints around the শিক্ষক পোর্টাল: teacher-list
   portal column + নম্বর জমার রিমাইন্ডার. Mounted at /teacher-portal-admin. */

const id = z.coerce.number().int().positive();
const examQuery = z.object({ exam_id: id });
const remindBody = z.object({ exam_id: id, teacher_ids: z.array(id).max(500).optional() });

const parse = <S extends z.ZodTypeAny>(schema: S, data: unknown): z.infer<S> => {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new ValidationError(t({ bn: "তথ্য যাচাই ব্যর্থ হয়েছে", en: "Validation failed" }), localizeZodFlatten(result.error.flatten()));
  }
  return result.data;
};

const ctx = (req: Request) => {
  const madrasaId = req.tenant?.madrasa_id;
  const userId = req.user?.id;
  if (!madrasaId || !userId) throw new BadRequestError(t({ bn: "প্রতিষ্ঠানের তথ্য আবশ্যক", en: "Tenant context is required" }));
  return { madrasaId, userId };
};

const router = Router();
router.use(tenantMiddleware, authMiddleware);

// GET /teacher-portal-admin/accounts → { [teacherId]: { hasAccount, isActive, mustChangePassword, lastLoginAt, locked } }
router.get(
  "/accounts",
  rbacMiddleware("teachers.read"),
  asyncHandler(async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data: await teacherPortalAdminExtrasService.accountStatuses(ctx(req).madrasaId) });
  }),
);

// GET /teacher-portal-admin/marks-pending?exam_id → { exam, teachers: [{ teacherId, name, phone, pending: [...] }] }
router.get(
  "/marks-pending",
  requireAnyPermission("marks.verify", "result.manage", "result.read"),
  asyncHandler(async (req: Request, res: Response) => {
    const q = parse(examQuery, req.query);
    res.json({ success: true, data: await teacherPortalAdminExtrasService.marksPending(ctx(req).madrasaId, q.exam_id) });
  }),
);

// POST /teacher-portal-admin/marks-reminder { exam_id, teacher_ids? } → { teachers, sent, failed, skipped }
router.post(
  "/marks-reminder",
  requireAnyPermission("marks.verify", "result.manage"),
  asyncHandler(async (req: Request, res: Response) => {
    const body = parse(remindBody, req.body);
    const { madrasaId, userId } = ctx(req);
    res.json({ success: true, data: await teacherPortalAdminExtrasService.remindMarks(madrasaId, userId, body.exam_id, body.teacher_ids) });
  }),
);

export default router;
