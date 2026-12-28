import { firstOneSmsText } from "../../../shared/utils/sms-segment.util";
import { ApiError, BadRequestError, NotFoundError } from "../../../shared/errors";
import { HttpStatus } from "../../../shared/constants";
import { t } from "../../../shared/i18n";
import { logger } from "../../../shared/logger/logger";
import { logActivity } from "../../../shared/utils/activity.util";
import { tenantClassName, tenantDivisionName } from "../../../shared/utils/tenant-name.util";
import { notificationService } from "../../notifications/notification.service";
import {
  QP_ACTIVITY,
  QP_CODES,
  QP_STATUSES,
  qpFiles,
  qpFileView,
  qpLate,
  qpOverdue,
  QpStatus,
} from "./qp-submission.constants";
import { qpSubmissionRepository, QpSubmissionRepository, QpSubmissionRow } from "./qp-submission.repository";
import { qpSubmissionStorage, QpSubmissionStorage } from "./qp-submission.storage";

type NameRow = { nameBn: string | null; name: string | null } | null | undefined;
const bookName = (book: NameRow, id: number) => book?.nameBn || book?.name || `বিষয় ${id}`;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export interface QpListQuery {
  examId: number;
  classId?: number | null;
  status?: QpStatus | null;
}

export interface QpAdminRow {
  examId: number;
  classId: number;
  className: string | null;
  divisionName: string | null;
  bookId: number;
  bookName: string;
  teacher: { id: number; name: string; photo: string | null; phone: string | null };
  submissionId: number | null;
  status: QpStatus;
  fileCount: number;
  submittedAt: string | null;
  overdue: boolean;
  late: boolean;
  reviewComment: string | null;
  reviewedAt: string | null;
  reviewedByName: string | null;
}

const examNotFound = () => new NotFoundError(t({ bn: "পরীক্ষা পাওয়া যায়নি", en: "Exam not found" }));
const submissionNotFound = () => new NotFoundError(t({ bn: "প্রশ্নপত্র পাওয়া যায়নি", en: "Question paper not found" }));
const invalidStatus = (message: string) => new ApiError(message, HttpStatus.CONFLICT, { code: QP_CODES.INVALID_STATUS });

/** Admin (exam office) side of প্রশ্নপত্র জমা: roster, review, deadline, reminder. */
export class QpSubmissionService {
  constructor(
    private readonly repository: QpSubmissionRepository = qpSubmissionRepository,
    private readonly storage: QpSubmissionStorage = qpSubmissionStorage,
    private readonly now: () => Date = () => new Date(),
    private readonly log: typeof logActivity = logActivity,
    private readonly sendSms: (madrasaId: number, userId: number, phone: string, message: string) => Promise<boolean> = async (
      madrasaId,
      userId,
      phone,
      message,
    ) => {
      const result = await notificationService.send(madrasaId, userId, { channel: "SMS", recipients: [phone], message });
      return result.sent > 0;
    },
  ) {}

  /* ================= roster ================= */

