import { NextFunction, Request, Response } from "express";
import { t } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { verifyToken } from "../../shared/utils/jwt.util";
import { ApiError } from "../../shared/errors";
import { DONOR_PORTAL_CODES } from "./donor-portal.constants";
import { donorPortalService } from "./donor-portal.service";
import type { DonorPortalSession } from "./donor-portal.session";

/** The authenticated donor session (kept on res.locals - no global Request typing needed). */
export const donorSessionOf = (res: Response): DonorPortalSession => res.locals.donorPortal as DonorPortalSession;

/** Portal routes answer 403 PORTAL_DISABLED unless FULL + module active + portal switched on. */
export const requireDonorPortalEnabled = async (req: Request, res: Response, next: NextFunction) => {
  try {
    await donorPortalService.assertEnabled(Number(req.tenant?.madrasa_id));
    next();
  } catch (err) {
    if (err instanceof ApiError) {
      return res.status(err.statusCode).json({ success: false, message: err.message, ...((err.details as object) ?? {}) });
    }
    logger.error("DONOR PORTAL GATE ERROR", err);
    return res.status(500).json({ success: false, message: t({ bn: "কিছু একটা সমস্যা হয়েছে", en: "Something went wrong" }) });
  }
};

/**
 * Same contract as guardianAuthMiddleware: Bearer JWT of type "donor" for this
 * tenant, bound to the current password (credentialVersion), and 403
 * DONOR_PASSWORD_CHANGE_REQUIRED on every route but /change-password (and
 * /logout) while the default password is still in use.
 */
export const donorPortalAuth = async (req: Request, res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ success: false, message: t({ bn: "অনুমতি নেই", en: "Unauthorized" }) });
  const token = header.split(" ")[1];
  let decoded: unknown;
  try {
    decoded = verifyToken(token);
  } catch {
    return res.status(401).json({ success: false, message: t({ bn: "টোকেন সঠিক নয়", en: "Invalid token" }) });
  }
  try {
    const madrasaId = Number(req.tenant?.madrasa_id);
    const account = await donorPortalService.authenticate(decoded, madrasaId);
    if (!account) {
      return res.status(401).json({ success: false, message: t({ bn: "সেশন শেষ হয়েছে। আবার লগইন করুন।", en: "Session expired. Please log in again." }) });
    }
    if (account.mustChangePassword && req.path !== "/change-password" && req.path !== "/logout") {
      return res.status(403).json({
        success: false,
        code: DONOR_PORTAL_CODES.PASSWORD_CHANGE_REQUIRED,
        message: t({ bn: "আগে নতুন পাসওয়ার্ড সেট করুন।", en: "Set a new password first." }),
      });
    }
    const session: DonorPortalSession = { accountId: account.id, madrasaId, phone: account.phone };
    res.locals.donorPortal = session;
    next();
  } catch (err) {
    logger.error("DONOR PORTAL AUTH ERROR", err);
    return res.status(500).json({ success: false, message: t({ bn: "কিছু একটা সমস্যা হয়েছে", en: "Something went wrong" }) });
  }
};
