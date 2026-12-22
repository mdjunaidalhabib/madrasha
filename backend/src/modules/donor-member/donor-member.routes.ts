import { Router } from "express";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware, requireAnyPermission } from "../../shared/middleware/rbac.middleware";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import {
  addWaiver,
  changePledge,
  collectPayment,
  createMember,
  createType,
  deleteMember,
  deletePayment,
  deleteType,
  deleteWaiver,
  getAreas,
  getCollectionReport,
  getDuesReport,
  getMember,
  getNextNo,
  getReceipt,
  getStatement,
  getSummary,
  listMembers,
  listTypes,
  reorderTypes,
  updateMember,
  updateType,
} from "./donor-member.controller";
import {
  addVoid,
  assignAreaCollector,
  assignCollectorMembers,
  createArea,
  createBook,
  createCollector,
  createHandover,
  deleteArea,
  deleteBook,
  deleteCollector,
  deleteHandover,
  getBookLeaves,
  getCollector,
  getCollectorsReport,
  getHandover,
  getMyCollector,
  getPending,
  getReceiptAudit,
  getReminderLogs,
  getReminderSettings,
  listBooks,
  listCollectors,
  listHandovers,
  listLinkableUsers,
  previewReminders,
  removeVoid,
  reorderAreas,
  sendReminders,
  updateArea,
  updateBook,
  updateCollector,
  updateReminderSettings,
} from "./donor-member-ops.controller";
import { DONOR_PERMISSIONS as P } from "./donor-member.scope";

/**
 * দাতা সদস্য - mounted at /api/donor-members (see core/router.ts).
 * Members are addressed by their per-madrasa memberNo, never the global id.
 * MUHTAMIM/SUPER_ADMIN bypass rbacMiddleware. WEBSITE_ONLY tenants are
 * refused by authMiddleware (path not in WEBSITE_ONLY_ALLOWED_PREFIXES).
 */
const router = Router();

router.use(tenantMiddleware, authMiddleware);

const read = rbacMiddleware(P.READ);
const manage = rbacMiddleware(P.MANAGE);
// donor_member.own (আদায়কারী) reaches the member/collect endpoints too; the
// service then restricts it to the collector's own members (donor-member.scope.ts).
const memberRead = requireAnyPermission(P.READ, P.COLLECT, P.OWN);
const collect = requireAnyPermission(P.COLLECT, P.OWN);
const settingsRead = requireAnyPermission(P.READ, P.MANAGE);
const pickerRead = requireAnyPermission(P.READ, P.MANAGE, P.COLLECT);
const anyDonor = requireAnyPermission(P.READ, P.MANAGE, P.COLLECT, P.OWN);

// Static paths first so they never match "/:memberNo".
router.get("/types", read, listTypes);
router.post("/types", manage, createType);
router.put("/types/order", manage, reorderTypes);
router.put("/types/:id(\\d+)", manage, updateType);
router.delete("/types/:id(\\d+)", manage, deleteType);

// এলাকা
router.get("/areas", pickerRead, getAreas);
router.post("/areas", manage, createArea);
router.put("/areas/order", manage, reorderAreas);
router.put("/areas/:id(\\d+)", manage, updateArea);
router.delete("/areas/:id(\\d+)", manage, deleteArea);
router.put("/areas/:id(\\d+)/assign-collector", manage, assignAreaCollector);

// আদায়কারী + জমা মেলানো
router.get("/collectors", pickerRead, listCollectors);
router.get("/collectors/users", manage, listLinkableUsers);
router.post("/collectors", manage, createCollector);
router.get("/collectors/:id(\\d+)", settingsRead, getCollector);
router.put("/collectors/:id(\\d+)", manage, updateCollector);
router.delete("/collectors/:id(\\d+)", manage, deleteCollector);
router.put("/collectors/:id(\\d+)/members", manage, assignCollectorMembers);
router.get("/collectors/:id(\\d+)/pending", settingsRead, getPending);
router.get("/collectors/:id(\\d+)/handovers", settingsRead, listHandovers);
router.post("/collectors/:id(\\d+)/handovers", manage, createHandover);
router.get("/handovers/:id(\\d+)", settingsRead, getHandover);
router.delete("/handovers/:id(\\d+)", manage, deleteHandover);
router.get("/me/collector", anyDonor, getMyCollector);

// রসিদ বই
router.get("/receipt-books", anyDonor, listBooks);
router.post("/receipt-books", manage, createBook);
router.put("/receipt-books/:id(\\d+)", manage, updateBook);
router.delete("/receipt-books/:id(\\d+)", manage, deleteBook);
router.get("/receipt-books/:id(\\d+)/leaves", settingsRead, getBookLeaves);
router.post("/receipt-books/:id(\\d+)/voids", manage, addVoid);
router.delete("/receipt-voids/:id(\\d+)", manage, removeVoid);

// রিমাইন্ডার SMS
router.get("/reminders/settings", settingsRead, getReminderSettings);
router.put("/reminders/settings", manage, updateReminderSettings);
router.post("/reminders/preview", manage, previewReminders);
router.post("/reminders/send", manage, sendReminders);
router.get("/reminders/logs", settingsRead, getReminderLogs);

router.get("/next-no", read, getNextNo);
router.get("/summary", read, getSummary);
router.get("/reports/dues", read, getDuesReport);
router.get("/reports/collection", read, getCollectionReport);
router.get("/reports/collectors", read, getCollectorsReport);
router.get("/reports/receipt-audit", read, getReceiptAudit);

router.get("/payments/:id(\\d+)/receipt", memberRead, getReceipt);
router.delete("/payments/:id(\\d+)", manage, deletePayment);
router.delete("/waivers/:id(\\d+)", manage, deleteWaiver);

router.get("/", memberRead, listMembers);
router.post("/", manage, createMember);

router.get("/:memberNo(\\d+)", memberRead, getMember);
router.put("/:memberNo(\\d+)", manage, updateMember);
router.delete("/:memberNo(\\d+)", manage, deleteMember);
router.put("/:memberNo(\\d+)/pledge", manage, changePledge);
router.get("/:memberNo(\\d+)/statement", memberRead, getStatement);
router.post("/:memberNo(\\d+)/waivers", manage, addWaiver);
router.post("/:memberNo(\\d+)/payments", collect, collectPayment);

export default router;
