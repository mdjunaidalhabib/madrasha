import { Router } from "express";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware } from "../../shared/middleware/rbac.middleware";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import {
  addMaterial,
  cancelOnlineClass,
  createOnlineClasses,
  deleteMaterial,
  deleteOnlineClass,
  getAttendance,
  getFormOptions,
  getOnlineClass,
  getReport,
  getStats,
  listOnlineClasses,
  listRecordings,
  notifyAbsent,
  previewOnlineClasses,
  restoreOnlineClass,
  saveAttendance,
  setRecording,
  updateOnlineClass,
} from "./online-class.controller";

/**
 * অনলাইন ক্লাস - mounted at /api/online-classes (see core/router.ts).
 * Contract: .design-scratch/online-class/API.md. MUHTAMIM/SUPER_ADMIN bypass
 * rbacMiddleware; a teacher-linked user holding only read/attendance is
 * scoped to their own classes inside the service. WEBSITE_ONLY tenants are
 * refused by authMiddleware (path not in WEBSITE_ONLY_ALLOWED_PREFIXES).
 */
const router = Router();

router.use(tenantMiddleware, authMiddleware);

const read = rbacMiddleware("online_class.read");
const manage = rbacMiddleware("online_class.manage");
const attendance = rbacMiddleware("online_class.attendance");

// Static paths first so they never match "/:id".
router.get("/form-options", read, getFormOptions);
router.get("/stats", read, getStats);
router.get("/recordings", read, listRecordings);
router.get("/report", read, getReport);
router.post("/preview", manage, previewOnlineClasses);

router.get("/", read, listOnlineClasses);
router.post("/", manage, createOnlineClasses);

router.get("/:id(\\d+)", read, getOnlineClass);
router.patch("/:id(\\d+)", manage, updateOnlineClass);
router.delete("/:id(\\d+)", manage, deleteOnlineClass);
router.post("/:id(\\d+)/cancel", manage, cancelOnlineClass);
router.post("/:id(\\d+)/restore", manage, restoreOnlineClass);

router.get("/:id(\\d+)/attendance", read, getAttendance);
router.put("/:id(\\d+)/attendance", attendance, saveAttendance);
router.post("/:id(\\d+)/notify-absent", attendance, notifyAbsent);

router.patch("/:id(\\d+)/recording", manage, setRecording);
router.post("/:id(\\d+)/materials", manage, addMaterial);
router.delete("/:id(\\d+)/materials/:materialId(\\d+)", manage, deleteMaterial);

export default router;