  /** Every assignment-derived task of the exam (NOT_STARTED when nothing is uploaded) + any other submission row. */
  private async roster(madrasaId: number, examId: number, classId?: number | null) {
    const exam = await this.repository.findExam(madrasaId, examId);
    if (!exam) throw examNotFound();
    const divisionIds = exam.divisions.map((d) => d.divisionId);
    const [assignments, allSubmissions] = await Promise.all([
      this.repository.findAssignmentsForDivisions(madrasaId, divisionIds, classId),
      this.repository.findForExam(madrasaId, examId),
    ]);
    const submissions = classId ? allSubmissions.filter((s) => s.classId === classId) : allSubmissions;

    const classIds = [...new Set([...assignments.map((a) => a.classId), ...submissions.map((s) => s.classId)])];
    const [activeBooks, classSerials] = await Promise.all([
      this.repository.activeBooks(madrasaId, classIds),
      this.repository.classSerials(madrasaId, classIds),
    ]);

    const key = (classId: number, bookId: number, teacherId: number) => `${classId}:${bookId}:${teacherId}`;
    const submissionByKey = new Map(submissions.map((s) => [key(s.classId, s.bookId, s.teacherId), s]));

    type Draft = Omit<QpAdminRow, "reviewedByName" | "status" | "fileCount" | "submissionId" | "submittedAt" | "overdue" | "late" | "reviewComment" | "reviewedAt"> & {
      submission: QpSubmissionRow | null;
    };
    const drafts: Draft[] = [];
    const seen = new Set<string>();
    for (const a of assignments) {
      if (!activeBooks.has(a.bookId)) continue; // কিতাব switched off for the class
      const k = key(a.classId, a.bookId, a.teacherId);
      if (seen.has(k)) continue;
      seen.add(k);
      drafts.push({
        examId,
        classId: a.classId,
        className: tenantClassName(a.class),
        divisionName: tenantDivisionName(a.class.division),
        bookId: a.bookId,
        bookName: bookName(a.book, a.bookId),
        teacher: { id: a.teacher.id, name: a.teacher.nameBn, photo: a.teacher.image ?? null, phone: a.teacher.phone ?? null },
        submission: submissionByKey.get(k) ?? null,
      });
    }

    // Submissions whose assignment has since been removed still show up.
    const orphans = submissions.filter((s) => !seen.has(key(s.classId, s.bookId, s.teacherId)));
    if (orphans.length) {
      const [classes, books, teachers] = await Promise.all([
        this.repository.findClassesByIds(madrasaId, [...new Set(orphans.map((s) => s.classId))]),
        this.repository.findBooksByIds([...new Set(orphans.map((s) => s.bookId))]),
        this.repository.findTeachersByIds(madrasaId, [...new Set(orphans.map((s) => s.teacherId))]),
      ]);
      const classById = new Map(classes.map((c) => [c.id, c]));
      const bookById = new Map(books.map((b) => [b.id, b]));
      const teacherById = new Map(teachers.map((x) => [x.id, x]));
      for (const s of orphans) {
        const cls = classById.get(s.classId);
        const teacher = teacherById.get(s.teacherId);
        drafts.push({
          examId,
          classId: s.classId,
          className: tenantClassName(cls),
          divisionName: tenantDivisionName(cls?.division),
          bookId: s.bookId,
          bookName: bookName(bookById.get(s.bookId), s.bookId),
          teacher: { id: s.teacherId, name: teacher?.nameBn ?? "—", photo: teacher?.image ?? null, phone: teacher?.phone ?? null },
          submission: s,
        });
      }
    }

    const reviewers = await this.repository.userNames([
      ...new Set(drafts.map((d) => d.submission?.reviewedById).filter((id): id is number => typeof id === "number")),
    ]);
    const now = this.now();
    const deadline = exam.questionPaperDeadline ?? null;
    const rows: QpAdminRow[] = drafts.map(({ submission: s, ...rest }) => {
      const status: QpStatus = s?.status ?? "NOT_STARTED";
      return {
        ...rest,
        submissionId: s?.id ?? null,
        status,
        fileCount: s ? qpFiles(s.files).length : 0,
        submittedAt: iso(s?.submittedAt),
        overdue: qpOverdue(deadline, status, now),
        late: qpLate(deadline, s?.submittedAt),
        reviewComment: s?.reviewComment ?? null,
        reviewedAt: iso(s?.reviewedAt),
        reviewedByName: s?.reviewedById ? reviewers.get(s.reviewedById) ?? null : null,
      };
    });
    rows.sort(
      (a, b) =>
        (classSerials.get(a.classId) ?? 1e9) - (classSerials.get(b.classId) ?? 1e9) ||
        a.classId - b.classId ||
        (activeBooks.get(a.bookId) ?? 1e9) - (activeBooks.get(b.bookId) ?? 1e9) ||
        a.bookId - b.bookId ||
        a.teacher.name.localeCompare(b.teacher.name, "bn"),
    );
    return { exam, rows };
  }

  async list(madrasaId: number, query: QpListQuery) {
    const { exam, rows } = await this.roster(madrasaId, query.examId, query.classId);
    const count = (status: QpStatus) => rows.filter((r) => r.status === status).length;
    const summary = {
      total: rows.length,
      notStarted: count("NOT_STARTED"),
      draft: count("DRAFT"),
      submitted: count("SUBMITTED"),
      approved: count("APPROVED"),
      returned: count("RETURNED"),
      overdue: rows.filter((r) => r.overdue).length,
    };
    return {
      exam: { id: exam.id, name: exam.name, deadline: iso(exam.questionPaperDeadline) },
      rows: query.status ? rows.filter((r) => r.status === query.status) : rows,
      summary,
    };
  }

  /* ================= detail / download ================= */

  private async find(madrasaId: number, id: number) {
    const row = await this.repository.findDetail(madrasaId, id);
    if (!row) throw submissionNotFound();
    return row;
  }

