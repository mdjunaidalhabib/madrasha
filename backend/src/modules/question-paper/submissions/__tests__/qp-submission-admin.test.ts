import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../notifications/notification.service", () => ({ notificationService: { send: vi.fn() } }));
vi.mock("../../../super-admin/platform-settings.service", () => ({ platformSettingsService: { resolveStorageCredentials: vi.fn() } }));
vi.mock("../../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));

import { QpSubmissionService } from "../qp-submission.service";
import { parseMultipartBody } from "../../../../shared/middleware/multipart.middleware";
import { detectAllowedFile } from "../../../../shared/storage/private-files";

const detail = (status: string, over: Record<string, unknown> = {}) => ({
  id: 11,
  madrasaId: 2,
  examId: 1,
  classId: 5,
  bookId: 3,
  teacherId: 9,
  status,
  files: [],
  note: null,
  submittedAt: new Date("2026-12-20T00:00:00Z"),
  reviewedById: null,
  reviewedAt: null,
  reviewComment: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  exam: { id: 1, name: "বার্ষিক", questionPaperDeadline: null },
  class: { id: 5, nameBn: "নাহবেমীর", name: null, madrasaClasses: [], division: null },
  book: { id: 3, nameBn: "আরবি", name: null },
  teacher: { id: 9, nameBn: "আব্দুল্লাহ", image: null, phone: "01700000000" },
  ...over,
});

function deps(status: string) {
  const repository = {
    findDetail: vi.fn(async () => detail(status)),
    transition: vi.fn(async () => true),
    userNames: vi.fn(async () => new Map([[4, "অফিস"]])),
  };
  const log = vi.fn(async () => undefined);
  const service = new QpSubmissionService(repository as any, {} as any, () => new Date("2026-12-23T00:00:00Z"), log as any, vi.fn());
  return { service, repository, log };
}

beforeEach(() => vi.clearAllMocks());

describe("admin review transitions", () => {
  it("approves only from SUBMITTED", async () => {
    const ok = deps("SUBMITTED");
    await ok.service.approve(2, 4, 11, " ভালো ");
    expect(ok.repository.transition).toHaveBeenCalledWith(2, 11, ["SUBMITTED"], expect.objectContaining({ status: "APPROVED", reviewedById: 4, reviewComment: "ভালো" }));
    expect(ok.log).toHaveBeenCalledWith(expect.objectContaining({ entity: "question-paper-submissions/approve", user_id: 4, entity_id: 11 }));

    for (const status of ["DRAFT", "APPROVED", "RETURNED"]) {
      const bad = deps(status);
      await expect(bad.service.approve(2, 4, 11)).rejects.toMatchObject({ statusCode: 409 });
      expect(bad.repository.transition).not.toHaveBeenCalled();
    }
  });

  it("returns from SUBMITTED or APPROVED, never from DRAFT/RETURNED", async () => {
    for (const status of ["SUBMITTED", "APPROVED"]) {
      const ok = deps(status);
      await ok.service.returnForChanges(2, 4, 11, "প্রশ্ন ৩ ঠিক করুন");
      expect(ok.repository.transition).toHaveBeenCalledWith(2, 11, ["SUBMITTED", "APPROVED"], expect.objectContaining({ status: "RETURNED", reviewComment: "প্রশ্ন ৩ ঠিক করুন" }));
    }
    for (const status of ["DRAFT", "RETURNED"]) {
      const bad = deps(status);
      await expect(bad.service.returnForChanges(2, 4, 11, "x")).rejects.toMatchObject({ statusCode: 409 });
    }
  });

  it("return requires a comment", async () => {
    const { service, repository } = deps("SUBMITTED");
    await expect(service.returnForChanges(2, 4, 11, "   ")).rejects.toMatchObject({ statusCode: 400 });
    expect(repository.transition).not.toHaveBeenCalled();
  });

  it("a concurrent status change is reported as a conflict", async () => {
    const { service, repository } = deps("SUBMITTED");
    repository.transition.mockResolvedValueOnce(false);
    await expect(service.approve(2, 4, 11)).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("file checks", () => {
  it("multipart parser splits fields and files (UTF-8 names)", () => {
    const b = "XyZ";
    const body = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="exam_id"\r\n\r\n1\r\n`),
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="files"; filename="প্রশ্ন.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
      Buffer.from("%PDF-1.7\r\nbody"),
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    const parsed = parseMultipartBody(body, b);
    expect(parsed.fields).toEqual({ exam_id: "1" });
    expect(parsed.files).toHaveLength(1);
    expect(parsed.files[0]).toMatchObject({ fieldname: "files", originalname: "প্রশ্ন.pdf", size: 14 });
    expect(parsed.files[0].buffer.toString()).toBe("%PDF-1.7\r\nbody");
  });

  it("magic bytes must match the extension", () => {
    expect(detectAllowedFile("a.pdf", Buffer.from("%PDF-1.4"))?.mime).toBe("application/pdf");
    expect(detectAllowedFile("a.jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe("image/jpeg");
    expect(detectAllowedFile("a.docx", Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("word/document.xml")]))?.ext).toBe("docx");
    expect(detectAllowedFile("a.docx", Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0]))).toBeNull(); // plain zip
    expect(detectAllowedFile("a.pdf", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBeNull();
    expect(detectAllowedFile("a.svg", Buffer.from("<svg"))).toBeNull();
  });
});
