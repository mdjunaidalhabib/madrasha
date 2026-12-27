import { Request, Response } from "express";
import { ApiError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { logger } from "../../shared/logger/logger";
import { superAdminAuthService } from "./superadmin.auth.service";
import { t } from "../../shared/i18n";
import { logActivity } from "../../shared/utils/activity.util";
import { describeDevice } from "../../shared/utils/device.util";

export const superAdminLogin = async (req: Request, res: Response) => {
  try {
    const result = await superAdminAuthService.login(req.body);
    await logActivity({ madrasa_id: null, user_id: result.admin.id, action: "SUPER_ADMIN_AUDIT", entity: "super/auth/login",
      details: JSON.stringify({ version: 1, method: "LOGIN", actor_name: result.admin.name, ip: req.ip, device: describeDevice(req.headers["user-agent"]), input: {}, source_log_ids: [], summary: "সুপার অ্যাডমিন প্যানেলে লগইন করেছেন" }) }).catch((error) => logger.error("Super admin login audit failed", error));
    res.json(result);
  } catch (err) {
    if (err instanceof ApiError) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    logger.error("Super admin login failed:", err);
    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ message: t({ bn: "সুপার অ্যাডমিন লগইন ব্যর্থ হয়েছে", en: "Super admin login failed" }) });
  }
};