  async detail(madrasaId: number, id: number) {
    const row = await this.find(madrasaId, id);
    const reviewers = await this.repository.userNames(row.reviewedById ? [row.reviewedById] : []);
    const deadline = row.exam.questionPaperDeadline ?? null;
    return {
      id: row.id,
      examId: row.examId,
      examName: row.exam.name,
      deadline: iso(deadline),
      classId: row.classId,
      className: tenantClassName(row.class),
      divisionName: tenantDivisionName(row.class.division),
      bookId: row.bookId,
      bookName: bookName(row.book, row.bookId),
      teacher: { id: row.teacher.id, name: row.teacher.nameBn, photo: row.teacher.image ?? null, phone: row.teacher.phone ?? null },
      status: row.status as QpStatus,
      files: qpFiles(row.files).map(qpFileView),
      note: row.note ?? null,
      reviewComment: row.reviewComment ?? null,
      submittedAt: iso(row.submittedAt),
      reviewedAt: iso(row.reviewedAt),
      reviewedByName: row.reviewedById ? reviewers.get(row.reviewedById) ?? null : null,
      overdue: qpOverdue(deadline, row.status as QpStatus, this.now()),
      late: qpLate(deadline, row.submittedAt),
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
    };
  }

  async download(madrasaId: number, id: number, fileId: string) {
    const row = await this.find(madrasaId, id);
    const file = qpFiles(row.files).find((f) => f.id === fileId);
    if (!file) throw new NotFoundError(t({ bn: "ফাইলটি পাওয়া যায়নি", en: "File not found" }));
    const body = await this.storage.get(madrasaId, file.key);
    if (!body) throw new NotFoundError(t({ bn: "ফাইলটি পাওয়া যায়নি", en: "File not found" }));
    return { body, name: file.name, mime: file.mime };
  }

  /* ================= review ================= */

  async approve(madrasaId: number, userId: number, id: number, comment?: string | null) {
    const row = await this.find(madrasaId, id);
    if (row.status !== "SUBMITTED") {
      throw invalidStatus(t({ bn: "শুধু জমা দেওয়া প্রশ্নপত্র অনুমোদন করা যায়", en: "Only a submitted question paper can be approved" }));
    }
    const clean = comment?.trim() || null;
    const ok = await this.repository.transition(madrasaId, id, ["SUBMITTED"], {
      status: "APPROVED",
      reviewedById: userId,
      reviewedAt: this.now(),
      reviewComment: clean,
    });
    if (!ok) throw invalidStatus(t({ bn: "প্রশ্নপত্রের অবস্থা বদলে গেছে, পেজটি রিফ্রেশ করুন", en: "The question paper changed meanwhile, please refresh" }));
    await this.logReview(madrasaId, userId, QP_ACTIVITY.APPROVE, row, clean, "approve");
    return this.detail(madrasaId, id);
  }

  async returnForChanges(madrasaId: number, userId: number, id: number, comment: string) {
    const clean = comment?.trim();
    if (!clean) throw new BadRequestError(t({ bn: "ফেরত পাঠানোর কারণ লিখুন", en: "Please write why it is being returned" }));
    const row = await this.find(madrasaId, id);
    if (row.status !== "SUBMITTED" && row.status !== "APPROVED") {
      throw invalidStatus(t({ bn: "শুধু জমা দেওয়া বা অনুমোদিত প্রশ্নপত্র ফেরত পাঠানো যায়", en: "Only a submitted or approved question paper can be returned" }));
    }
    const ok = await this.repository.transition(madrasaId, id, ["SUBMITTED", "APPROVED"], {
      status: "RETURNED",
      reviewedById: userId,
      reviewedAt: this.now(),
      reviewComment: clean,
    });
    if (!ok) throw invalidStatus(t({ bn: "প্রশ্নপত্রের অবস্থা বদলে গেছে, পেজটি রিফ্রেশ করুন", en: "The question paper changed meanwhile, please refresh" }));
    await this.logReview(madrasaId, userId, QP_ACTIVITY.RETURN, row, clean, "return");
    return this.detail(madrasaId, id);
  }

