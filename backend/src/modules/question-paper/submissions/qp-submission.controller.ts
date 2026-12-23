import { Request, Response } from "express";
import { z } from "zod";
import { BadRequestError, ValidationError } from "../../../shared/errors";
import { t } from "../../../shared/i18n";
import { asyncHandler } from "../../../shared/utils/async-handler.util";
import { localizeZodFlatten } from "../../../shared/validators/messages";
import { sendPrivateFile } from "../../../shared/storage/private-files";
import { qpSubmissionService } from "./qp-submission.service";

const id = z.coerce.number().int().positive();

const listQuerySchema = z.object({
  exam_id: id,
  class_id: id.optional(),
  status: z.enum(["NOT_STARTED", "DRAFT", "SUBMITTED", "APPROVED", "RETURNED"]).optional(),
});
const approveSchema = z.object({ comment: z.string().max(2000).nullable().optional() });
const returnSchema = z.object({ comment: z.string().trim().min(1).max(2000) });
const deadlineSchema = z.object({ deadline: z.string().datetime({ offset: true }).nullable() });
const remindSchema = z.object({ exam_id: id });

const parse = <S extends z.ZodTypeAny>(schema: S, data: unknown): z.infer<S> => {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new ValidationError(t({ bn: "তথ্য যাচাই ব্যর্থ হয়েছে", en: "Validation failed" }), localizeZodFlatten(result.error.flatten()));
  }
  return result.data;
};

const ctx = (req: Request) => {
  const madrasaId = req.tenant?.madrasa_id;
  const userId = req.user?.id;
  if (!madrasaId || !userId) throw new BadRequestError(t({ bn: "প্রতিষ্ঠানের তথ্য আবশ্যক", en: "Tenant context is required" }));
  return { madrasaId, userId };
};

const param = (value: unknown) => parse(id, value) as number;

export const listQpSubmissions = asyncHandler(async (req: Request, res: Response) => {
  const q = parse(listQuerySchema, req.query);
  const data = await qpSubmissionService.list(ctx(req).madrasaId, { examId: q.exam_id, classId: q.class_id ?? null, status: q.status ?? null });
  res.json({ success: true, data });
});

export const getQpSubmission = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await qpSubmissionService.detail(ctx(req).madrasaId, param(req.params.id)) });
});

export const downloadQpSubmissionFile = asyncHandler(async (req: Request, res: Response) => {
  const file = await qpSubmissionService.download(ctx(req).madrasaId, param(req.params.id), String(req.params.fileId));
  // A download is not an activity-log event.
  res.locals.skipActivityLog = true;
  sendPrivateFile(res, file, req.query.inline === "1" || req.query.inline === "true");
});

export const approveQpSubmission = asyncHandler(async (req: Request, res: Response) => {
  const { madrasaId, userId } = ctx(req);
  const body = parse(approveSchema, req.body);
  const data = await qpSubmissionService.approve(madrasaId, userId, param(req.params.id), body.comment ?? null);
  res.json({ success: true, message: t({ bn: "প্রশ্নপত্র অনুমোদন করা হয়েছে", en: "Question paper approved" }), data });
});

export const returnQpSubmission = asyncHandler(async (req: Request, res: Response) => {
  const { madrasaId, userId } = ctx(req);
  const result = returnSchema.safeParse(req.body ?? {});
  if (!result.success) throw new BadRequestError(t({ bn: "ফেরত পাঠানোর কারণ লিখুন", en: "Please write why it is being returned" }));
  const data = await qpSubmissionService.returnForChanges(madrasaId, userId, param(req.params.id), result.data.comment);
  res.json({ success: true, message: t({ bn: "প্রশ্নপত্র সংশোধনের জন্য ফেরত পাঠানো হয়েছে", en: "Question paper returned for changes" }), data });
});

export const remindQpSubmissions = asyncHandler(async (req: Request, res: Response) => {
  const { madrasaId, userId } = ctx(req);
  const body = parse(remindSchema, req.body);
  const data = await qpSubmissionService.remind(madrasaId, userId, body.exam_id);
  res.json({
    success: true,
    message: t({ bn: `${data.sent} জন শিক্ষককে SMS পাঠানো হয়েছে`, en: `SMS sent to ${data.sent} teacher(s)` }),
    data,
  });
});

/** PUT /exams/:id/question-paper-deadline (mounted in exam.routes.ts). */
export const updateQuestionPaperDeadline = asyncHandler(async (req: Request, res: Response) => {
  const { madrasaId, userId } = ctx(req);
  const body = parse(deadlineSchema, req.body);
  const data = await qpSubmissionService.setDeadline(madrasaId, userId, param(req.params.id), body.deadline ? new Date(body.deadline) : null);
  res.json({ success: true, message: t({ bn: "প্রশ্নপত্র জমার শেষ সময় আপডেট হয়েছে", en: "Question paper deadline updated" }), data });
});
