import { Request, Response, NextFunction } from "express";
import { verifyToken } from "../utils/jwt.util";
import { AuthenticatedTeacher } from "../types/common.types";
import { t } from "../i18n";
import { logger } from "../logger/logger";
import {
  getServicePackage,
  isWebsiteOnly,
  serviceNotInPackageMessage,
  SERVICE_NOT_IN_PACKAGE_CODE,
} from "../subscription/service-package";
import { teacherPortalRepository } from "../../modules/teacher-portal/teacher-portal.repository";
import { teacherCredentialVersion } from "../../modules/teacher-portal/teacher-portal.session";
import { TEACHER_PORTAL_CODES } from "../../modules/teacher-portal/teacher-portal.constants";

/** শিক্ষক পোর্টাল is part of the FULL package only (WEBSITE_ONLY → 403, like
 * authMiddleware's allowlist guard for admin routes). Runs after tenantMiddleware. */
export const teacherPortalPackageGuard = async (req: Request, res: Response, next: NextFunction) => {
  const madrasaId = req.tenant?.madrasa_id;
  if (!madrasaId) return next();
  let servicePackage = "FULL";
  try {
    servicePackage = await getServicePackage(madrasaId);
  } catch {
    // Fail open: the route itself needs the DB and will surface the outage.
  }
  if (isWebsiteOnly(servicePackage)) {
    return res.status(403).json({ success: false, code: SERVICE_NOT_IN_PACKAGE_CODE, message: serviceNotInPackageMessage() });
  }
  next();
};

/**
 * Same contract as guardianAuthMiddleware: Bearer JWT of type "teacher" for
 * this tenant, bound to the current password (credentialVersion), live
 * account + active teacher, and 403 TEACHER_PASSWORD_CHANGE_REQUIRED on
 * every route but /change-password while the default password is in use.
 */
export const teacherAuthMiddleware = async (req: Request, res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ success: false, message: t({ bn: "অনুমতি নেই", en: "Unauthorized" }) });

  let decoded: AuthenticatedTeacher;
  try {
    decoded = verifyToken(header.split(" ")[1]) as AuthenticatedTeacher;
  } catch {
    return res.status(401).json({ success: false, message: t({ bn: "টোকেন সঠিক নয়", en: "Invalid token" }) });
  }
  if (decoded?.type !== "teacher" || !decoded.teacherId) {
    return res.status(401).json({ success: false, message: t({ bn: "টোকেন সঠিক নয়", en: "Invalid token" }) });
  }
  if (req.tenant && decoded.madrasaId !== req.tenant.madrasa_id) {
    return res.status(401).json({ success: false, message: t({ bn: "এই প্রতিষ্ঠানের জন্য সেশনটি আর বৈধ নয়", en: "Session no longer valid for this institution" }) });
  }

  try {
    const account = await teacherPortalRepository.findAccountByTeacherId(decoded.madrasaId, decoded.teacherId);
    if (!account || decoded.credentialVersion !== teacherCredentialVersion(account.passwordHash)) {
      return res.status(401).json({ success: false, message: t({ bn: "সেশন শেষ হয়েছে। আবার লগইন করুন।", en: "Session expired. Please log in again." }) });
    }
    if (!account.isActive) {
      return res.status(401).json({
        success: false,
        code: TEACHER_PORTAL_CODES.PORTAL_DISABLED,
        message: t({ bn: "আপনার শিক্ষক পোর্টাল অ্যাকাউন্ট বন্ধ আছে। অ্যাডমিনের সাথে যোগাযোগ করুন।", en: "Your teacher portal account is disabled. Please contact the admin." }),
      });
    }
    if (account.teacher.isActive !== 1 || account.teacher.deletedAt) {
      return res.status(401).json({
        success: false,
        code: TEACHER_PORTAL_CODES.TEACHER_INACTIVE,
        message: t({ bn: "আপনার শিক্ষক প্রোফাইল নিষ্ক্রিয় আছে। অ্যাডমিনের সাথে যোগাযোগ করুন।", en: "Your teacher profile is inactive. Please contact the admin." }),
      });
    }
    if (account.mustChangePassword && req.path !== "/change-password") {
      return res.status(403).json({
        success: false,
        code: TEACHER_PORTAL_CODES.PASSWORD_CHANGE_REQUIRED,
        message: t({ bn: "আগে নতুন পাসওয়ার্ড সেট করুন।", en: "Set a new password first." }),
      });
    }
    req.teacher = { ...decoded, name: account.teacher.nameBn };
    next();
  } catch (err) {
    logger.error("TEACHER PORTAL AUTH ERROR", err);
    return res.status(500).json({ success: false, message: t({ bn: "কিছু একটা সমস্যা হয়েছে", en: "Something went wrong" }) });
  }
};
