import { Request, Response } from "express";
import { ApiError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { logger } from "../../shared/logger/logger";
import { studentService } from "./student.service";
import { MissingFieldsError } from "./student.types";
import { feeService } from "../fee/fee.service";
import { logActivity } from "../../shared/utils/activity.util";
import { describeStudentBulkUpdate } from "../../shared/utils/activityDetails";
import { t } from "../../shared/i18n";

/**
 * Translates a thrown error into the exact `{ success: false, message, ... }`
 * shape the original controller produced. Handles the one case
 * (MissingFieldsError) whose response has extra top-level fields beyond
 * `message`, then falls back to `ApiError.statusCode`, then a generic 500.
 */

const respondWithError = (res: Response, error: unknown, logTag: string) => {
  if (error instanceof MissingFieldsError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
      missing_fields: error.missingFields,
      received: error.received,
    });
  }

  if (error instanceof ApiError) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }

  if ((error as any)?.code === "P2002") {
    return res.status(HttpStatus.CONFLICT).json({
      success: false,
      message: t({ bn: "এই শ্রেণি ও শিক্ষাবর্ষে রোল নম্বরটি ইতোমধ্যে ব্যবহৃত হয়েছে", en: "This roll number is already used in this class and academic year" }),
    });
  }

  logger.error(logTag, error);
  return res
    .status(HttpStatus.INTERNAL_SERVER_ERROR)
    .json({ success: false, message: (error as Error)?.message });
};

/* =========================================================
   GET ALL STUDENTS
========================================================= */
export const getStudents = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const { class_id, division_id, academic_year, session_id, gender } = req.query;

    const data = await studentService.listStudents(madrasaId, {
      classId: class_id ? Number(class_id) : undefined,
      divisionId: division_id ? Number(division_id) : undefined,
      academicYear: academic_year ? String(academic_year) : undefined,
      sessionId: session_id ? Number(session_id) : undefined,
      gender: gender ? Number(gender) : undefined,
    });

    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "GET STUDENTS ERROR:");
  }
};

/* =========================================================
   GET SINGLE STUDENT
========================================================= */
export const getStudentById = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const data = await studentService.getStudentDetail(Number(req.params.id), madrasaId);

    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "GET STUDENT BY ID ERROR:");
  }
};

/* =========================================================
   RESOLVE REGISTRATION NO -> ID (short, per-madrasa URLs in admin)
========================================================= */
export const getStudentIdByRegistrationNo = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const data = await studentService.resolveIdByRegistrationNo(Number(req.params.regNo), madrasaId);

    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "RESOLVE STUDENT REGISTRATION NO ERROR:");
  }
};

/* =========================================================
   LOOKUP STUDENT BY NID (returning-student check for admission)
========================================================= */
export const searchStudentsForAdmission = async (req: Request, res: Response) => {
  try {
    const data = await studentService.searchForAdmission(String(req.query.q || ""), req.tenant?.madrasa_id);
    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "SEARCH STUDENTS FOR ADMISSION ERROR:");
  }
};

export const lookupStudentByNid = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const nid = String(req.query.nid || "").trim();

    if (!nid) {
      return res.json({ success: true, found: false, data: null });
    }

    const data = await studentService.lookupByNid(nid, madrasaId);

    return res.json({ success: true, found: Boolean(data), data });
  } catch (error) {
    return respondWithError(res, error, "LOOKUP STUDENT BY NID ERROR:");
  }
};

/* =========================================================
   DASHBOARD SUMMARY (শিক্ষার্থী module dashboard)
========================================================= */
export const getStudentsDashboardSummary = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const data = await studentService.getDashboardSummary(madrasaId);
    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "GET STUDENTS DASHBOARD SUMMARY ERROR:");
  }
};

/* =========================================================
   NEXT ROLL SUGGESTION (for prefilling the admission form)
========================================================= */
export const getNextRoll = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const classId = req.query.class_id ? Number(req.query.class_id) : undefined;
    const academicYear = req.query.academic_year ? String(req.query.academic_year) : undefined;

    const data = await studentService.getNextRoll(madrasaId, classId, academicYear);

    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "GET NEXT ROLL ERROR:");
  }
};

