import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/subscription/subscription-state", () => ({ getSubscriptionState: vi.fn(async () => "ACTIVE") }));
vi.mock("../../classPanal/class-panel.service", () => ({ classPanelService: { listDivisions: vi.fn() } }));
vi.mock("../../ExamPanel/exam-scope", () => ({ assertExamCoversClass: vi.fn(async () => undefined) }));
vi.mock("../../../shared/utils/rbac.util", () => ({
  hasFullMarksAuthority: vi.fn(async () => true),
  hasExamDepartmentAuthority: vi.fn(async () => true),
}));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));

import { TeacherPortalMarksService, deriveSubmissionStatus, portalMarkValue } from "../teacher-portal-marks.service";
import { ResultPanelService } from "../../ResultPanel/result-panel.service";
import { ResultWorkflowService } from "../../ResultPanel/result-workflow.service";
import { resultPanelRepository } from "../../ResultPanel/result-panel.repository";
import { hasFullMarksAuthority } from "../../../shared/utils/rbac.util";
import { logActivity } from "../../../shared/utils/activity.util";
import { ConflictError } from "../../../shared/errors";

const actor = { teacherId: 9, madrasaId: 2, name: "আব্দুল্লাহ" };
const subject = { isMiyari: false, fullMark: 100, passMark: null, isOptional: false, book: { id: 3, nameBn: "আরবি", name: null } };

function deps(over: { assigned?: boolean; master?: any; submission?: any } = {}) {
  const repository = {
    findAssignment: vi.fn(async () => (over.assigned === false ? null : { id: 1 })),
    findAssignments: vi.fn(async () => []),
    findExam: vi.fn(async () => ({ id: 1, name: "বার্ষিক", year: "2026", isActive: true })),
    findClass: vi.fn(async () => ({ id: 5, nameBn: "নাহবেমীর", name: null, madrasaClasses: [], divisionId: 1, division: null })),
    findBookMarks: vi.fn(async () => []),
    logPortalActivity: vi.fn(),
  };
  const results = {
    findActiveSubjectsForClass: vi.fn(async () => [subject]),
    findResultMaster: vi.fn(async () => over.master ?? null),
    findRequiredStudentsInClass: vi.fn(async () => [{ id: 100, nameBn: "ছাত্র", roll: 1 }]),
  };
  const panel = { saveMarks: vi.fn(async () => ({ result_master_id: 7 })), getMarks: vi.fn() };
  const workflowRepository = { findMarkSubmission: vi.fn(async () => over.submission ?? null) };
  const workflow = { submitBook: vi.fn(async () => ({})) };
  const service = new TeacherPortalMarksService(repository as any, results as any, panel as any, workflowRepository as any, workflow as any, {} as any);
  vi.spyOn(service as any, "buildSheet").mockResolvedValue({ ok: true });
  return { service, repository, results, panel, workflowRepository, workflow };
}

beforeEach(() => vi.clearAllMocks());

describe("teacher portal marks - assignment enforcement", () => {
  it("refuses sheet/save/submit for a class+book the teacher is not assigned to", async () => {
    const { service, panel, workflow } = deps({ assigned: false });
    const notAssigned = { statusCode: 403, details: { code: "TEACHER_NOT_ASSIGNED" } };
    await expect(service.sheet(actor, 1, 5, 3)).rejects.toMatchObject(notAssigned);
    await expect(service.save(actor, { exam_id: 1, class_id: 5, book_id: 3, rows: [{ student_id: 100, mark: 50 }] })).rejects.toMatchObject(notAssigned);
    await expect(service.submit(actor, 1, 5, 3)).rejects.toMatchObject(notAssigned);
    expect(panel.saveMarks).not.toHaveBeenCalled();
    expect(workflow.submitBook).not.toHaveBeenCalled();
  });

  it("looks the assignment up for the authenticated teacher, class and book", async () => {
    const { service, repository } = deps();
    await service.sheet(actor, 1, 5, 3);
    expect(repository.findAssignment).toHaveBeenCalledWith(2, 9, 5, 3);
  });

  it("rejects students outside the exam roster", async () => {
    const { service, panel } = deps();
    await expect(service.save(actor, { exam_id: 1, class_id: 5, book_id: 3, rows: [{ student_id: 999, mark: 50 }] })).rejects.toMatchObject({ statusCode: 400 });
    expect(panel.saveMarks).not.toHaveBeenCalled();
  });
});

