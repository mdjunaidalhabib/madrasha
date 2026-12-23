import { Request, Response } from "express";
import { ZodTypeAny, z } from "zod";
import { ApiError, ValidationError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { t } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { localizeZodFlatten } from "../../shared/validators/messages";
import { parseDto as parseLeaveDto, teacherCreateLeaveSchema } from "../attendance-leave/attendance-leave.dto";
import { TEACHER_PORTAL_CODES } from "./teacher-portal.constants";
import { teacherPortalService } from "./teacher-portal.service";
import { teacherPortalMarksService } from "./teacher-portal-marks.service";
import type { TeacherPortalActor } from "./teacher-portal.types";
import { teacherPortalAttendanceService } from "./teacher-portal-attendance.service";
import { teacherPortalDutyService } from "./teacher-portal-duty.service";
import { teacherPortalQuestionPaperService } from "./teacher-portal-question-paper.service";
import { sendPrivateFile } from "../../shared/storage/private-files";
import {
  attendanceQuerySchema,
  classReportQuerySchema,
  classSheetQuerySchema,
  classSheetSaveSchema,
  marksSaveSchema,
  marksSheetQuerySchema,
  marksSubmitSchema,
  dutyListQuerySchema,
  questionPaperNoteSchema,
  questionPaperTargetSchema,
  teacherMessageListQuerySchema,
  teacherMessageSendSchema,
  teacherMessageStudentsQuerySchema,
  teacherOnlineClassAttendanceSchema,
  teacherOnlineClassCancelSchema,
  teacherOnlineClassCreateSchema,
  teacherOnlineClassListQuerySchema,
  teacherOnlineClassRecordingSchema,
  teacherOnlineClassUpdateSchema,
} from "./teacher-portal.validation";
import { teacherPortalOnlineClassService } from "./teacher-portal-online-class.service";
import { teacherPortalMessageService } from "./teacher-portal-message.service";

const parse = <S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> => {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new ValidationError(t({ bn: "তথ্য যাচাই ব্যর্থ হয়েছে", en: "Validation failed" }), localizeZodFlatten(result.error.flatten()));
  }
  return result.data;
};

const actorOf = (req: Request): TeacherPortalActor => ({
  teacherId: req.teacher!.teacherId,
  madrasaId: req.tenant!.madrasa_id,
  name: req.teacher!.name ?? null,
});

/** `{ success:false, message, code?, ...details }` - error codes are spread at
 * the top level like the guardian/donor portals so the frontend can react. */
const respondWithError = (res: Response, error: unknown, logTag: string) => {
  if (error instanceof ApiError) {
    const details = error.details && typeof error.details === "object" && !Array.isArray(error.details) ? (error.details as Record<string, unknown>) : {};
    const body: Record<string, unknown> = { success: false, message: error.message };
    if (error instanceof ValidationError) body.errors = error.details;
    else Object.assign(body, details);
    return res.status(error.statusCode).json(body);
  }
  logger.error(logTag, error);
  return res
    .status(HttpStatus.INTERNAL_SERVER_ERROR)
    .json({ success: false, message: t({ bn: "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।", en: "Something went wrong. Please try again." }) });
};

const handle =
  (logTag: string, fn: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
    try {
      await fn(req, res);
    } catch (err) {
      respondWithError(res, err, logTag);
    }
  };

const positiveParam = (value: unknown) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new ValidationError(t({ bn: "id সঠিক নয়", en: "id is invalid" }));
  return n;
};

/* ================= auth ================= */

export const teacherLogin = async (req: Request, res: Response) => {
  try {
    const { phone, password } = req.body;
    const result = await teacherPortalService.login(req.tenant!.madrasa_id, phone, password);
    // `data` per the portal contract; token/teacher also at the top level like the guardian portal.
    res.json({ success: true, data: result, ...result });
  } catch (err) {
    if (err instanceof ApiError && (err.details as any)?.code === TEACHER_PORTAL_CODES.LOGIN_LOCKED) {
      const details = err.details as { code: string; lockedUntil: string };
      const retryAfterSeconds = Math.max(0, Math.ceil((Date.parse(details.lockedUntil) - Date.now()) / 1000));
      res.setHeader("Retry-After", String(retryAfterSeconds));
      return res.status(err.statusCode).json({ success: false, message: err.message, ...details, retryAfterSeconds });
    }
    respondWithError(res, err, "TEACHER PORTAL LOGIN ERROR:");
  }
};