/* =========================================================
   CREATE SINGLE STUDENT
========================================================= */
export const createStudent = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const result = await studentService.admitStudent(req.body || {}, madrasaId, req.user?.id);

    const message =
      result.action === "re_admitted"
        ? "পূর্বের তথ্য পাওয়া গেছে - শিক্ষার্থী নতুন সেশনে পুনঃভর্তি (আপডেট) হয়েছে"
        : "Student admitted successfully";

    return res.json({
      success: true,
      message,
      studentId: result.studentId,
      action: result.action,
      previousAcademicYear: result.previousAcademicYear,
      roll: result.roll,
      registrationNo: result.registrationNo,
      admissionStatus: result.admissionStatus,
      invoices: result.invoices,
    });
  } catch (error) {
    return respondWithError(res, error, "🔥 CREATE STUDENT ERROR:");
  }
};

/* =========================================================
   CREATE BULK STUDENTS FROM EXCEL
========================================================= */
export const createStudentsBulk = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const students = Array.isArray(req.body?.students) ? req.body.students : [];
    const result = await studentService.admitStudentsBulk(students, madrasaId, req.user?.id);

    return res.json({
      success: true,
      message: t({ bn: "একসাথে ভর্তি প্রক্রিয়া সম্পন্ন হয়েছে", en: "Bulk admission processed" }),
      ...result,
    });
  } catch (error) {
    return respondWithError(res, error, "🔥 BULK UPSERT STUDENT ERROR:");
  }
};

/* =========================================================
   BULK UPDATE STUDENTS FROM EXCEL
========================================================= */
export const updateStudentsBulk = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const students = Array.isArray(req.body?.students) ? req.body.students : [];
    const result = await studentService.updateStudentsBulk(students, madrasaId);

    // Self-logged (see SELF_LOGGED_ENTITY_PATHS) so the log lists who changed
    // and how, not just "students updated". Never fails the request.
    describeStudentBulkUpdate(madrasaId ?? 0, result)
      .then((details) =>
        logActivity({
          madrasa_id: madrasaId ?? null,
          user_id: req.user?.id ?? null,
          action: "CREATE",
          entity: "students/bulk-update",
          details,
        }),
      )
      .catch((error) => logger.error("Bulk update activity log failed", error));

    return res.json({
      success: true,
      message: t({ bn: "একসাথে আপডেট প্রক্রিয়া সম্পন্ন হয়েছে", en: "Bulk update processed" }),
      ...result,
    });
  } catch (error) {
    return respondWithError(res, error, "🔥 BULK UPDATE STUDENT ERROR:");
  }
};

/* =========================================================
   UPDATE STUDENT
========================================================= */
export const updateStudent = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const affectedRows = await studentService.updateStudent(
      Number(req.params.id),
      madrasaId,
      req.body,
    );

    return res.json({
      success: true,
      message: t({ bn: "শিক্ষার্থীর তথ্য আপডেট হয়েছে", en: "Student updated successfully" }),
      affectedRows,
    });
  } catch (error) {
    return respondWithError(res, error, "UPDATE STUDENT ERROR:");
  }
};

/* =========================================================
   DELETE STUDENT
========================================================= */
export const deleteStudent = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const affectedRows = await studentService.deleteStudent(Number(req.params.id), madrasaId);

    return res.json({
      success: true,
      message: t({ bn: "শিক্ষার্থী মুছে ফেলা হয়েছে", en: "Student deleted successfully" }),
      affectedRows,
    });
  } catch (error) {
    return respondWithError(res, error, "DELETE STUDENT ERROR:");
  }
};

/* =========================================================
   BULK DELETE STUDENTS (Student List bulk action -> Trash)
========================================================= */
export const bulkDeleteStudents = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const ids: number[] = req.body.ids;
    const affectedRows = await studentService.bulkDeleteStudents(madrasaId, ids);

    return res.json({
      success: true,
      message: t({ bn: "নির্বাচিত শিক্ষার্থীদের ট্র্যাশে পাঠানো হয়েছে", en: "Selected students moved to trash" }),
      affectedRows,
    });
  } catch (error) {
    return respondWithError(res, error, "BULK DELETE STUDENTS ERROR:");
  }
};