describe("teacher portal marks - locks", () => {
  it("returns MARKS_LOCKED for submitted/verified books and published results", async () => {
    for (const setup of [
      { master: { id: 7, status: "DRAFT" }, submission: { status: "SUBMITTED", comment: null, submittedAt: new Date() } },
      { master: { id: 7, status: "DRAFT" }, submission: { status: "VERIFIED", comment: null, submittedAt: new Date() } },
      { master: { id: 7, status: "PUBLISHED" }, submission: null },
    ]) {
      const { service, panel, workflow } = deps(setup);
      await expect(service.save(actor, { exam_id: 1, class_id: 5, book_id: 3, rows: [{ student_id: 100, mark: 50 }] })).rejects.toMatchObject({ statusCode: 409, details: { code: "MARKS_LOCKED" } });
      await expect(service.submit(actor, 1, 5, 3)).rejects.toMatchObject({ statusCode: 409, details: { code: "MARKS_LOCKED" } });
      expect(panel.saveMarks).not.toHaveBeenCalled();
      expect(workflow.submitBook).not.toHaveBeenCalled();
    }
  });

  it("saves with a teacher actor (never a users.id) and logs a teacher row", async () => {
    const { service, panel, repository } = deps({ master: { id: 7, status: "DRAFT" } });
    await service.save(actor, { exam_id: 1, class_id: 5, book_id: 3, rows: [{ student_id: 100, mark: null, is_absent: true }] });
    const [madrasaId, userId, body, teacherActor] = panel.saveMarks.mock.calls[0] as any[];
    expect(madrasaId).toBe(2);
    expect(userId).toBe(0);
    expect(teacherActor).toEqual({ kind: "teacher", teacherId: 9 });
    expect(body.data[0]).toMatchObject({ student_id: 100, exam_id: 1, class_id: 5, book_id: 3, mark: 0, is_absent: true });
    expect(repository.logPortalActivity).toHaveBeenCalledWith(expect.objectContaining({
      entity: "teacher-portal/marks/save",
      details: expect.objectContaining({ teacherId: 9, teacherName: "আব্দুল্লাহ" }),
    }));
  });

  it("maps a lock raised inside saveMarks to MARKS_LOCKED", async () => {
    const { service, panel } = deps({ master: { id: 7, status: "DRAFT" } });
    panel.saveMarks.mockRejectedValueOnce(new ConflictError("locked"));
    await expect(service.save(actor, { exam_id: 1, class_id: 5, book_id: 3, rows: [{ student_id: 100, mark: 40 }] })).rejects.toMatchObject({ details: { code: "MARKS_LOCKED" } });
  });

  it("submits with the teacher actor and allows resubmitting after a reject", async () => {
    const { service, workflow } = deps({ master: { id: 7, status: "PROCESSING" }, submission: { status: "DRAFT", comment: "ভুল আছে", submittedAt: new Date() } });
    await service.submit(actor, 1, 5, 3);
    expect(workflow.submitBook).toHaveBeenCalledWith(2, 0, 7, 3, { kind: "teacher", teacherId: 9 });
  });
});

