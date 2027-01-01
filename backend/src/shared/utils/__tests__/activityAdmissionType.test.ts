import { describe, expect, it } from "vitest";
import { fillAdmissionType } from "../activityAdmissionType";

const at = new Date("2026-12-31T06:21:06Z");
const student = (over = {}) => ({
  id: 8, nameBn: "হাসান", registrationNo: 1354, admissionType: "RE_ADMISSION",
  createdAt: new Date("2026-12-31T06:20:30Z"), reviewedAt: at, ...over,
});
const run = (entity: string, details: string, s = student(), o: { at?: Date; changes?: number; submits?: number } = {}) =>
  fillAdmissionType(
    { id: 1, entity, entity_id: 8, details, created_at: o.at ?? at },
    new Map([[8, s]]), new Map([[1354, s]]), new Map([[8, o.changes ?? 0]]), new Map([[8, o.submits ?? 1]]),
  );
const APPROVE = "নাম: হাসান, শ্রেণি: তৃতীয় — মুহতামিম কর্তৃক ভর্তি অনুমোদন করা হয়েছে (রোল: 4)";
const SUBMIT = "নাম: হাসান, শ্রেণি: তৃতীয় — নতুন শিক্ষার্থী ভর্তির আবেদন জমা দেওয়া হয়েছে";

describe("fillAdmissionType", () => {
  it("adds the type to an old approval row", () => {
    expect(run("students/approve", APPROVE)).toBe(
      "নাম: হাসান, শ্রেণি: তৃতীয়, ভর্তির ধরন: পুরাতন (পুনঃভর্তি) — মুহতামিম কর্তৃক ভর্তি অনুমোদন করা হয়েছে (রোল: 4)",
    );
  });
  it("leaves a row from another year's review, or one that already says it", () => {
    expect(run("students/approve", APPROVE, student({ reviewedAt: new Date("2027-12-30") }))).toBeNull();
    expect(run("students/approve", "ভর্তির ধরন: নতুন — মুহতামিম কর্তৃক")).toBeNull();
  });
  it("submission rows use the type before a later switch and skip re-submissions", () => {
    expect(run("students/admission", SUBMIT)).toContain("ভর্তির ধরন: পুরাতন (পুনঃভর্তি) — শিক্ষার্থী ভর্তির");
    expect(run("students/admission", SUBMIT, student(), { changes: 1 })).toContain("ভর্তির ধরন: নতুন —");
    expect(run("students/admission", SUBMIT, student(), { submits: 2 })).toBeNull();
    expect(run("students/admission-type", "নাম: হাসান", student(), { changes: 1 })).toBe("নাম: হাসান\nভর্তির ধরন: নতুন → পুরাতন (পুনঃভর্তি)");
  });
  it("labels each matching student of a bulk approval", () => {
    const d = "শিরোনাম\n• শ্রেণি: তৃতীয় — 2 জন\n    1. হাসান (রোল: 4, রেজি: 1354)\n    2. অন্য (রোল: 5, রেজি: 99)";
    expect(run("students/admission/approve-bulk", d)).toBe(d.replace("রেজি: 1354)", "রেজি: 1354, পুরাতন (পুনঃভর্তি))"));
    expect(run("students/admission/approve-bulk", d, student({ nameBn: "বদলানো" }))).toBeNull();
  });
});