  private async logReview(
    madrasaId: number,
    userId: number,
    entity: string,
    row: Awaited<ReturnType<QpSubmissionService["find"]>>,
    comment: string | null,
    kind: "approve" | "return",
  ) {
    const headline =
      kind === "approve"
        ? t({ bn: "প্রশ্নপত্র অনুমোদন", en: "Question paper approved" })
        : t({ bn: "প্রশ্নপত্র সংশোধনের জন্য ফেরত", en: "Question paper returned for changes" });
    const lines = [
      `${headline}: ${row.teacher.nameBn}`,
      `${t({ bn: "পরীক্ষা", en: "Exam" })}: ${row.exam.name}`,
      `${t({ bn: "শ্রেণি", en: "Class" })}: ${tenantClassName(row.class) ?? row.classId} — ${t({ bn: "কিতাব", en: "Book" })}: ${bookName(row.book, row.bookId)}`,
      ...(comment ? [`${t({ bn: "মন্তব্য", en: "Comment" })}: ${comment}`] : []),
    ];
    try {
      await this.log({ madrasa_id: madrasaId, user_id: userId, action: "UPDATE", entity, entity_id: row.id, details: lines.join("\n") });
    } catch (err) {
      logger.error("Question paper review activity log failed", err);
    }
  }

  /* ================= deadline ================= */

  async setDeadline(madrasaId: number, userId: number, examId: number, deadline: Date | null) {
    const exam = await this.repository.findExam(madrasaId, examId);
    if (!exam) throw examNotFound();
    await this.repository.setDeadline(madrasaId, examId, deadline);
    const fmt = (d: Date | null) => (d ? d.toISOString() : t({ bn: "নেই", en: "none" }));
    try {
      await this.log({
        madrasa_id: madrasaId,
        user_id: userId,
        action: "UPDATE",
        entity: QP_ACTIVITY.DEADLINE,
        entity_id: examId,
        details: [
          `${t({ bn: "প্রশ্নপত্র জমার শেষ সময়", en: "Question paper deadline" })}: ${exam.name}`,
          `${fmt(exam.questionPaperDeadline ?? null)} → ${fmt(deadline)}`,
        ].join("\n"),
      });
    } catch (err) {
      logger.error("Question paper deadline activity log failed", err);
    }
    return { id: examId, questionPaperDeadline: iso(deadline) };
  }

  /* ================= reminder SMS ================= */

  /** One SMS per teacher who still has NOT_STARTED / DRAFT / RETURNED tasks; billed through the SMS credit gate. */
  async remind(madrasaId: number, userId: number, examId: number) {
    const { exam, rows } = await this.roster(madrasaId, examId);
    const pending = new Map<number, { name: string; phone: string | null; count: number }>();
    for (const r of rows) {
      if (r.status !== "NOT_STARTED" && r.status !== "DRAFT" && r.status !== "RETURNED") continue;
      const entry = pending.get(r.teacher.id) ?? { name: r.teacher.name, phone: r.teacher.phone, count: 0 };
      entry.count += 1;
      pending.set(r.teacher.id, entry);
    }
    const deadline = exam.questionPaperDeadline
      ? exam.questionPaperDeadline.toLocaleString("bn-BD", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" })
      : null;
    let sent = 0;
    let failed = 0;
    let skipped = 0;
    for (const p of pending.values()) {
      if (!p.phone) {
        skipped += 1;
        continue;
      }
      const due = deadline ? ` শেষ সময়: ${deadline}` : "";
      const message = firstOneSmsText(
        `${p.name}, ${exam.name}: ${p.count}টি প্রশ্নপত্র জমা দিন।${due}`,
        `${exam.name}: ${p.count}টি প্রশ্নপত্র জমা দিন।${due}`,
        `${p.count}টি প্রশ্নপত্র জমা দিন।${due}`,
      );
      try {
        if (await this.sendSms(madrasaId, userId, p.phone, message)) sent += 1;
        else failed += 1;
      } catch (err) {
        logger.error("Question paper reminder SMS failed", err);
        failed += 1;
      }
    }
    try {
      await this.log({
        madrasa_id: madrasaId,
        user_id: userId,
        action: "CREATE",
        entity: QP_ACTIVITY.REMIND,
        entity_id: examId,
        details: `${t({ bn: "প্রশ্নপত্র জমার রিমাইন্ডার SMS", en: "Question paper reminder SMS" })}: ${exam.name}\n${t({
          bn: `পাঠানো ${sent}, ব্যর্থ ${failed}, নম্বর নেই ${skipped}`,
          en: `sent ${sent}, failed ${failed}, no phone ${skipped}`,
        })}`,
      });
    } catch (err) {
      logger.error("Question paper reminder activity log failed", err);
    }
    return { teachers: pending.size, sent, failed, skipped };
  }
}

export const isQpStatus = (value: unknown): value is QpStatus => QP_STATUSES.includes(value as QpStatus);

export const qpSubmissionService = new QpSubmissionService();