describe("teacher portal marks - helpers", () => {
  it("derives the portal status from MarkSubmission", () => {
    expect(deriveSubmissionStatus(null, 0)).toBe("NOT_STARTED");
    expect(deriveSubmissionStatus(null, 3)).toBe("DRAFT");
    expect(deriveSubmissionStatus({ status: "DRAFT", comment: "কারণ", submittedAt: new Date() }, 3)).toBe("REJECTED");
    expect(deriveSubmissionStatus({ status: "SUBMITTED", comment: null, submittedAt: new Date() }, 3)).toBe("SUBMITTED");
  });
  it("never turns an absent/component row into a delete", () => {
    expect(portalMarkValue({ mark: null, is_absent: true })).toBe(0);
    expect(portalMarkValue({ mark: null, components: { WRITTEN: 30 } })).toBe(0);
    expect(portalMarkValue({ mark: null })).toBeNull();
    expect(portalMarkValue({ mark: 45 })).toBe(45);
  });
});

describe("ResultPanelService.saveMarks actor", () => {
  const repo = () => ({
    findResultMasterById: vi.fn(async () => ({ id: 7, examId: 1, classId: 5, status: "DRAFT" })),
    findActiveSubjectsForClass: vi.fn(async () => [subject]),
    findMarkSubmissionsForBooks: vi.fn(async () => [{ bookId: 3, status: "SUBMITTED" }]),
    findMarkComponentConfigsForBooks: vi.fn(async () => []),
    upsertMarksWithComponentsInTransaction: vi.fn(),
    deleteMarksInTransaction: vi.fn(),
    revertMarkSubmissionsToDraft: vi.fn(),
  });
  const body = { result_master_id: 7, data: [{ student_id: 100, exam_id: 1, class_id: 5, book_id: 3, mark: 40 }] };

  it("a teacher actor never gets the full-marks-authority bypass", async () => {
    const r = repo();
    await expect(new ResultPanelService(r as any).saveMarks(2, 0, body, { kind: "teacher", teacherId: 9 })).rejects.toBeInstanceOf(ConflictError);
    expect(hasFullMarksAuthority).not.toHaveBeenCalled();
    expect(r.upsertMarksWithComponentsInTransaction).not.toHaveBeenCalled();
    expect(r.revertMarkSubmissionsToDraft).not.toHaveBeenCalled();
  });

  it("admin callers keep the existing bypass behaviour", async () => {
    const r = repo();
    await new ResultPanelService(r as any).saveMarks(2, 11, body);
    expect(hasFullMarksAuthority).toHaveBeenCalledWith(11);
    expect(r.upsertMarksWithComponentsInTransaction).toHaveBeenCalled();
    expect(r.revertMarkSubmissionsToDraft).toHaveBeenCalledWith(7, [3]);
  });
});

describe("ResultWorkflowService.submitBook actor", () => {
  it("records submittedByTeacherId (submittedBy null) and skips the admin activity row", async () => {
    vi.spyOn(resultPanelRepository, "findActiveSubjectsForClass").mockResolvedValue([subject] as any);
    const wr = {
      findResultMaster: vi.fn(async () => ({ id: 7, examId: 1, classId: 5, status: "DRAFT" })),
      findMarkSubmission: vi.fn(async () => null),
      findStudentsMissingMarkForBook: vi.fn(async () => []),
      upsertMarkSubmissionSubmitted: vi.fn(),
      upsertMarkSubmissionSubmittedByTeacher: vi.fn(),
    };
    await new ResultWorkflowService(wr as any).submitBook(2, 0, 7, 3, { kind: "teacher", teacherId: 9 });
    expect(wr.upsertMarkSubmissionSubmittedByTeacher).toHaveBeenCalledWith(2, 7, 3, 9);
    expect(wr.upsertMarkSubmissionSubmitted).not.toHaveBeenCalled();
    expect(logActivity).not.toHaveBeenCalled();

    wr.findStudentsMissingMarkForBook.mockResolvedValueOnce([{ id: 100, nameBn: "ছাত্র", roll: 1 }] as any);
    await expect(new ResultWorkflowService(wr as any).submitBook(2, 0, 7, 3, { kind: "teacher", teacherId: 9 })).rejects.toMatchObject({ statusCode: 400 });
  });
});
