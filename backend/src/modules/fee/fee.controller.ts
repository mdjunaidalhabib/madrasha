import { Request, Response } from "express";
import { asyncHandler } from "../../shared/utils/async-handler.util";
import { ApiResponse } from "../../shared/responses";
import { BadRequestError, TenantNotFoundInRequestError } from "../../shared/errors";
import { feeService } from "./fee.service";
import { examFeeService } from "./exam-fee.service";
import { t } from "../../shared/i18n";

const getMadrasaId = (req: Request): number => {
  const madrasaId = req.tenant?.madrasa_id;
  if (!madrasaId) throw new TenantNotFoundInRequestError();
  return Number(madrasaId);
};

/* ================= FEE STRUCTURE ================= */

export const getFeeStructures = asyncHandler(async (req: Request, res: Response) => {
  const classId = req.query.class_id ? Number(req.query.class_id) : undefined;
  const sessionId = req.query.session_id ? Number(req.query.session_id) : undefined;
  const academicYear = req.query.academic_year ? String(req.query.academic_year) : undefined;
  const data = await feeService.listStructures(getMadrasaId(req), classId, sessionId, academicYear);
  res.json({ success: true, data });
});

// Backs the "যুক্ত পরীক্ষা" picker on the ফি কাঠামো form - gated on fee.read
// (not exam.read) so setting up an exam-linked fee never needs exam module
// access (see FeeRepository.findExamsForTenant).
export const getFeeStructureExams = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.listExamsForFeeLinking(getMadrasaId(req));
  res.json({ success: true, data });
});

export const createFeeStructure = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.createStructure(getMadrasaId(req), req.body);
  return ApiResponse.success(res, { message: t({ bn: "ফি কাঠামো তৈরি হয়েছে", en: "Fee structure created successfully" }), data });
});

export const updateFeeStructure = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.updateStructure(Number(req.params.id), getMadrasaId(req), req.body);
  return ApiResponse.success(res, { message: t({ bn: "ফি কাঠামো আপডেট হয়েছে", en: "Fee structure updated successfully" }), data });
});

export const copyClassFees = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.copyClassStructures(getMadrasaId(req), req.body);
  return ApiResponse.success(res, { message: t({ bn: "ফি কপি করা হয়েছে", en: "Fees copied" }), data });
});

/** "অপরিশোধিত ইনভয়েসও আপডেট করুন" অপশন দেখানো দরকার কিনা (read-only)। */
export const getSyncableInvoiceCount = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.countSyncableInvoices(getMadrasaId(req), req.query);
  return res.json({ success: true, data });
});

export const deleteFeeStructure = asyncHandler(async (req: Request, res: Response) => {
  await feeService.deleteStructure(Number(req.params.id), getMadrasaId(req));
  return ApiResponse.message(res, t({ bn: "ফি কাঠামো মুছে ফেলা হয়েছে", en: "Fee structure deleted successfully" }));
});

/* ================= ফি ধরণ ব্যবস্থাপনা (settings CRUD) ================= */

export const getFeeCategories = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.getCategories(getMadrasaId(req));
  res.json({ success: true, data });
});

export const createFeeCategory = asyncHandler(async (req: Request, res: Response) => {
  await feeService.createCategory(getMadrasaId(req), req.body);
  return ApiResponse.message(res, t({ bn: "ফি ধরণ যোগ করা হয়েছে", en: "Fee type added" }));
});

export const updateFeeCategory = asyncHandler(async (req: Request, res: Response) => {
  await feeService.updateCategory(Number(req.params.id), getMadrasaId(req), req.body);
  return ApiResponse.message(res, t({ bn: "ফি ধরণ আপডেট করা হয়েছে", en: "Fee type updated" }));
});

export const deleteFeeCategory = asyncHandler(async (req: Request, res: Response) => {
  await feeService.deleteCategory(Number(req.params.id), getMadrasaId(req));
  return ApiResponse.message(res, t({ bn: "ফি ধরণ মুছে ফেলা হয়েছে", en: "Fee type deleted" }));
});

/* ================= INVOICES ================= */

export const getInvoices = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.listInvoices(getMadrasaId(req), req.query as any);
  res.json({ success: true, data });
});

export const getOverdueFees = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.listOverdueFees(getMadrasaId(req), req.query as any);
  res.json({ success: true, data });
});

export const getPendingInvoices = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.listPendingInvoices(getMadrasaId(req), req.query as any);
  res.json({ success: true, data });
});

export const getInvoiceSummary = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.getDashboardSummary(getMadrasaId(req));
  res.json({ success: true, data });
});

export const clearPendingInvoices = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.clearPendingInvoices(getMadrasaId(req));
  return ApiResponse.success(res, { message: t({ bn: "তালিকা ক্লিয়ার করা হয়েছে", en: "List cleared" }), data });
});

