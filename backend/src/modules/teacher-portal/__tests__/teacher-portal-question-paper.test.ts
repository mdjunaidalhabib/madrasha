import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../shared/subscription/subscription-state", () => ({ getSubscriptionState: vi.fn(async () => "ACTIVE") }));
vi.mock("../../classPanal/class-panel.service", () => ({ classPanelService: { listDivisions: vi.fn() } }));
vi.mock("../../ExamPanel/exam-scope", () => ({ assertExamCoversClass: vi.fn(async () => undefined) }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));
vi.mock("../../super-admin/platform-settings.service", () => ({ platformSettingsService: { resolveStorageCredentials: vi.fn() } }));

import { TeacherPortalQuestionPaperService } from "../teacher-portal-question-paper.service";
import { QpSubmissionStorage } from "../../question-paper/submissions/qp-submission.storage";
import type { MemoryFile } from "../../../shared/middleware/multipart.middleware";

const actor = { teacherId: 9, madrasaId: 2, name: "আব্দুল্লাহ" };
const PDF = Buffer.from("%PDF-1.7\n...");
const file = (name: string, buffer: Buffer = PDF, size = buffer.length): MemoryFile => ({ fieldname: "files", originalname: name, mimetype: "application/pdf", buffer, size });

const access = {
  exam: { id: 1, name: "বার্ষিক", year: "2026", isActive: true, questionPaperDeadline: new Date("2026-12-30T00:00:00Z") },
  cls: { id: 5, nameBn: "নাহবেমীর", name: null, madrasaClasses: [], divisionId: 1, division: null },
  subject: { isMiyari: false, fullMark: 100, passMark: null, isOptional: false, book: { id: 3, nameBn: "আরবি", name: null } },
};

const submission = (over: Record<string, unknown> = {}) => ({
  id: 11,
  madrasaId: 2,
  examId: 1,
  classId: 5,
  bookId: 3,
  teacherId: 9,
  status: "DRAFT",
  files: [] as unknown[],
  note: null,
  submittedAt: null,
  reviewedById: null,
  reviewedAt: null,
  reviewComment: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

function deps(over: { assigned?: boolean; existing?: any; detail?: any; targets?: any[]; rows?: any[] } = {}) {
  const repository = {
    findAssignment: vi.fn(async () => (over.assigned === false ? null : { id: 1 })),
    logPortalActivity: vi.fn(),
  };
  let current = over.existing ?? null;
  const submissions = {
    findOne: vi.fn(async () => current),
    findForTeacher: vi.fn(async () => over.rows ?? []),
    findDetail: vi.fn(async () => over.detail ?? current),
    ensure: vi.fn(async () => (current = submission())),
    mutate: vi.fn(async (_m: number, _id: number, fn: (row: any) => any) => {
      const data = fn(current);
      current = { ...current, ...data };
      return current;
    }),
  };
  const marks = {
    examBookTargets: vi.fn(async () => over.targets ?? []),
    assertAccess: vi.fn(async () => access),
  };
  const r2 = { putPrivateObject: vi.fn(async () => undefined), getObject: vi.fn(async () => ({ body: PDF, contentType: "application/pdf" })), deleteObject: vi.fn(async () => true) };
  const storage = new QpSubmissionStorage(r2 as any, async () => ({ accountId: "a", accessKeyId: "b", secretAccessKey: "c", bucket: "d", publicUrl: "https://x" }));
  const service = new TeacherPortalQuestionPaperService(repository as any, submissions as any, marks as any, storage, () => new Date("2026-12-23T00:00:00Z"));
  return { service, repository, submissions, marks, r2 };
}

beforeEach(() => vi.clearAllMocks());

describe("question paper tasks", () => {
  it("are built from the assignment-derived targets only", async () => {
    const target = {
      exam: { id: 1, name: "বার্ষিক", questionPaperDeadline: new Date("2026-12-20T00:00:00Z") },
      assignment: { classId: 5, bookId: 3, class: access.cls, book: { nameBn: "আরবি", name: null } },
      subject: access.subject,
    };
    const { service } = deps({ targets: [target], rows: [submission({ classId: 99 })] });
    const tasks = await service.tasks(actor);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ examId: 1, classId: 5, bookId: 3, status: "NOT_STARTED", overdue: true, editable: true, submissionId: null, fileCount: 0 });
  });

  it("no assignment → no tasks", async () => {
    const { service } = deps({ targets: [] });
    expect(await service.tasks(actor)).toEqual([]);
  });

  it("sheet/upload/submit refuse an unassigned class+book (403 TEACHER_NOT_ASSIGNED)", async () => {
    const { service, r2 } = deps({ assigned: false });
    const notAssigned = { statusCode: 403, details: { code: "TEACHER_NOT_ASSIGNED" } };
    await expect(service.sheet(actor, 1, 5, 3)).rejects.toMatchObject(notAssigned);
    await expect(service.upload(actor, 1, 5, 3, [file("q.pdf")])).rejects.toMatchObject(notAssigned);
    await expect(service.submit(actor, 1, 5, 3)).rejects.toMatchObject(notAssigned);
    expect(r2.putPrivateObject).not.toHaveBeenCalled();
  });
});

