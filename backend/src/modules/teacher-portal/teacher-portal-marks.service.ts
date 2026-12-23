import { ApiError, BadRequestError, ConflictError, NotFoundError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { t } from "../../shared/i18n";
import { tenantClassName, tenantDivisionName } from "../../shared/utils/tenant-name.util";
import { assertExamCoversClass } from "../ExamPanel/exam-scope";
import { markComponentService, MarkComponentService } from "../ResultPanel/mark-component.service";
import { MadrasaGradingConfig } from "../ResultPanel/result-grading-config";
import type { MarkRowDto, MarksActor } from "../ResultPanel/result-panel.dto";
import { resultPanelRepository, ResultPanelRepository } from "../ResultPanel/result-panel.repository";
import { resultPanelService, ResultPanelService } from "../ResultPanel/result-panel.service";
import { resultWorkflowRepository, ResultWorkflowRepository } from "../ResultPanel/result-workflow.repository";
import { resultWorkflowService, ResultWorkflowService } from "../ResultPanel/result-workflow.service";
import { TEACHER_PORTAL_ACTIVITY, TEACHER_PORTAL_CODES } from "./teacher-portal.constants";
import { teacherPortalRepository, TeacherPortalRepository } from "./teacher-portal.repository";
import type { MarksTask, SubmissionStatus, TeacherPortalActor } from "./teacher-portal.types";
import type { MarksSaveBody } from "./teacher-portal.validation";
import { logger } from "../../shared/logger/logger";

type SubmissionRow = { status: string; comment: string | null; submittedAt: Date | null } | null | undefined;

/** MarkSubmission row (+ entered count) -> the portal's status. A verifier's
 * reject puts the row back to DRAFT with the reason in `comment`, so a DRAFT
 * that was submitted before and carries a comment reads as REJECTED. */
export function deriveSubmissionStatus(submission: SubmissionRow, enteredCount: number): SubmissionStatus {
  const status = submission?.status;
  if (status === "SUBMITTED" || status === "VERIFIED" || status === "REJECTED") return status;
  if (status === "DRAFT" && submission?.submittedAt && submission.comment) return "REJECTED";
  if (submission || enteredCount > 0) return "DRAFT";
  return "NOT_STARTED";
}

/** null = the teacher may edit; otherwise the reason it is read-only. */
export function lockReasonFor(resultStatus: string | null | undefined, status: SubmissionStatus): string | null {
  if (resultStatus === "PUBLISHED") {
    return t({ bn: "ফলাফল প্রকাশিত হয়েছে — নম্বর আর পরিবর্তন করা যাবে না", en: "The result is published — marks can no longer be changed" });
  }
  if (status === "SUBMITTED") {
    return t({ bn: "নম্বর জমা দেওয়া হয়েছে — যাচাইয়ের অপেক্ষায়", en: "Marks submitted — waiting for verification" });
  }
  if (status === "VERIFIED") {
    return t({ bn: "নম্বর যাচাই সম্পন্ন হয়েছে — পরিবর্তন করা যাবে না", en: "Marks verified — they cannot be changed" });
  }
  return null;
}

const marksLocked = (message: string) => new ApiError(message, HttpStatus.CONFLICT, { code: TEACHER_PORTAL_CODES.MARKS_LOCKED });

const notAssigned = () =>
  new ApiError(
    t({ bn: "এই শ্রেণি ও কিতাবের নম্বর দেওয়ার দায়িত্ব আপনাকে দেওয়া হয়নি", en: "You are not assigned to this class and subject" }),
    HttpStatus.FORBIDDEN,
    { code: TEACHER_PORTAL_CODES.NOT_ASSIGNED },
  );

const COMPONENT_LABELS: Record<string, { bn: string; en: string }> = {
  WRITTEN: { bn: "লিখিত", en: "Written" },
  MCQ: { bn: "বহুনির্বাচনী", en: "MCQ" },
  PRACTICAL: { bn: "ব্যবহারিক", en: "Practical" },
  ORAL: { bn: "মৌখিক", en: "Oral" },
  ASSIGNMENT: { bn: "অ্যাসাইনমেন্ট", en: "Assignment" },
  CLASS_ASSESSMENT: { bn: "শ্রেণি মূল্যায়ন", en: "Class assessment" },
  OTHER: { bn: "অন্যান্য", en: "Other" },
};
const componentLabel = (key: string) => (COMPONENT_LABELS[key] ? t(COMPONENT_LABELS[key]) : key);

/** Portal record { WRITTEN: 40 } (or admin-style array) -> saveMarks component rows. */
export const componentList = (
  input: Record<string, number | string | null | undefined> | Array<{ component: string; value?: number | string | null }>,
) =>
  Array.isArray(input)
    ? input.map((c) => ({ component: c.component, value: c.value ?? null }))
    : Object.entries(input).map(([component, value]) => ({ component, value: value ?? null }));

const isBlank = (v: unknown) => v === null || v === undefined || v === "";

/** saveMarks treats a blank mark as "clear this cell". The portal sends
 * mark null for absent/exempt students and may send only components, so
 * those get a 0 placeholder (saveMarks forces 0 / recomputes the sum). */
export const portalMarkValue = (row: {
  mark?: number | string | null;
  is_absent?: boolean;
  is_exempted?: boolean;
  components?: Record<string, unknown> | Array<{ value?: unknown }> | null;
}): number | string | null => {
  if (row.is_absent || row.is_exempted) return 0;
  const parts = row.components ? (Array.isArray(row.components) ? row.components.map((c) => c.value) : Object.values(row.components)) : [];
  if (parts.some((v) => !isBlank(v))) return isBlank(row.mark) ? 0 : (row.mark as number | string);
  return isBlank(row.mark) ? null : (row.mark as number | string);
};

const bookName = (book: { nameBn: string | null; name: string | null } | null | undefined, id: number) =>
  book?.nameBn || book?.name || `বিষয় ${id}`;

/**
 * Marks entry from the শিক্ষক পোর্টাল. Every call is limited to a class+book
 * the teacher holds a TeacherAssignment for; the writes themselves go through
 * ResultPanelService.saveMarks / ResultWorkflowService.submitBook with a
 * teacher actor (no full-marks-authority bypass, no users.id).
 */
export class TeacherPortalMarksService {
  constructor(
    private readonly repository: TeacherPortalRepository = teacherPortalRepository,
    private readonly results: ResultPanelRepository = resultPanelRepository,
    private readonly panel: ResultPanelService = resultPanelService,
    private readonly workflowRepository: ResultWorkflowRepository = resultWorkflowRepository,
    private readonly workflow: ResultWorkflowService = resultWorkflowService,
    private readonly components: MarkComponentService = markComponentService,
  ) {}

  /* ================= access ================= */

  /** Assignment first (403), then exam/class/book sanity. */
  async assertAccess(actor: TeacherPortalActor, examId: number, classId: number, bookId: number) {
    const assignment = await this.repository.findAssignment(actor.madrasaId, actor.teacherId, classId, bookId);
    if (!assignment) throw notAssigned();

    const [exam, cls, subjects] = await Promise.all([
      this.repository.findExam(actor.madrasaId, examId),
      this.repository.findClass(actor.madrasaId, classId),
      this.results.findActiveSubjectsForClass(actor.madrasaId, classId),
    ]);
    if (!exam || !exam.isActive) throw new NotFoundError(t({ bn: "পরীক্ষা পাওয়া যায়নি", en: "Exam not found" }));
    if (!cls) throw new NotFoundError(t({ bn: "শ্রেণি পাওয়া যায়নি", en: "Class not found" }));
    await assertExamCoversClass(actor.madrasaId, examId, classId);
    const subject = subjects.find((s) => s.book?.id === bookId);
    if (!subject) throw new BadRequestError(t({ bn: "এই বিষয়টি এই শ্রেণির জন্য সক্রিয় নয়।", en: "This subject is not active for this class." }));
    return { exam, cls, subject };
  }

  /* ================= tasks ================= */

  /**
   * Every (exam, class, book) this teacher is responsible for: a
   * TeacherAssignment for the class+book (book still active for the class)
   * × each live exam of the class's বিভাগ in its current শিক্ষাবর্ষ. Shared by
   * the marks tasks and the প্রশ্নপত্র জমা tasks.
   */
  async examBookTargets(actor: TeacherPortalActor) {
    const { madrasaId } = actor;
    const assignments = await this.repository.findAssignments(madrasaId, actor.teacherId);
    if (!assignments.length) return [];

    const classIds = [...new Set(assignments.map((a) => a.classId))];
    const divisionIds = [...new Set(assignments.map((a) => a.class.divisionId ?? null))];

    const subjectsByClass = new Map(
      await Promise.all(classIds.map(async (id) => [id, await this.results.findActiveSubjectsForClass(madrasaId, id)] as const)),
    );
    // Exams of each বিভাগ's current শিক্ষাবর্ষ (Exam.year = session name).
    const examsByDivision = new Map(
      await Promise.all(
        divisionIds.map(async (divisionId) => {
          const session = await this.repository.findCurrentSession(madrasaId, divisionId);
          return [divisionId, await this.repository.findExamsForDivision(madrasaId, divisionId, session?.name ?? null)] as const;
        }),
      ),
    );

    const targets = [];
    for (const assignment of assignments) {
      const subject = subjectsByClass.get(assignment.classId)?.find((s) => s.book?.id === assignment.bookId);
      if (!subject) continue; // book switched off for the class
      for (const exam of examsByDivision.get(assignment.class.divisionId ?? null) ?? []) {
        targets.push({ exam, assignment, subject });
      }
    }
    return targets;
  }

  async tasks(actor: TeacherPortalActor): Promise<MarksTask[]> {
    const { madrasaId } = actor;
    const targets = await this.examBookTargets(actor);
    if (!targets.length) return [];

    const classIds = [...new Set(targets.map((x) => x.assignment.classId))];
    const examIds = [...new Set(targets.map((x) => x.exam.id))];
    const masters = await this.repository.findResultMasters(madrasaId, examIds, classIds);
    const masterByKey = new Map<string, (typeof masters)[number]>();
    for (const m of masters) if (!masterByKey.has(`${m.examId}:${m.classId}`)) masterByKey.set(`${m.examId}:${m.classId}`, m);
    const masterIds = [...masterByKey.values()].map((m) => m.id);
    const [submissions, counts] = await Promise.all([
      this.repository.findSubmissions(masterIds),
      this.repository.countMarksByBook(masterIds),
    ]);
    const submissionByKey = new Map(submissions.map((s) => [`${s.resultMasterId}:${s.bookId}`, s]));
    const countByKey = new Map(counts.map((c) => [`${c.resultMasterId}:${c.bookId}`, c.count]));

    const rosterSize = new Map<string, Promise<number>>();
    const studentCount = (examId: number, classId: number, masterId?: number) => {
      const key = `${examId}:${classId}`;
      if (!rosterSize.has(key)) {
        rosterSize.set(key, this.results.findRequiredStudentsInClass(madrasaId, examId, classId, masterId).then((rows) => rows.length));
      }
      return rosterSize.get(key)!;
    };

    const tasks: Promise<MarksTask>[] = [];
    for (const { exam, assignment: a, subject } of targets) {
      {
        const master = masterByKey.get(`${exam.id}:${a.classId}`) ?? null;
        const submission = master ? submissionByKey.get(`${master.id}:${a.bookId}`) : undefined;
        const enteredCount = master ? countByKey.get(`${master.id}:${a.bookId}`) ?? 0 : 0;
        const status = deriveSubmissionStatus(submission, enteredCount);
        const lockReason = lockReasonFor(master?.status, status);
        tasks.push(
          studentCount(exam.id, a.classId, master?.id).then((count) => ({
            examId: exam.id,
            examName: exam.name,
            examYear: exam.year,
            classId: a.classId,
            className: tenantClassName(a.class),
            divisionName: tenantDivisionName(a.class.division),
            bookId: a.bookId,
            bookName: bookName(a.book, a.bookId),
            fullMark: subject.fullMark,
            resultMasterId: master?.id ?? null,
            resultStatus: master?.status ?? null,
            submissionStatus: status,
            rejectComment: status === "REJECTED" ? submission?.comment ?? null : null,
            enteredCount,
            studentCount: count,
            editable: lockReason === null,
            lockReason,
          })),
        );
      }
    }
    return Promise.all(tasks);
  }

  /* ================= sheet ================= */

  async sheet(actor: TeacherPortalActor, examId: number, classId: number, bookId: number) {
    const access = await this.assertAccess(actor, examId, classId, bookId);
    return this.buildSheet(actor, examId, classId, bookId, access);
  }

  private async buildSheet(
    actor: TeacherPortalActor,
    examId: number,
    classId: number,
    bookId: number,
    access: Awaited<ReturnType<TeacherPortalMarksService["assertAccess"]>>,
  ) {
    const { madrasaId } = actor;
    const master = await this.results.findResultMaster(madrasaId, examId, classId);
    const [submission, roster, marks, componentConfig, failMark] = await Promise.all([
      master ? this.workflowRepository.findMarkSubmission(master.id, bookId) : Promise.resolve(null),
      this.results.findRequiredStudentsInClass(madrasaId, examId, classId, master?.id),
      master ? this.panel.getMarks(madrasaId, examId, classId, master.id) : Promise.resolve({ data: [] as any[] }),
      this.components.getComponents(madrasaId, bookId, examId),
      new MadrasaGradingConfig(this.results, madrasaId).failMarkForClass(classId),
    ]);
    const cards = new Map((await this.repository.findStudentCards(madrasaId, roster.map((s) => s.id))).map((s) => [s.id, s]));
    const markByStudent = new Map(
      (marks.data as Array<Record<string, any>>).filter((m) => Number(m.book_id) === bookId).map((m) => [Number(m.student_id), m]),
    );

    const components = componentConfig.components.map((c) => ({
      key: String(c.component),
      id: String(c.component),
      name: componentLabel(String(c.component)),
      fullMark: c.full_mark,
      sortOrder: c.sort_order,
    }));
    const fullMark = components.length ? components.reduce((sum, c) => sum + c.fullMark, 0) : access.subject.fullMark;
    const status = deriveSubmissionStatus(submission, markByStudent.size);
    const lockReason = lockReasonFor(master?.status, status);

    return {
      resultMasterId: master?.id ?? null,
      resultStatus: master?.status ?? null,
      exam: { id: access.exam.id, name: access.exam.name, year: access.exam.year },
      class: { id: classId, name: tenantClassName(access.cls), divisionName: tenantDivisionName(access.cls.division) },
      book: { id: bookId, name: bookName(access.subject.book, bookId) },
      fullMark,
      passMark: access.subject.passMark ?? failMark,
      components: components.length ? components : null,
      submission: {
        status,
        comment: submission?.comment ?? null,
        submittedAt: submission?.submittedAt ?? null,
      },
      editable: lockReason === null,
      lockReason,
      students: roster.map((s) => {
        const card = cards.get(s.id);
        const m = markByStudent.get(s.id);
        return {
          studentId: s.id,
          roll: card?.roll ?? s.roll ?? null,
          registrationNo: card?.registrationNo ?? null,
          nameBn: card?.nameBn ?? s.nameBn,
          photo: card?.image ?? null,
          mark: m ? Number(m.mark) : null,
          isAbsent: Boolean(m?.is_absent),
          isExempted: Boolean(m?.is_exempted),
          // Set by the office (result hold) - read-only in the portal.
          isWithheld: Boolean(m?.is_withheld),
          note: m?.note ?? null,
          // Record keyed by the component key, e.g. { WRITTEN: 40, MCQ: 25 }.
          components: Array.isArray(m?.components)
            ? Object.fromEntries((m!.components as Array<{ component: string; value: number | null }>).map((c) => [c.component, c.value]))
            : null,
          entered: Boolean(m),
        };
      }),
    };
  }

  /* ================= save / submit ================= */

  private async assertEditable(madrasaId: number, examId: number, classId: number, bookId: number) {
    const master = await this.results.findResultMaster(madrasaId, examId, classId);
    if (!master) return null;
    const submission = await this.workflowRepository.findMarkSubmission(master.id, bookId);
    const reason = lockReasonFor(master.status, deriveSubmissionStatus(submission, 0));
    if (reason) throw marksLocked(reason);
    return master;
  }

  async save(actor: TeacherPortalActor, body: MarksSaveBody) {
    const { madrasaId } = actor;
    const { exam_id: examId, class_id: classId, book_id: bookId } = body;
    const access = await this.assertAccess(actor, examId, classId, bookId);
    const master = await this.assertEditable(madrasaId, examId, classId, bookId);

    const [roster, existing] = await Promise.all([
      this.results.findRequiredStudentsInClass(madrasaId, examId, classId, master?.id),
      master ? this.repository.findBookMarks(master.id, bookId) : Promise.resolve([]),
    ]);
    const allowed = new Set([...roster.map((s) => s.id), ...existing.map((m) => m.studentId)]);
    const existingByStudent = new Map(existing.map((m) => [m.studentId, m]));

    const seen = new Set<number>();
    const data: MarkRowDto[] = [];
    for (const row of body.rows) {
      if (!allowed.has(row.student_id)) {
        throw new BadRequestError(t({ bn: `শিক্ষার্থী আইডি ${row.student_id} এই পরীক্ষার তালিকায় নেই`, en: `Student ID ${row.student_id} is not on this exam's list` }));
      }
      if (seen.has(row.student_id)) {
        throw new BadRequestError(t({ bn: `শিক্ষার্থী আইডি ${row.student_id} একাধিকবার পাঠানো হয়েছে`, en: `Student ID ${row.student_id} was sent more than once` }));
      }
      seen.add(row.student_id);
      const before = existingByStudent.get(row.student_id);
      // A result hold set by the office is never changed (or cleared) from the portal.
      if (before?.isWithheld) continue;
      data.push({
        student_id: row.student_id,
        exam_id: examId,
        class_id: classId,
        book_id: bookId,
        mark: portalMarkValue(row),
        is_absent: Boolean(row.is_absent),
        is_exempted: Boolean(row.is_exempted),
        is_withheld: false,
        note: row.note === undefined ? before?.note ?? null : row.note,
        ...(row.components ? { components: componentList(row.components) } : {}),
      });
    }

    let saved: { result_master_id: number } | null = null;
    if (data.length) {
      const teacherActor: MarksActor = { kind: "teacher", teacherId: actor.teacherId };
      try {
        // userId 0: a teacher actor never reaches the users.id-based RBAC check.
        saved = await this.panel.saveMarks(madrasaId, 0, { result_master_id: master?.id, data }, teacherActor);
      } catch (err) {
        if (err instanceof ConflictError) throw marksLocked(err.message);
        throw err;
      }
    }

    await this.log(actor, "UPDATE", TEACHER_PORTAL_ACTIVITY.MARKS_SAVE, saved?.result_master_id ?? master?.id ?? null, access, {
      rows: data.length,
    });
    return this.buildSheet(actor, examId, classId, bookId, access);
  }

  async submit(actor: TeacherPortalActor, examId: number, classId: number, bookId: number) {
    const access = await this.assertAccess(actor, examId, classId, bookId);
    const master = await this.assertEditable(actor.madrasaId, examId, classId, bookId);
    if (!master) {
      throw new BadRequestError(t({ bn: "জমা দেওয়ার আগে নম্বর সংরক্ষণ করুন", en: "Save the marks before submitting" }));
    }
    try {
      await this.workflow.submitBook(actor.madrasaId, 0, master.id, bookId, { kind: "teacher", teacherId: actor.teacherId });
    } catch (err) {
      if (err instanceof ConflictError) throw marksLocked(err.message);
      throw err;
    }
    await this.log(actor, "SUBMIT", TEACHER_PORTAL_ACTIVITY.MARKS_SUBMIT, master.id, access, {});
    return this.buildSheet(actor, examId, classId, bookId, access);
  }

  private async log(
    actor: TeacherPortalActor,
    action: string,
    entity: string,
    resultMasterId: number | null,
    access: Awaited<ReturnType<TeacherPortalMarksService["assertAccess"]>>,
    extra: Record<string, unknown>,
  ) {
    try {
      await this.repository.logPortalActivity({
        madrasaId: actor.madrasaId,
        action,
        entity,
        entityId: resultMasterId,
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
      logger.error("Teacher portal marks activity log failed", { entity, err });
    }
  }
}

export const teacherPortalMarksService = new TeacherPortalMarksService();
