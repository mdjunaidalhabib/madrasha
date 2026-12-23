import { Router } from "express";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware } from "../../shared/middleware/rbac.middleware";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import {
  deleteTeacherMessage,
  getTeacherMessage,
  getTeacherPortalSettings,
  listTeacherMessages,
  updateTeacherPortalSettings,
} from "./teacher-message.controller";

/**
 * Admin side of the শিক্ষক পোর্টাল switches + অভিভাবককে বার্তা moderation.
 * Mounted (core/router.ts) at /teacher-portal-settings and /teacher-messages,
 * before the "/"-root routers. MUHTAMIM/SUPER_ADMIN bypass rbacMiddleware.
 */
export const teacherPortalSettingsRouter = Router();
teacherPortalSettingsRouter.use(tenantMiddleware, authMiddleware);
teacherPortalSettingsRouter.get("/", rbacMiddleware("teachers.read"), getTeacherPortalSettings);
teacherPortalSettingsRouter.put("/", rbacMiddleware("teachers.update"), updateTeacherPortalSettings);

export const teacherMessagesRouter = Router();
teacherMessagesRouter.use(tenantMiddleware, authMiddleware);
teacherMessagesRouter.get("/", rbacMiddleware("notifications.read"), listTeacherMessages);
teacherMessagesRouter.get("/:id(\\d+)", rbacMiddleware("notifications.read"), getTeacherMessage);
teacherMessagesRouter.delete("/:id(\\d+)", rbacMiddleware("notifications.send"), deleteTeacherMessage);