/* =========================================================
   EXPEL / UN-EXPEL STUDENT (status only, not Trash)
========================================================= */
export const expelStudent = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const expelled: boolean = req.body.expelled;
    await studentService.setExpelStatus(Number(req.params.id), madrasaId, expelled);

    return res.json({
      success: true,
      message: expelled ? "Student expelled" : "Student expulsion reverted",
    });
  } catch (error) {
    return respondWithError(res, error, "EXPEL STUDENT ERROR:");
  }
};

/* =========================================================
   INACTIVE / REACTIVATE STUDENT (status only, not Trash)
========================================================= */
export const setStudentInactive = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const inactive: boolean = req.body.inactive;
    await studentService.setInactiveStatus(Number(req.params.id), madrasaId, inactive);

    return res.json({
      success: true,
      message: inactive ? "Student marked inactive" : "Student reactivated",
    });
  } catch (error) {
    return respondWithError(res, error, "SET STUDENT INACTIVE ERROR:");
  }
};

/* =========================================================
   PHOTO ONLY (ছবি আপলোড page)
========================================================= */
export const setStudentPhoto = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const data = await studentService.setPhoto(Number(req.params.id), madrasaId, req.body.image ?? null);

    return res.json({
      success: true,
      message: data.image ? "Student photo updated" : "Student photo removed",
      data,
    });
  } catch (error) {
    return respondWithError(res, error, "SET STUDENT PHOTO ERROR:");
  }
};

/* =========================================================
   NAMES BULK (নাম (৩ ভাষা) page)
========================================================= */
export const updateStudentNamesBulk = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const data = await studentService.updateNamesBulk(madrasaId, req.body.items || []);

    return res.json({ success: true, message: t({ bn: "শিক্ষার্থীদের নাম আপডেট হয়েছে", en: "Student names updated" }), data });
  } catch (error) {
    return respondWithError(res, error, "UPDATE STUDENT NAMES ERROR:");
  }
};

/* =========================================================
   SESSION TRANSFER (সেশন ট্রান্সফার) - direct reassignment, distinct
   from the audit-only TRANSFERRED status in the Promotion feature.
========================================================= */
export const transferStudentSession = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const data = await studentService.transferSession(Number(req.params.id), madrasaId, req.user?.id, req.body);

    return res.json({
      success: true,
      message: t({ bn: "শিক্ষার্থীকে নতুন সেশনে স্থানান্তর করা হয়েছে", en: "Student transferred to the new session successfully" }),
      data,
    });
  } catch (error) {
    return respondWithError(res, error, "TRANSFER STUDENT SESSION ERROR:");
  }
};

/* =========================================================
   ADMISSION APPROVAL WORKFLOW
========================================================= */

export const getPendingAdmissions = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const data = await studentService.listPendingAdmissions(madrasaId);
    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "GET PENDING ADMISSIONS ERROR:");
  }
};

export const approveAdmission = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    await studentService.approveAdmission(Number(req.params.id), madrasaId, req.user?.id);
    return res.json({ success: true, message: t({ bn: "ভর্তি অনুমোদিত হয়েছে", en: "Admission approved successfully" }) });
  } catch (error) {
    return respondWithError(res, error, "APPROVE ADMISSION ERROR:");
  }
};

export const setAdmissionType = async (req: Request, res: Response) => {
  try {
    const data = await studentService.setAdmissionType(Number(req.params.id), req.tenant?.madrasa_id, req.body?.admission_type);
    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "SET ADMISSION TYPE ERROR:");
  }
};

export const rejectAdmission = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    await studentService.rejectAdmission(
      Number(req.params.id),
      madrasaId,
      req.user?.id,
      req.body?.reason,
    );
    return res.json({ success: true, message: t({ bn: "ভর্তি প্রত্যাখ্যান করা হয়েছে", en: "Admission rejected successfully" }) });
  } catch (error) {
    return respondWithError(res, error, "REJECT ADMISSION ERROR:");
  }
};

export const approveAdmissionsBulk = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const data = await studentService.approveAdmissionsBulk(madrasaId, req.user?.id, req.body?.ids || []);
    return res.json({ success: true, message: t({ bn: "নির্বাচিত ভর্তি অনুমোদিত হয়েছে", en: "Selected admissions approved" }), data });
  } catch (error) {
    return respondWithError(res, error, "BULK APPROVE ADMISSION ERROR:");
  }
};