export const teacherChangePassword = handle("TEACHER PORTAL CHANGE PASSWORD ERROR:", async (req, res) => {
  const result = await teacherPortalService.changePassword(actorOf(req), req.body.new_password);
  res.json({ success: true, data: result, token: result.token, message: t({ bn: "পাসওয়ার্ড আপডেট হয়েছে", en: "Password updated successfully" }) });
});

/* ================= data ================= */

export const getMe = handle("TEACHER PORTAL ME ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalService.me(actorOf(req)) });
});

export const getDashboard = handle("TEACHER PORTAL DASHBOARD ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalService.dashboard(actorOf(req)) });
});

export const getRoutine = handle("TEACHER PORTAL ROUTINE ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalService.routine(actorOf(req)) });
});

export const getAttendance = handle("TEACHER PORTAL ATTENDANCE ERROR:", async (req, res) => {
  const q = parse(attendanceQuerySchema, req.query);
  res.json({ success: true, data: await teacherPortalService.attendance(actorOf(req), q.month) });
});

export const getLeaves = handle("TEACHER PORTAL LEAVES ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalService.listLeaves(actorOf(req)) });
});

export const createLeave = handle("TEACHER PORTAL CREATE LEAVE ERROR:", async (req, res) => {
  const dto = parseLeaveDto(teacherCreateLeaveSchema, req.body);
  const data = await teacherPortalService.createLeave(actorOf(req), dto);
  res.status(HttpStatus.CREATED).json({ success: true, message: t({ bn: "ছুটির আবেদন পাঠানো হয়েছে", en: "Leave request submitted" }), data });
});

export const cancelLeave = handle("TEACHER PORTAL CANCEL LEAVE ERROR:", async (req, res) => {
  const data = await teacherPortalService.cancelLeave(actorOf(req), positiveParam(req.params.id));
  res.json({ success: true, message: t({ bn: "ছুটির আবেদন বাতিল করা হয়েছে", en: "Leave request cancelled" }), data });
});

export const getPayslips = handle("TEACHER PORTAL PAYSLIPS ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalService.payslips(actorOf(req)) });
});

export const getPayslip = handle("TEACHER PORTAL PAYSLIP ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalService.payslip(actorOf(req), positiveParam(req.params.id)) });
});

export const getNotices = handle("TEACHER PORTAL NOTICES ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalService.notices(actorOf(req)) });
});

/* ================= ক্লাস শিক্ষক হাজিরা ================= */

export const getClassAttendanceClasses = handle("TEACHER PORTAL CLASS ATTENDANCE CLASSES ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalAttendanceService.classes(actorOf(req)) });
});

export const getClassAttendanceSheet = handle("TEACHER PORTAL CLASS ATTENDANCE SHEET ERROR:", async (req, res) => {
  const q = parse(classSheetQuerySchema, req.query);
  res.json({ success: true, data: await teacherPortalAttendanceService.sheet(actorOf(req), q.class_id, q.date) });
});

export const saveClassAttendanceSheet = handle("TEACHER PORTAL CLASS ATTENDANCE SAVE ERROR:", async (req, res) => {
  const body = parse(classSheetSaveSchema, req.body);
  const data = await teacherPortalAttendanceService.save(actorOf(req), body);
  res.json({ success: true, message: t({ bn: "হাজিরা সংরক্ষণ করা হয়েছে", en: "Attendance saved" }), data });
});

export const getClassAttendanceReport = handle("TEACHER PORTAL CLASS ATTENDANCE REPORT ERROR:", async (req, res) => {
  const q = parse(classReportQuerySchema, req.query);
  res.json({ success: true, data: await teacherPortalAttendanceService.report(actorOf(req), q.class_id, q.month) });
});

/* ================= marks ================= */

export const getMarksTasks = handle("TEACHER PORTAL MARKS TASKS ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalMarksService.tasks(actorOf(req)) });
});

export const getMarksSheet = handle("TEACHER PORTAL MARKS SHEET ERROR:", async (req, res) => {
  const q = parse(marksSheetQuerySchema, req.query);
  res.json({ success: true, data: await teacherPortalMarksService.sheet(actorOf(req), q.exam_id, q.class_id, q.book_id) });
});