export const backfillInvoices = asyncHandler(async (req: Request, res: Response) => {
  const classId = req.body.class_id ? Number(req.body.class_id) : undefined;
  const sessionId = req.body.session_id ? Number(req.body.session_id) : undefined;
  const data = await feeService.backfillInvoicesForAllStudents(getMadrasaId(req), classId, sessionId);
  return ApiResponse.success(res, { message: t({ bn: "ইনভয়েস ব্যাকফিল সম্পন্ন হয়েছে", en: "Invoices backfilled successfully" }), data });
});

export const payInvoice = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.recordPayment(
    Number(req.params.id),
    getMadrasaId(req),
    req.user?.id,
    req.body,
  );
  return ApiResponse.success(res, { message: t({ bn: "পেমেন্ট সংরক্ষণ করা হয়েছে", en: "Payment recorded successfully" }), data });
});

/* ---------- পরীক্ষার ফি একসাথে গ্রহণ ---------- */

export const getExamFeeCollectSheet = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.getExamFeeCollectSheet(
    getMadrasaId(req),
    Number(req.query.exam_id) || 0,
    Number(req.query.class_id) || 0,
  );
  return ApiResponse.success(res, { data });
});

export const bulkPayExamFee = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.bulkPayExamFee(getMadrasaId(req), req.user?.id, req.body);
  return ApiResponse.success(res, { message: t({ bn: "পরীক্ষার ফি গ্রহণ সম্পন্ন হয়েছে", en: "Exam fee collection completed" }), data });
});

export const waiveInvoice = asyncHandler(async (req: Request, res: Response) => {
  const data = await feeService.waiveInvoice(
    Number(req.params.id),
    getMadrasaId(req),
    req.user?.id,
    req.body,
  );
  return ApiResponse.success(res, { message: t({ bn: "ইনভয়েস মওকুফ করা হয়েছে", en: "Invoice waived successfully" }), data });
});

/* ================= MANUAL PAYMENT METHOD SETUP ================= */

export const getPaymentMethodSettings = asyncHandler(async (req: Request, res: Response) => {
  const activeOnly = req.query.active_only === "true";
  const data = await feeService.listPaymentMethodSettings(getMadrasaId(req), activeOnly);
  res.json({ success: true, data });
});

export const createPaymentMethodSetting = asyncHandler(async (req: Request, res: Response) => {
  await feeService.createPaymentMethodSetting(getMadrasaId(req), req.body);
  return ApiResponse.message(res, t({ bn: "পেমেন্ট পদ্ধতি যোগ করা হয়েছে", en: "Payment method added successfully" }));
});

export const updatePaymentMethodSetting = asyncHandler(async (req: Request, res: Response) => {
  await feeService.updatePaymentMethodSetting(Number(req.params.id), getMadrasaId(req), req.body);
  return ApiResponse.message(res, t({ bn: "পেমেন্ট পদ্ধতি আপডেট হয়েছে", en: "Payment method updated successfully" }));
});

export const deletePaymentMethodSetting = asyncHandler(async (req: Request, res: Response) => {
  await feeService.deletePaymentMethodSetting(Number(req.params.id), getMadrasaId(req));
  return ApiResponse.message(res, t({ bn: "পেমেন্ট পদ্ধতি মুছে ফেলা হয়েছে", en: "Payment method deleted successfully" }));
});

/* ================= পরীক্ষার ফি (exam × class table) ================= */

export const getExamFees = asyncHandler(async (req: Request, res: Response) => {
  const data = await examFeeService.getOverview(getMadrasaId(req));
  res.json({ success: true, data });
});

export const setExamFees = asyncHandler(async (req: Request, res: Response) => {
  const data = await examFeeService.setAmounts(getMadrasaId(req), Number(req.params.examId), req.body?.amounts);
  return ApiResponse.success(res, { data, message: t({ bn: "পরীক্ষার ফি আপডেট হয়েছে", en: "Exam fee updated successfully" }) });
});

/** ইহতেমাম's per-exam পরীক্ষার ফি on/off switch (see ExamFeeService.setFeeActive). */
export const setExamFeeStatus = asyncHandler(async (req: Request, res: Response) => {
  if (typeof req.body?.is_active !== "boolean") throw new BadRequestError(t({ bn: "is_active অবশ্যই true অথবা false হতে হবে", en: "is_active must be true or false" }));
  const data = await examFeeService.setFeeActive(getMadrasaId(req), Number(req.params.examId), req.body.is_active);
  return ApiResponse.success(res, {
    data,
    message: data.fee_active ? "Exam fee switched on" : "Exam fee switched off",
  });
});