describe("question paper upload", () => {
  it("stores a valid PDF privately and never returns the storage key", async () => {
    const { service, r2, submissions } = deps();
    const sheet = await service.upload(actor, 1, 5, 3, [file("প্রশ্ন.pdf")]);
    expect(submissions.ensure).toHaveBeenCalled();
    expect(r2.putPrivateObject).toHaveBeenCalledTimes(1);
    const key = (r2.putPrivateObject.mock.calls[0] as any[])[1] as string;
    expect(key).toMatch(/^private\/madrasa-2\/question-papers\/[0-9a-f-]{36}\.pdf$/);
    expect(sheet.files).toHaveLength(1);
    expect(sheet.files[0]).toMatchObject({ name: "প্রশ্ন.pdf", mime: "application/pdf" });
    expect(JSON.stringify(sheet)).not.toContain("private/");
  });

  it("rejects a wrong type (extension or disguised content)", async () => {
    const { service, r2 } = deps();
    await expect(service.upload(actor, 1, 5, 3, [file("virus.exe")])).rejects.toMatchObject({ statusCode: 400, details: { code: "QP_FILE_TYPE" } });
    await expect(service.upload(actor, 1, 5, 3, [file("fake.pdf", Buffer.from("MZ not a pdf"))])).rejects.toMatchObject({ details: { code: "QP_FILE_TYPE" } });
    await expect(service.upload(actor, 1, 5, 3, [file("photo.png", PDF)])).rejects.toMatchObject({ details: { code: "QP_FILE_TYPE" } });
    expect(r2.putPrivateObject).not.toHaveBeenCalled();
  });

  it("rejects a file over 10 MB", async () => {
    const { service, r2 } = deps();
    const big = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]);
    await expect(service.upload(actor, 1, 5, 3, [file("big.pdf", big)])).rejects.toMatchObject({ statusCode: 413, details: { code: "QP_FILE_TOO_LARGE" } });
    expect(r2.putPrivateObject).not.toHaveBeenCalled();
  });

  it("rejects more than 10 files in a submission", async () => {
    const files = Array.from({ length: 10 }, (_, i) => ({ id: `f${i}`, key: `k${i}`, name: "a.pdf", size: 1, mime: "application/pdf", uploadedAt: "" }));
    const { service } = deps({ existing: submission({ files }) });
    await expect(service.upload(actor, 1, 5, 3, [file("q.pdf")])).rejects.toMatchObject({ details: { code: "QP_TOO_MANY_FILES" } });
  });

  it("refuses when the submission is locked (SUBMITTED / APPROVED) with 409 QP_LOCKED", async () => {
    for (const status of ["SUBMITTED", "APPROVED"]) {
      const { service, r2 } = deps({ existing: submission({ status }) });
      await expect(service.upload(actor, 1, 5, 3, [file("q.pdf")])).rejects.toMatchObject({ statusCode: 409, details: { code: "QP_LOCKED" } });
      await expect(service.saveNote(actor, 1, 5, 3, "x")).rejects.toMatchObject({ details: { code: "QP_LOCKED" } });
      expect(r2.putPrivateObject).not.toHaveBeenCalled();
    }
  });

  it("a RETURNED submission is editable again", async () => {
    const { service, r2 } = deps({ existing: submission({ status: "RETURNED", reviewComment: "ঠিক করুন" }) });
    const sheet = await service.upload(actor, 1, 5, 3, [file("q.pdf")]);
    expect(r2.putPrivateObject).toHaveBeenCalled();
    expect(sheet).toMatchObject({ status: "RETURNED", reviewComment: "ঠিক করুন", editable: true });
  });
});