export const saveMarksSheet = handle("TEACHER PORTAL MARKS SAVE ERROR:", async (req, res) => {
  const body = parse(marksSaveSchema, req.body);
  const data = await teacherPortalMarksService.save(actorOf(req), body);
  res.json({ success: true, message: t({ bn: "নম্বর সংরক্ষণ করা হয়েছে", en: "Marks saved successfully" }), data });
});

export const submitMarks = handle("TEACHER PORTAL MARKS SUBMIT ERROR:", async (req, res) => {
  const body = parse(marksSubmitSchema, req.body);
  const data = await teacherPortalMarksService.submit(actorOf(req), body.exam_id, body.class_id, body.book_id);
  res.json({ success: true, message: t({ bn: "নম্বর জমা দেওয়া হয়েছে", en: "Marks submitted" }), data });
});

/* ================= গার্ড ডিউটি ================= */

export const getDuties = handle("TEACHER PORTAL DUTIES ERROR:", async (req, res) => {
  const q = parse(dutyListQuerySchema, req.query);
  res.json({ success: true, data: await teacherPortalDutyService.list(actorOf(req), q.scope) });
});

export const getDuty = handle("TEACHER PORTAL DUTY ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalDutyService.detail(actorOf(req), positiveParam(req.params.id)) });
});

export const confirmDuty = handle("TEACHER PORTAL DUTY CONFIRM ERROR:", async (req, res) => {
  const data = await teacherPortalDutyService.confirm(actorOf(req), positiveParam(req.params.id));
  res.json({ success: true, message: t({ bn: "ডিউটি নিশ্চিত করা হয়েছে", en: "Duty confirmed" }), data });
});

/* ================= প্রশ্নপত্র জমা ================= */

export const getQuestionPaperTasks = handle("TEACHER PORTAL QP TASKS ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalQuestionPaperService.tasks(actorOf(req)) });
});

export const getQuestionPaperSheet = handle("TEACHER PORTAL QP SHEET ERROR:", async (req, res) => {
  const q = parse(questionPaperTargetSchema, req.query);
  res.json({ success: true, data: await teacherPortalQuestionPaperService.sheet(actorOf(req), q.exam_id, q.class_id, q.book_id) });
});

export const uploadQuestionPaperFiles = handle("TEACHER PORTAL QP UPLOAD ERROR:", async (req, res) => {
  const body = parse(questionPaperTargetSchema, req.body);
  const data = await teacherPortalQuestionPaperService.upload(actorOf(req), body.exam_id, body.class_id, body.book_id, req.memoryFiles ?? []);
  res.json({ success: true, message: t({ bn: "ফাইল আপলোড হয়েছে", en: "File uploaded" }), data });
});

export const deleteQuestionPaperFile = handle("TEACHER PORTAL QP DELETE FILE ERROR:", async (req, res) => {
  const data = await teacherPortalQuestionPaperService.deleteFile(actorOf(req), positiveParam(req.params.submissionId), String(req.params.fileId));
  res.json({ success: true, message: t({ bn: "ফাইল মুছে ফেলা হয়েছে", en: "File deleted" }), data });
});

export const downloadQuestionPaperFile = handle("TEACHER PORTAL QP DOWNLOAD ERROR:", async (req, res) => {
  const file = await teacherPortalQuestionPaperService.download(actorOf(req), positiveParam(req.params.submissionId), String(req.params.fileId));
  sendPrivateFile(res, file, req.query.inline === "1" || req.query.inline === "true");
});

export const saveQuestionPaperNote = handle("TEACHER PORTAL QP NOTE ERROR:", async (req, res) => {
  const body = parse(questionPaperNoteSchema, req.body);
  const data = await teacherPortalQuestionPaperService.saveNote(actorOf(req), body.exam_id, body.class_id, body.book_id, body.note ?? null);
  res.json({ success: true, message: t({ bn: "নোট সংরক্ষণ করা হয়েছে", en: "Note saved" }), data });
});

export const submitQuestionPaper = handle("TEACHER PORTAL QP SUBMIT ERROR:", async (req, res) => {
  const body = parse(questionPaperTargetSchema, req.body);
  const data = await teacherPortalQuestionPaperService.submit(actorOf(req), body.exam_id, body.class_id, body.book_id);
  res.json({ success: true, message: t({ bn: "প্রশ্নপত্র জমা দেওয়া হয়েছে", en: "Question paper submitted" }), data });
});

/* ================= অনলাইন ক্লাস ================= */

