import { ApiError, BadRequestError, NotFoundError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { t } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import type { MemoryFile } from "../../shared/middleware/multipart.middleware";
import { tenantClassName, tenantDivisionName } from "../../shared/utils/tenant-name.util";
import {
  isQpEditable,
  QP_ACTIVITY,
  QP_CODES,
  QP_MAX_FILES,
  qpFiles,
  qpFileView,
  qpLate,
  qpOverdue,
  QpStatus,
} from "../question-paper/submissions/qp-submission.constants";
import { qpSubmissionRepository, QpSubmissionRepository, QpSubmissionRow } from "../question-paper/submissions/qp-submission.repository";
import { qpSubmissionStorage, QpSubmissionStorage } from "../question-paper/submissions/qp-submission.storage";
import { teacherPortalMarksService, TeacherPortalMarksService } from "./teacher-portal-marks.service";
import { teacherPortalRepository, TeacherPortalRepository } from "./teacher-portal.repository";
import type { TeacherPortalActor } from "./teacher-portal.types";

export interface QpTask {
  examId: number;
  examName: string;
  classId: number;
  className: string | null;
  divisionName: string | null;
  bookId: number;
  bookName: string;
  deadline: string | null;
  overdue: boolean;
  /** Submitted after the deadline (দেরিতে জমা). */
  late: boolean;
  submissionId: number | null;
  status: QpStatus;
  fileCount: number;
  reviewComment: string | null;
  submittedAt: string | null;
  editable: boolean;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const bookName = (book: { nameBn: string | null; name: string | null } | null | undefined, id: number) =>
  book?.nameBn || book?.name || `বিষয় ${id}`;

const notAssigned = () =>
  new ApiError(
    t({ bn: "এই শ্রেণি ও কিতাবের প্রশ্নপত্র জমার দায়িত্ব আপনাকে দেওয়া হয়নি", en: "You are not assigned to this class and subject" }),
    HttpStatus.FORBIDDEN,
    { code: QP_CODES.NOT_ASSIGNED },
  );

const locked = (status: QpStatus) =>
  new ApiError(
    status === "APPROVED"
      ? t({ bn: "প্রশ্নপত্র অনুমোদিত হয়েছে — আর পরিবর্তন করা যাবে না", en: "The question paper is approved — it can no longer be changed" })
      : t({ bn: "প্রশ্নপত্র জমা দেওয়া হয়েছে — অফিসের যাচাইয়ের অপেক্ষায়", en: "The question paper is submitted — waiting for the office's review" }),
    HttpStatus.CONFLICT,
    { code: QP_CODES.LOCKED },
  );

const tooMany = () =>
  new BadRequestError(
    t({ bn: `একটি প্রশ্নপত্রে সর্বোচ্চ ${QP_MAX_FILES}টি ফাইল রাখা যাবে`, en: `A question paper can have at most ${QP_MAX_FILES} files` }),
    { code: QP_CODES.TOO_MANY_FILES },
  );

const statusOf = (row: Pick<QpSubmissionRow, "status"> | null | undefined): QpStatus => row?.status ?? "NOT_STARTED";

/**
 * প্রশ্নপত্র জমা from the শিক্ষক পোর্টাল. A teacher submits one question paper
 * per (exam, class, book) they hold a TeacherAssignment for - the same
 * targets as the marks tasks. Files are private (see qp-submission.storage).
 */
export class TeacherPortalQuestionPaperService {
  constructor(
    private readonly repository: TeacherPortalRepository = teacherPortalRepository,
    private readonly submissions: QpSubmissionRepository = qpSubmissionRepository,
    private readonly marks: TeacherPortalMarksService = teacherPortalMarksService,
    private readonly storage: QpSubmissionStorage = qpSubmissionStorage,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /* ================= tasks ================= */

  async tasks(actor: TeacherPortalActor): Promise<QpTask[]> {
    const [targets, rows] = await Promise.all([
      this.marks.examBookTargets(actor),
      this.submissions.findForTeacher(actor.madrasaId, actor.teacherId),
    ]);
    const byKey = new Map(rows.map((r) => [`${r.examId}:${r.classId}:${r.bookId}`, r]));
    const now = this.now();
    return targets.map(({ exam, assignment: a }) => {
      const row = byKey.get(`${exam.id}:${a.classId}:${a.bookId}`) ?? null;
      const status = statusOf(row);
      const deadline = exam.questionPaperDeadline ?? null;
      return {
        examId: exam.id,
        examName: exam.name,
        classId: a.classId,
        className: tenantClassName(a.class),
        divisionName: tenantDivisionName(a.class.division),
        bookId: a.bookId,
        bookName: bookName(a.book, a.bookId),
        deadline: iso(deadline),
        overdue: qpOverdue(deadline, status, now),
        late: qpLate(deadline, row?.submittedAt),
        submissionId: row?.id ?? null,
        status,
        fileCount: row ? qpFiles(row.files).length : 0,
        reviewComment: row?.reviewComment ?? null,
        submittedAt: iso(row?.submittedAt),
        editable: isQpEditable(status),
      };
    });
  }

  /** Dashboard card counts. */
  async summary(actor: TeacherPortalActor) {
    const tasks = await this.tasks(actor);
    const count = (status: QpStatus) => tasks.filter((x) => x.status === status).length;
    const now = this.now().getTime();
    const upcoming = tasks
      .filter((x) => x.editable && x.deadline && Date.parse(x.deadline) >= now)
      .map((x) => x.deadline as string)
      .sort();
    return {
      total: tasks.length,
      notStarted: count("NOT_STARTED"),
      draft: count("DRAFT"),
      submitted: count("SUBMITTED"),
      approved: count("APPROVED"),
      returned: count("RETURNED"),
      overdue: tasks.filter((x) => x.overdue).length,
      nextDeadline: (upcoming[0] ?? null) as string | null,
    };
  }

  /* ================= access ================= */

  /** TeacherAssignment first (403), then exam/class/book sanity (marks rules). */
  private async access(actor: TeacherPortalActor, examId: number, classId: number, bookId: number) {
    const assignment = await this.repository.findAssignment(actor.madrasaId, actor.teacherId, classId, bookId);
    if (!assignment) throw notAssigned();
    return this.marks.assertAccess(actor, examId, classId, bookId);
  }

  private key(actor: TeacherPortalActor, examId: number, classId: number, bookId: number) {
    return { examId, classId, bookId, teacherId: actor.teacherId };
  }

  /* ================= sheet ================= */

  async sheet(actor: TeacherPortalActor, examId: number, classId: number, bookId: number) {
    const access = await this.access(actor, examId, classId, bookId);
    const row = await this.submissions.findOne(actor.madrasaId, this.key(actor, examId, classId, bookId));
    return this.view(access, row);
  }

  private view(access: Awaited<ReturnType<TeacherPortalMarksService["assertAccess"]>>, row: QpSubmissionRow | null) {
    const status = statusOf(row);
    const deadline = access.exam.questionPaperDeadline ?? null;
    return {
      submissionId: row?.id ?? null,
      exam: { id: access.exam.id, name: access.exam.name },
      class: { id: access.cls.id, name: tenantClassName(access.cls), divisionName: tenantDivisionName(access.cls.division) },
      book: { id: access.subject.book?.id ?? 0, name: bookName(access.subject.book, access.subject.book?.id ?? 0) },
      deadline: iso(deadline),
      overdue: qpOverdue(deadline, status, this.now()),
      late: qpLate(deadline, row?.submittedAt),
      status,
      note: row?.note ?? null,
      reviewComment: row?.reviewComment ?? null,
      submittedAt: iso(row?.submittedAt),
      reviewedAt: iso(row?.reviewedAt),
      editable: isQpEditable(status),
      files: row ? qpFiles(row.files).map(qpFileView) : [],
    };
  }

  /* ================= files ================= */

  async upload(actor: TeacherPortalActor, examId: number, classId: number, bookId: number, files: MemoryFile[]) {
    const access = await this.access(actor, examId, classId, bookId);
    if (!files.length) {
      throw new BadRequestError(t({ bn: "অন্তত একটি ফাইল দিন", en: "Please choose at least one file" }), { code: QP_CODES.NO_FILES });
    }
    const key = this.key(actor, examId, classId, bookId);
    const existing = await this.submissions.findOne(actor.madrasaId, key);
    if (!isQpEditable(statusOf(existing))) throw locked(statusOf(existing));
    if (existing && qpFiles(existing.files).length + files.length > QP_MAX_FILES) throw tooMany();
    if (files.length > QP_MAX_FILES) throw tooMany();

    // Validate everything before anything is stored.
    const prepared = this.storage.prepare(actor.madrasaId, files);
    await this.storage.put(prepared);

    let saved: QpSubmissionRow | null;
    try {
      const row = existing ?? (await this.submissions.ensure(actor.madrasaId, key));
      saved = await this.submissions.mutate(actor.madrasaId, row.id, (current) => {
        if (!isQpEditable(current.status)) throw locked(current.status);
        const list = qpFiles(current.files);
        if (list.length + prepared.length > QP_MAX_FILES) throw tooMany();
        return { files: [...list, ...prepared.map((p) => p.meta)] as unknown as object };
      });
    } catch (err) {
      await this.storage.removeKeys(prepared.map((p) => p.meta.key), actor.madrasaId);
      throw err;
    }
    if (!saved) throw new NotFoundError(t({ bn: "প্রশ্নপত্র পাওয়া যায়নি", en: "Question paper not found" }));

    await this.log(actor, "UPLOAD", QP_ACTIVITY.PORTAL_UPLOAD, saved.id, access, {
      files: prepared.map((p) => ({ name: p.meta.name, size: p.meta.size })),
    });
    return this.view(access, saved);
  }

  /** Own submission by id (404 for anyone else's - no existence leak). */
  private async ownSubmission(actor: TeacherPortalActor, submissionId: number) {
    const row = await this.submissions.findDetail(actor.madrasaId, submissionId);
    if (!row || row.teacherId !== actor.teacherId) {
      throw new NotFoundError(t({ bn: "প্রশ্নপত্র পাওয়া যায়নি", en: "Question paper not found" }));
    }
    return row;
  }

  async deleteFile(actor: TeacherPortalActor, submissionId: number, fileId: string) {
    const own = await this.ownSubmission(actor, submissionId);
    const access = await this.access(actor, own.examId, own.classId, own.bookId);
    let removedKey: string | null = null;
    let removedName: string | null = null;
    const saved = await this.submissions.mutate(actor.madrasaId, submissionId, (current) => {
      if (!isQpEditable(current.status)) throw locked(current.status);
      const list = qpFiles(current.files);
      const target = list.find((f) => f.id === fileId);
      if (!target) throw new NotFoundError(t({ bn: "ফাইলটি পাওয়া যায়নি", en: "File not found" }));
      removedKey = target.key;
      removedName = target.name;
      return { files: list.filter((f) => f.id !== fileId) as unknown as object };
    });
    if (!saved) throw new NotFoundError(t({ bn: "প্রশ্নপত্র পাওয়া যায়নি", en: "Question paper not found" }));
    if (removedKey) await this.storage.removeKeys([removedKey], actor.madrasaId).catch((err) => logger.error("QP file delete failed", err));
    await this.log(actor, "DELETE", QP_ACTIVITY.PORTAL_DELETE_FILE, saved.id, access, { file: removedName });
    return this.view(access, saved);
  }

  async download(actor: TeacherPortalActor, submissionId: number, fileId: string) {
    const own = await this.ownSubmission(actor, submissionId);
    const file = qpFiles(own.files).find((f) => f.id === fileId);
    if (!file) throw new NotFoundError(t({ bn: "ফাইলটি পাওয়া যায়নি", en: "File not found" }));
    const body = await this.storage.get(actor.madrasaId, file.key);
    if (!body) throw new NotFoundError(t({ bn: "ফাইলটি পাওয়া যায়নি", en: "File not found" }));
    return { body, name: file.name, mime: file.mime };
  }

  /* ================= note / submit ================= */

  async saveNote(actor: TeacherPortalActor, examId: number, classId: number, bookId: number, note: string | null) {
    const access = await this.access(actor, examId, classId, bookId);
    const key = this.key(actor, examId, classId, bookId);
    const existing = await this.submissions.findOne(actor.madrasaId, key);
    if (!isQpEditable(statusOf(existing))) throw locked(statusOf(existing));
    const row = existing ?? (await this.submissions.ensure(actor.madrasaId, key));
    const clean = note?.trim() ? note.trim() : null;
    const saved = await this.submissions.mutate(actor.madrasaId, row.id, (current) => {
      if (!isQpEditable(current.status)) throw locked(current.status);
      return { note: clean };
    });
    return this.view(access, saved);
  }

  async submit(actor: TeacherPortalActor, examId: number, classId: number, bookId: number) {
    const access = await this.access(actor, examId, classId, bookId);
    const existing = await this.submissions.findOne(actor.madrasaId, this.key(actor, examId, classId, bookId));
    const noFiles = () =>
      new BadRequestError(t({ bn: "জমা দেওয়ার আগে অন্তত একটি ফাইল আপলোড করুন", en: "Upload at least one file before submitting" }), {
        code: QP_CODES.NO_FILES,
      });
    if (!existing) throw noFiles();
    if (!isQpEditable(existing.status)) throw locked(existing.status);
    const submittedAt = this.now();
    const saved = await this.submissions.mutate(actor.madrasaId, existing.id, (current) => {
      if (!isQpEditable(current.status)) throw locked(current.status);
      if (!qpFiles(current.files).length) throw noFiles();
      // The office's last comment stays visible until this resubmission.
      return { status: "SUBMITTED", submittedAt, reviewComment: null, reviewedAt: null, reviewedById: null };
    });
    if (!saved) throw new NotFoundError(t({ bn: "প্রশ্নপত্র পাওয়া যায়নি", en: "Question paper not found" }));
    const deadline = access.exam.questionPaperDeadline ?? null;
    await this.log(actor, "SUBMIT", QP_ACTIVITY.PORTAL_SUBMIT, saved.id, access, {
      fileCount: qpFiles(saved.files).length,
      late: qpLate(deadline, submittedAt),
      resubmitted: existing.status === "RETURNED",
    });
    return this.view(access, saved);
  }

  private async log(
    actor: TeacherPortalActor,
    action: string,
    entity: string,
    submissionId: number,
    access: Awaited<ReturnType<TeacherPortalMarksService["assertAccess"]>>,
    extra: Record<string, unknown>,
  ) {
    try {
      await this.repository.logPortalActivity({
        madrasaId: actor.madrasaId,
        action,
        entity,
        entityId: submissionId,
        details: {
          teacherId: actor.teacherId,
          teacherName: actor.name ?? null,
          examId: access.exam.id,
          examName: access.exam.name,
          classId: access.cls.id,
          className: tenantClassName(access.cls),
          bookId: access.subject.book?.id ?? null,
          bookName: bookName(access.subject.book, access.subject.book?.id ?? 0),
          ...extra,
        },
      });
    } catch (err) {
      logger.error("Teacher portal question paper activity log failed", { entity, err });
    }
  }
}

export const teacherPortalQuestionPaperService = new TeacherPortalQuestionPaperService();