export const rejectAdmissionsBulk = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const data = await studentService.rejectAdmissionsBulk(madrasaId, req.user?.id, req.body?.ids || [], req.body?.reason);
    return res.json({ success: true, message: t({ bn: "নির্বাচিত ভর্তির আবেদন বাতিল হয়েছে", en: "Selected admissions rejected" }), data });
  } catch (error) {
    return respondWithError(res, error, "BULK REJECT ADMISSION ERROR:");
  }
};

export const getRejectedAdmissions = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const data = await studentService.listRejectedAdmissions(madrasaId);
    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "GET REJECTED ADMISSIONS ERROR:");
  }
};

export const permanentlyDeleteRejectedApplication = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    await studentService.permanentlyDeleteRejectedApplication(Number(req.params.id), madrasaId);
    return res.json({ success: true, message: t({ bn: "প্রত্যাখ্যাত আবেদন স্থায়ীভাবে মুছে ফেলা হয়েছে", en: "Rejected application permanently deleted" }) });
  } catch (error) {
    return respondWithError(res, error, "PERMANENTLY DELETE REJECTED APPLICATION ERROR:");
  }
};

export const permanentlyDeleteRejectedApplicationsBulk = async (req: Request, res: Response) => {
  try {
    const madrasaId = req.tenant?.madrasa_id;
    const data = await studentService.permanentlyDeleteRejectedApplicationsBulk(madrasaId, req.body?.ids || []);
    return res.json({ success: true, message: t({ bn: "নির্বাচিত প্রত্যাখ্যাত আবেদন মুছে ফেলা হয়েছে", en: "Selected rejected applications deleted" }), data });
  } catch (error) {
    return respondWithError(res, error, "BULK DELETE REJECTED APPLICATIONS ERROR:");
  }
};

/** The determined fee list for a pending applicant's class/session, so a
 * Muhtamim can see what will be billed before ever approving them. */
export const getFeePreview = async (req: Request, res: Response) => {
  try {
    const madrasaId = Number(req.tenant?.madrasa_id);
    const data = await feeService.previewStudentFees(madrasaId, Number(req.params.id));
    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "GET STUDENT FEE PREVIEW ERROR:");
  }
};

/** Combined fee total for a bulk approve (body { ids }) - see
 * FeeService.previewStudentFeesSummary. */
export const getFeePreviewSummary = async (req: Request, res: Response) => {
  try {
    const madrasaId = Number(req.tenant?.madrasa_id);
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const data = await feeService.previewStudentFeesSummary(madrasaId, ids);
    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "GET STUDENT FEE PREVIEW SUMMARY ERROR:");
  }
};

/** কোন ভর্তি ফি কেন বিল হয়েছে / হয়নি - শুধু পড়ে (see FeeService.admissionFeeStatus). */
export const getAdmissionFeeStatus = async (req: Request, res: Response) => {
  try {
    const madrasaId = Number(req.tenant?.madrasa_id);
    const data = await feeService.admissionFeeStatus(madrasaId, Number(req.params.id));
    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "GET ADMISSION FEE STATUS ERROR:");
  }
};

/** ছাপার ভর্তি ফরমে শিক্ষার্থীর নিজের ভর্তি ফি ও মাসিক ফি - শুধু পড়ে
 * (see FeeService.admissionFormFees). */
export const getAdmissionFormFees = async (req: Request, res: Response) => {
  try {
    const madrasaId = Number(req.tenant?.madrasa_id);
    const data = await feeService.admissionFormFees(madrasaId, Number(req.params.id));
    return res.json({ success: true, data });
  } catch (error) {
    return respondWithError(res, error, "GET ADMISSION FORM FEES ERROR:");
  }
};

/** Waives/reduces (or, with amount 0, removes) one fee structure's standing
 * discount for a pending applicant - see FeeService.setStudentFeeDiscount. */
export const setFeeDiscount = async (req: Request, res: Response) => {
  try {
    const madrasaId = Number(req.tenant?.madrasa_id);
    const data = await feeService.setStudentFeeDiscount(
      madrasaId,
      Number(req.params.id),
      Number(req.params.feeStructureId),
      req.body,
      req.user?.id,
    );
    return res.json({ success: true, message: t({ bn: "ফি আপডেট করা হয়েছে", en: "Fees updated" }), data });
  } catch (error) {
    return respondWithError(res, error, "SET STUDENT FEE DISCOUNT ERROR:");
  }
};
