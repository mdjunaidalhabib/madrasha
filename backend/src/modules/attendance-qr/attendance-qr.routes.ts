import { Request, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import { ZodTypeAny, z } from "zod";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware } from "../../shared/middleware/rbac.middleware";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { ApiResponse } from "../../shared/responses";
import { TenantNotFoundInRequestError, ValidationError } from "../../shared/errors";
import { ADMIN_PERMISSIONS } from "../attendance-device/attendance-device.constants";
import { isRecordedQrScan } from "../../shared/utils/activityQrScan";
import { attendanceQrService, scanSchema, tokensSchema } from "./attendance-qr.service";

/**
 * Mounted at /api/attendance-qr. Needs `attendance_device.manage` (give gate
 * operators a role with just that permission).
 */
const madrasaIdOf = (req: Request): number => {
  const id = req.tenant?.madrasa_id;
  if (!id) throw new TenantNotFoundInRequestError();
  return Number(id);
};
const parse = <S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> => {
  const r = schema.safeParse(data);
  if (!r.success) throw new ValidationError("Validation failed", r.error.flatten() as never);
  return r.data;
};

const scanLimiter = rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: true, legacyHeaders: false });

const router = Router();
router.use(tenantMiddleware);
const canManage = [authMiddleware, rbacMiddleware(ADMIN_PERMISSIONS.manage)];

router.post(
  "/scan",
  ...canManage,
  scanLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const data = await attendanceQrService.scan(madrasaIdOf(req), parse(scanSchema, req.body));
    // The same card held up again (or an invalid one) changes nothing.
    if (!isRecordedQrScan(data.result)) res.locals.skipActivityLog = true;
    return ApiResponse.success(res, { data });
  }),
);

router.post(
  "/tokens",
  ...canManage,
  asyncHandler(async (req: Request, res: Response) => {
    const { people } = parse(tokensSchema, req.body);
    return ApiResponse.success(res, { data: attendanceQrService.tokens(madrasaIdOf(req), people) });
  }),
);

export default router;
