import { describe, expect, it } from "vitest";
import { isDonorIdCardExport } from "../report.routes";

describe("দাতা সদস্য আইডি কার্ড PDF export permission", () => {
  it("only the donor ID card on the documents page gets the donor_member.read path", () => {
    expect(isDonorIdCardExport({ reports_page: "documents", report_key: "donor-member-id-cards" })).toBe(true);
    expect(isDonorIdCardExport({ reports_page: "documents", report_key: "student-id-cards" })).toBe(false);
    expect(isDonorIdCardExport({ reports_page: "student", report_key: "donor-member-id-cards" })).toBe(false);
    expect(isDonorIdCardExport(undefined)).toBe(false);
  });
});
