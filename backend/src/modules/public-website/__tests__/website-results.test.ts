import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  resultMaster: { findMany: vi.fn() },
  resultSummary: { findMany: vi.fn(), findUnique: vi.fn() },
}));
const gate = vi.hoisted(() => vi.fn(async () => 7));
const guardianRepo = vi.hoisted(() => ({ findResultSummaryDetail: vi.fn(), findMarksForResult: vi.fn() }));

vi.mock("../../../shared/database/prisma", () => ({ prisma: db }));
vi.mock("../website.service", () => ({ websiteService: { resolvePublicResultsMadrasa: gate } }));
vi.mock("../../guardian/guardian.repository", () => ({ guardianRepository: guardianRepo }));
vi.mock("../../ResultPanel/result-panel.repository", () => ({
  resultPanelRepository: {
    findActiveSubjectsForClass: vi.fn(async () => [{ book: { id: 1 }, fullMark: 100, passMark: null }]),
  },
}));
vi.mock("../../ResultPanel/result-grading-config", () => ({
  MadrasaGradingConfig: class { failMarkForClass = async () => 33; },
}));

import { websiteResultsService } from "../website-results.service";

const div = (id: number, name: string, sortOrder: number) => ({ id, nameBn: name, name, madrasaDivisions: [{ nameBn: null, sortOrder }] });
const cls = (name: string, sortOrder: number, division: ReturnType<typeof div>) => ({
  nameBn: name, name, madrasaClasses: [{ nameBn: null, sortOrder }], division,
});

beforeEach(() => vi.clearAllMocks());

describe("public result class list", () => {
  it("groups published classes under their division, both in madrasa serial order", async () => {
    const kitab = div(2, "কিতাব বিভাগ", 2);
    const hifz = div(1, "হিফজ বিভাগ", 1);
    db.resultMaster.findMany.mockResolvedValue([
      { classId: 30, class: cls("কাফিয়া", 3, kitab) },
      { classId: 10, class: cls("মিজান", 1, kitab) },
      { classId: 5, class: cls("হিফজ", 1, hifz) },
    ]);
    const list = await websiteResultsService.listClasses("demo");
    expect(gate).toHaveBeenCalledWith("demo");
    expect(db.resultMaster.findMany.mock.calls[0][0].where).toMatchObject({ madrasaId: 7, status: "PUBLISHED", deletedAt: null });
    expect(list).toEqual([
      { id: 1, name: "হিফজ বিভাগ", classes: [{ id: 5, name: "হিফজ" }] },
      { id: 2, name: "কিতাব বিভাগ", classes: [{ id: 10, name: "মিজান" }, { id: 30, name: "কাফিয়া" }] },
    ]);
  });
});

describe("public result search", () => {
  it("rejects a missing or non-numeric registration number before touching the database", async () => {
    await expect(websiteResultsService.search("demo", { class_id: 10, registration_no: "abc" })).rejects.toThrow();
    expect(db.resultSummary.findMany).not.toHaveBeenCalled();
  });

  it("gives a clear not-found error when nothing is published for that number", async () => {
    db.resultSummary.findMany.mockResolvedValue([]);
    await expect(websiteResultsService.search("demo", { class_id: 10, registration_no: "১০০১" })).rejects.toThrow(/রেজিস্ট্রেশন|registration/);
    expect(db.resultSummary.findMany.mock.calls[0][0].where).toEqual({
      student: { registrationNo: 1001, madrasaId: 7 },
      resultMaster: { madrasaId: 7, status: "PUBLISHED", deletedAt: null, exam: { deletedAt: null }, classId: 10 },
    });
  });

  it("shows the newest published exam's marksheet, lists the others, and never returns DOB", async () => {
    db.resultSummary.findMany.mockResolvedValue([
      { studentId: 50, resultMasterId: 11, resultMaster: { publishedAt: new Date("2026-06-01"), createdAt: new Date(), exam: { name: "অর্ধবার্ষিক", year: "2026" } } },
      { studentId: 50, resultMasterId: 12, resultMaster: { publishedAt: new Date("2026-12-01"), createdAt: new Date(), exam: { name: "বার্ষিক", year: "2026" } } },
    ]);
    db.resultSummary.findUnique.mockResolvedValue({ gpa: null, placeNo: 2 });
    guardianRepo.findResultSummaryDetail.mockResolvedValue({
      roll: 4, total: 180, average: 90, generalGrade: "A+", madrasaGrade: "মুমতাজ", status: "PASS", rankNo: 2,
      resultMaster: { exam: { name: "বার্ষিক", year: "2026" }, class: { nameBn: "মিজান", name: "মিজান", madrasaClasses: [] } },
      student: { nameBn: "আব্দুল্লাহ", roll: 9, registrationNo: 1001, fatherName: "আব্দুর রহমান", dob: new Date("2015-01-01") },
    });
    guardianRepo.findMarksForResult.mockResolvedValue([
      { bookId: 1, isAbsent: false, mark: 95, book: { nameBn: "কুরআন", name: null } },
      { bookId: 2, isAbsent: true, mark: 0, book: { nameBn: "হাদীস", name: null } },
    ]);
    const res = await websiteResultsService.search("demo", { class_id: "10", registration_no: "1001" });
    expect(guardianRepo.findResultSummaryDetail).toHaveBeenCalledWith(7, 50, 12);
    expect(res.resultMasterId).toBe(12);
    expect(res.exams.map((e) => e.resultMasterId)).toEqual([12, 11]);
    expect(res).not.toHaveProperty("dob");
    expect(res).toMatchObject({ studentName: "আব্দুল্লাহ", roll: 4, placeNo: 2, madrasaGrade: "মুমতাজ" });
    expect(res.subjects).toEqual([
      { bookId: 1, subjectName: "কুরআন", mark: 95, isAbsent: false, fullMarks: 100, passMark: 33 },
      { bookId: 2, subjectName: "হাদীস", mark: null, isAbsent: true, fullMarks: null, passMark: 33 },
    ]);

    await websiteResultsService.search("demo", { class_id: 10, registration_no: 1001, result_master_id: 11 });
    expect(guardianRepo.findResultSummaryDetail).toHaveBeenLastCalledWith(7, 50, 11);
  });
});
