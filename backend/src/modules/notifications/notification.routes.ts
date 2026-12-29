import { Router } from "express";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware } from "../../shared/middleware/rbac.middleware";
import {
  sendNotification,
  resendNotification,
  resendFailedNotifications,
  getFailedSmsSummary,
  getFailedSmsCount,
  deleteFailedSms,
  getNotifications,
  getNotificationDashboardSummary,
  getAudienceStudents,
  getAudienceTeachers,
  getAudienceResults,
  getNotificationSettings,
  updateNotificationSetting,
  updateNotificationMasterSetting,
} from "./notification.controller";
import {
  createSmsContact,
  createSmsTemplate,
  deleteSmsContact,
  deleteSmsTemplate,
  enqueueSms,
  getSmsContacts,
  getSmsQueue,
  getSmsTemplates,
  retrySms,
  updateSmsContact,
  updateSmsTemplate,
} from "./sms-compose.controller";

const router = Router();

router.use(tenantMiddleware, authMiddleware);

// NOTE: MUHTAMIM/SUPER_ADMIN always bypass rbacMiddleware (see
// shared/permissions/rbac-policy.ts).
router.post("/send", rbacMiddleware("notifications.send"), sendNotification);
// Sends one failed message from the history again (auto SMS included).
router.post("/:id/resend", rbacMiddleware("notifications.send"), resendNotification);
router.get("/failed-summary", rbacMiddleware("notifications.send"), getFailedSmsSummary);
router.post("/resend-failed", rbacMiddleware("notifications.send"), resendFailedNotifications);
router.get("/failed-sms", rbacMiddleware("notifications.send"), getFailedSmsCount);
router.delete("/failed-sms", rbacMiddleware("notifications.send"), deleteFailedSms);
router.get("/", rbacMiddleware("notifications.read"), getNotifications);
router.get("/dashboard-summary", rbacMiddleware("notifications.read"), getNotificationDashboardSummary);

// একক পাঠান: queued SMS, saved texts and saved numbers.
const canSend = rbacMiddleware("notifications.send");
router.get("/queue", canSend, getSmsQueue);
router.post("/queue", canSend, enqueueSms);
router.post("/queue/:id/retry", canSend, retrySms);
router.get("/templates", canSend, getSmsTemplates);
router.post("/templates", canSend, createSmsTemplate);
router.put("/templates/:id", canSend, updateSmsTemplate);
router.delete("/templates/:id", canSend, deleteSmsTemplate);
router.get("/contacts", canSend, getSmsContacts);
router.post("/contacts", canSend, createSmsContact);
router.put("/contacts/:id", canSend, updateSmsContact);
router.delete("/contacts/:id", canSend, deleteSmsContact);

router.get("/audience/students", rbacMiddleware("notifications.send"), getAudienceStudents);
router.get("/audience/teachers", rbacMiddleware("notifications.send"), getAudienceTeachers);
router.get("/audience/results", rbacMiddleware("notifications.send"), getAudienceResults);

router.get("/settings", rbacMiddleware("notifications.settings"), getNotificationSettings);
// Registered before "/settings/:eventKey" - Express matches route patterns in
// registration order, so this literal path must come first or the param
// route below would swallow "/settings/master" as eventKey="master".
router.put("/settings/master", rbacMiddleware("notifications.settings"), updateNotificationMasterSetting);
router.put("/settings/:eventKey", rbacMiddleware("notifications.settings"), updateNotificationSetting);

export default router;