describe("question paper submit", () => {
  it("requires at least one file", async () => {
    const empty = deps({ existing: submission({ files: [] }) });
    await expect(empty.service.submit(actor, 1, 5, 3)).rejects.toMatchObject({ statusCode: 400, details: { code: "QP_NO_FILES" } });
    const none = deps({ existing: null });
    await expect(none.service.submit(actor, 1, 5, 3)).rejects.toMatchObject({ details: { code: "QP_NO_FILES" } });
  });

  it("moves to SUBMITTED, clears the last review comment and logs the portal activity", async () => {
    const files = [{ id: "f1", key: "private/madrasa-2/question-papers/x.pdf", name: "a.pdf", size: 1, mime: "application/pdf", uploadedAt: "" }];
    const { service, repository } = deps({ existing: submission({ status: "RETURNED", files, reviewComment: "ঠিক করুন" }) });
    const sheet = await service.submit(actor, 1, 5, 3);
    expect(sheet).toMatchObject({ status: "SUBMITTED", reviewComment: null, editable: false });
    expect(repository.logPortalActivity).toHaveBeenCalledWith(expect.objectContaining({ entity: "teacher-portal/question-paper/submit", entityId: 11 }));
  });
});

describe("question paper download / delete", () => {
  const files = [{ id: "f1", key: "private/madrasa-2/question-papers/0b0b0b0b-1111-2222-3333-444444444444.pdf", name: "a.pdf", size: 1, mime: "application/pdf", uploadedAt: "" }];

  it("refuses another teacher's submission", async () => {
    const { service, r2 } = deps({ detail: { ...submission({ files }), teacherId: 77 } });
    await expect(service.download(actor, 11, "f1")).rejects.toMatchObject({ statusCode: 404 });
    expect(r2.getObject).not.toHaveBeenCalled();
  });

  it("streams my own file", async () => {
    const { service, r2 } = deps({ detail: submission({ files }) });
    const out = await service.download(actor, 11, "f1");
    expect(out).toMatchObject({ name: "a.pdf", mime: "application/pdf" });
    expect(r2.getObject).toHaveBeenCalledWith(expect.anything(), files[0].key);
  });

  it("deleting a file removes only that exact key (production only)", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@db.example.com:5432/app");
    vi.stubEnv("IMAGE_CLEANUP_DISABLED", "");
    const { service, r2 } = deps({ existing: submission({ files }) });
    const sheet = await service.deleteFile(actor, 11, "f1");
    expect(sheet.files).toEqual([]);
    expect(r2.deleteObject).toHaveBeenCalledTimes(1);
    expect(r2.deleteObject).toHaveBeenCalledWith(expect.anything(), files[0].key);
    vi.unstubAllEnvs();
  });

  it("never deletes from the shared bucket outside production", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const { service, r2 } = deps({ existing: submission({ files }) });
    await service.deleteFile(actor, 11, "f1");
    expect(r2.deleteObject).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});