export const getOnlineClasses = handle("TEACHER PORTAL ONLINE CLASSES ERROR:", async (req, res) => {
  const q = parse(teacherOnlineClassListQuerySchema, req.query);
  res.json({ success: true, data: await teacherPortalOnlineClassService.list(actorOf(req), q.scope) });
});

export const getOnlineClassOptions = handle("TEACHER PORTAL ONLINE CLASS OPTIONS ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalOnlineClassService.options(actorOf(req)) });
});

export const createOnlineClass = handle("TEACHER PORTAL ONLINE CLASS CREATE ERROR:", async (req, res) => {
  const body = parse(teacherOnlineClassCreateSchema, req.body);
  const data = await teacherPortalOnlineClassService.create(actorOf(req), body);
  res.status(HttpStatus.CREATED).json({ success: true, message: t({ bn: "অনলাইন ক্লাস তৈরি হয়েছে", en: "Online class scheduled" }), data });
});

export const updateOnlineClass = handle("TEACHER PORTAL ONLINE CLASS UPDATE ERROR:", async (req, res) => {
  const body = parse(teacherOnlineClassUpdateSchema, req.body);
  const data = await teacherPortalOnlineClassService.update(actorOf(req), positiveParam(req.params.id), body);
  res.json({ success: true, message: t({ bn: "অনলাইন ক্লাস আপডেট হয়েছে", en: "Online class updated" }), data });
});

export const cancelOnlineClass = handle("TEACHER PORTAL ONLINE CLASS CANCEL ERROR:", async (req, res) => {
  const body = parse(teacherOnlineClassCancelSchema, req.body);
  const data = await teacherPortalOnlineClassService.cancel(actorOf(req), positiveParam(req.params.id), body);
  res.json({ success: true, message: t({ bn: "অনলাইন ক্লাস বাতিল করা হয়েছে", en: "Online class cancelled" }), data });
});

export const setOnlineClassRecording = handle("TEACHER PORTAL ONLINE CLASS RECORDING ERROR:", async (req, res) => {
  const body = parse(teacherOnlineClassRecordingSchema, req.body);
  const data = await teacherPortalOnlineClassService.setRecording(actorOf(req), positiveParam(req.params.id), body.recording_url);
  res.json({ success: true, message: t({ bn: "রেকর্ডিং লিংক সংরক্ষণ করা হয়েছে", en: "Recording link saved" }), data });
});

export const getOnlineClassAttendance = handle("TEACHER PORTAL ONLINE CLASS ATTENDANCE ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalOnlineClassService.attendance(actorOf(req), positiveParam(req.params.id)) });
});

export const saveOnlineClassAttendance = handle("TEACHER PORTAL ONLINE CLASS ATTENDANCE SAVE ERROR:", async (req, res) => {
  const body = parse(teacherOnlineClassAttendanceSchema, req.body);
  const data = await teacherPortalOnlineClassService.saveAttendance(actorOf(req), positiveParam(req.params.id), body.entries);
  res.json({ success: true, message: t({ bn: "হাজিরা সংরক্ষণ করা হয়েছে", en: "Attendance saved" }), data });
});

/* ================= অভিভাবককে বার্তা ================= */

export const getMessageOptions = handle("TEACHER PORTAL MESSAGE OPTIONS ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalMessageService.options(actorOf(req)) });
});

export const getMessageStudents = handle("TEACHER PORTAL MESSAGE STUDENTS ERROR:", async (req, res) => {
  const q = parse(teacherMessageStudentsQuerySchema, req.query);
  res.json({ success: true, data: await teacherPortalMessageService.students(actorOf(req), q.class_id) });
});

export const getMessages = handle("TEACHER PORTAL MESSAGES ERROR:", async (req, res) => {
  const q = parse(teacherMessageListQuerySchema, req.query);
  res.json({ success: true, data: await teacherPortalMessageService.list(actorOf(req), q.page, q.limit) });
});

export const getMessage = handle("TEACHER PORTAL MESSAGE ERROR:", async (req, res) => {
  res.json({ success: true, data: await teacherPortalMessageService.detail(actorOf(req), positiveParam(req.params.id)) });
});

export const sendMessage = handle("TEACHER PORTAL MESSAGE SEND ERROR:", async (req, res) => {
  const body = parse(teacherMessageSendSchema, req.body);
  const data = await teacherPortalMessageService.send(actorOf(req), body);
  res.status(HttpStatus.CREATED).json({ success: true, message: t({ bn: "বার্তা পাঠানো হয়েছে", en: "Message sent" }), data });
});
