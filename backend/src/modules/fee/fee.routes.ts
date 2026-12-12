import { Router } from "express";
import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware } from "../../shared/middleware/rbac.middleware";
import {
  getFeeStructures,
  getFeeStructureExams,
  getExamFees,
  setExamFees,
  setExamFeeStatus,
  createFeeStructure,
  updateFeeStructure,
  copyClassFees,
  getSyncableInvoiceCount,
  deleteFeeStructure,
  getFeeCategories,
  createFeeCategory,
  updateFeeCategory,
  deleteFeeCategory,
  getInvoices,
  getOverdueFees,
  getPendingInvoices,
  getInvoiceSummary,
  clearPendingInvoices,
  backfillInvoices,
  payInvoice,
  getExamFeeCollectSheet,
  bulkPayExamFee,
  waiveInvoice,
  getPaymentMethodSettings,
  createPaymentMethodSetting,
  updatePaymentMethodSetting,
  deletePaymentMethodSetting,
} from "./fee.controller";
import {
  getStudentDues,
  carryStudentDues,
  carrySessionDues,
  payPreviousDues,
  waivePreviousDues,
} from "./carry-forward.controller";

const router = Router();

router.use(tenantMiddleware, authMiddleware);

// NOTE: MUHTAMIM/SUPER_ADMIN always bypass rbacMiddleware (see
// shared/permissions/rbac-policy.ts), so this never locks out the
// primary admin - it only restricts other, non-default roles.

/* ================= FEE STRUCTURE ================= */
router.get("/fee-structures", rbacMiddleware("fee.read"), getFeeStructures);
// Registered as its own literal path (not GET /fee-structures/:id) - backs
// the "যুক্ত পরীক্ষা" picker without requiring exam.read (see fee.controller.ts).
router.get("/fee-structures/exams", rbacMiddleware("fee.read"), getFeeStructureExams);
// পরীক্ষার ফি: one live exam × class table (see ExamFeeService) - literal
// paths, registered before /fee-structures/:id.
router.get("/fee-structures/exam-fees", rbacMiddleware("fee.read"), getExamFees);
router.put("/fee-structures/exam-fees/:examId", rbacMiddleware("fee.manage"), setExamFees);
// ইহতেমাম-এর প্রতি-পরীক্ষা ফি চালু/বন্ধ - চালু শুধু পরীক্ষা চালু থাকলে, চালু হলে অভিভাবকদের SMS.
router.patch("/fee-structures/exam-fees/:examId/status", rbacMiddleware("fee.manage"), setExamFeeStatus);
router.get("/fee-structures/syncable-count", rbacMiddleware("fee.manage"), getSyncableInvoiceCount);
router.post("/fee-structures", rbacMiddleware("fee.manage"), createFeeStructure);
// এক শ্রেণির নিজস্ব ফি অন্য শ্রেণিতে কপি (ফি ম্যাট্রিক্স).
router.post("/fee-structures/copy", rbacMiddleware("fee.manage"), copyClassFees);
router.put("/fee-structures/:id", rbacMiddleware("fee.manage"), updateFeeStructure);
router.delete("/fee-structures/:id", rbacMiddleware("fee.manage"), deleteFeeStructure);

/* ================= ফি ধরণ ব্যবস্থাপনা (settings CRUD) ================= */
router.get("/fee-categories", rbacMiddleware("fee.read"), getFeeCategories);
router.post("/fee-categories", rbacMiddleware("fee.manage"), createFeeCategory);
router.patch("/fee-categories/:id", rbacMiddleware("fee.manage"), updateFeeCategory);
router.delete("/fee-categories/:id", rbacMiddleware("fee.manage"), deleteFeeCategory);

/* ================= INVOICES ================= */
// Runs auto-billing for every currently-enrolled student in a class/session -
// for backfilling students admitted before auto-billing-at-admission
// existed, and called automatically right after a fee structure is created.
router.post("/invoices/backfill", rbacMiddleware("fee.manage"), backfillInvoices);

// আগের সেশনের বকেয়া স্থানান্তর (carry forward) - see CarryForwardService.
router.get("/fee-carry-forward/students/:studentId", rbacMiddleware("fee.read"), getStudentDues);
router.post("/fee-carry-forward/students/:studentId", rbacMiddleware("fee.manage"), carryStudentDues);
router.post("/fee-carry-forward/students/:studentId/pay", rbacMiddleware("fee.collect_payment"), payPreviousDues);
router.post("/fee-carry-forward/students/:studentId/waive", rbacMiddleware("invoice.waive"), waivePreviousDues);
router.post("/fee-carry-forward/sessions/:sessionId", rbacMiddleware("fee.manage"), carrySessionDues);
router.get("/invoices", rbacMiddleware("fee.read"), getInvoices);
// পরীক্ষার ফি একসাথে গ্রহণ (one exam × class) - literal paths, registered
// before every /invoices/:id route so "exam-fee" is never read as an id.
// "options" is the ফি সেটাপ exam × class overview for the picker, gated on
// fee.collect_payment so a collector without fee.read can still use it.
router.get("/invoices/exam-fee/options", rbacMiddleware("fee.collect_payment"), getExamFees);
router.get("/invoices/exam-fee/collect-sheet", rbacMiddleware("fee.collect_payment"), getExamFeeCollectSheet);
router.post("/invoices/exam-fee/bulk-pay", rbacMiddleware("fee.collect_payment"), bulkPayExamFee);
// Backs the dedicated "বকেয়া ফী" management page - every overdue invoice
// across every fee type, grouped per student.
router.get("/invoices/overdue", rbacMiddleware("fee.read"), getOverdueFees);
// Registered as its own literal path (not GET /invoices/:id) - backs the
// dedicated "ভর্তি ফি পেন্ডিং" sidebar page.
router.get("/invoices/pending", rbacMiddleware("fee.read"), getPendingInvoices);
// Aggregate stats for the ফি ব্যবস্থাপনা module dashboard.
router.get("/invoices/summary", rbacMiddleware("fee.read"), getInvoiceSummary);
// "সব ক্লিয়ার করুন" on that page - fee.manage (not fee.read) since it mutates
// every currently-pending row, even though it's non-destructive.
router.post("/invoices/pending/clear", rbacMiddleware("fee.manage"), clearPendingInvoices);
router.post("/invoices/:id/pay", rbacMiddleware("fee.collect_payment"), payInvoice);
// Deliberately named "invoice.waive", NOT "fee.waive" - ACCOUNTANT's default
// grant (see ACCOUNTANT_DEFAULT_PERMISSION_KEYS in
// shared/permissions/baseline-role-permissions.ts) covers every "fee.*" key,
// which would defeat the point. With no fee.* prefix and nothing seeded for
// this key, only MUHTAMIM/SUPER_ADMIN (who bypass rbacMiddleware entirely)
// can waive a fee.
router.post("/invoices/:id/waive", rbacMiddleware("invoice.waive"), waiveInvoice);

/* ================= MANUAL PAYMENT METHOD SETUP ================= */
router.get("/payment-methods", rbacMiddleware("fee.read"), getPaymentMethodSettings);
router.post("/payment-methods", rbacMiddleware("fee.manage"), createPaymentMethodSetting);
router.put("/payment-methods/:id", rbacMiddleware("fee.manage"), updatePaymentMethodSetting);
router.delete("/payment-methods/:id", rbacMiddleware("fee.manage"), deletePaymentMethodSetting);

export default router;
