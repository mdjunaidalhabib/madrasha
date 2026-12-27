import { describe, expect, it } from "vitest";
import { buildLeadWhere } from "../lead.service";
import { addActivitySchema, createLeadSchema, leadListQuerySchema, manualLeadSchema, updateLeadSchema } from "../lead.validation";

const valid = { name: "Demo Contact", phone: "01712345678", email: "demo@example.com", institution: "Demo School", institutionType: "school", consent: true };
describe("lead input validation", () => {
  it.each(["50", "200", "700", "2001", "9999999", "1-100", "1000+"])("accepts exact student counts and legacy bands: %s", (studentCount) => {
    expect(createLeadSchema.parse({ ...valid, studentCount }).studentCount).toBe(studentCount);
  });
  it.each(["0", "-1", "1.5", "10000000", "oops"])("rejects invalid exact student counts: %s", (studentCount) => {
    expect(createLeadSchema.safeParse({ ...valid, studentCount }).success).toBe(false);
  });
  it("keeps an optional district; an empty pick means none", () => {
    expect(createLeadSchema.parse({ ...valid, district: " ঢাকা " }).district).toBe("ঢাকা");
    expect(createLeadSchema.parse({ ...valid, district: "" }).district).toBeUndefined();
    expect(createLeadSchema.parse(valid).district).toBeUndefined();
    expect(createLeadSchema.safeParse({ ...valid, district: "x".repeat(61) }).success).toBe(false);
    expect(leadListQuerySchema.parse({ district: "সিলেট" }).district).toBe("সিলেট");
    expect(leadListQuerySchema.parse({ district: "" }).district).toBeUndefined();
  });
  it.each(["01712345678", "+880 1712-345678", "008801712345678", "০১৭১২৩৪৫৬৭৮"])("normalizes Bangladesh mobile format %s", (phone) => {
    expect(createLeadSchema.parse({ ...valid, phone }).phone).toBe("01712345678");
  });
  it.each(["01212345678", "017123", "017123456789", "01712345678<script>"])("rejects invalid phone %s", (phone) => {
    expect(createLeadSchema.safeParse({ ...valid, phone }).success).toBe(false);
  });
  it("keeps email optional on the public demo form but validates and normalizes one that is given", () => {
    expect(createLeadSchema.parse({ ...valid, email: "  Demo@Example.COM " }).email).toBe("demo@example.com");
    expect(createLeadSchema.parse({ ...valid, email: undefined }).email).toBeUndefined();
    expect(createLeadSchema.parse({ ...valid, email: "" }).email).toBeUndefined();
    expect(createLeadSchema.parse({ ...valid, email: null }).email).toBeUndefined();
    expect(createLeadSchema.safeParse({ ...valid, email: "not-an-email" }).success).toBe(false);
  });
  it("accepts the short form: only name, phone, institution and consent", () => {
    const short = { name: "আব্দুল্লাহ", phone: "+880 1712-345678", institution: "দারুল উলুম মাদরাসা", consent: true };
    const result = createLeadSchema.parse(short);
    expect(result).toMatchObject({ phone: "01712345678", institution: "দারুল উলুম মাদরাসা" });
    expect(result.institutionType).toBeUndefined();
    expect(result.studentCount).toBeUndefined();
    // Older cached pages may still send the removed fields.
    expect(createLeadSchema.parse({ ...short, institutionType: "", studentCount: "" }).institutionType).toBeUndefined();
    expect(createLeadSchema.parse({ ...short, institutionType: "school" }).institutionType).toBe("school");
    expect(createLeadSchema.safeParse({ ...short, institutionType: "bank" }).success).toBe(false);
  });
  it.each(["880 1712 345678", "8801712345678", "০১৭১২-৩৪৫৬৭৮", "+৮৮০১৭১২৩৪৫৬৭৮"])("normalizes more number styles: %s", (phone) => {
    expect(createLeadSchema.parse({ ...valid, phone }).phone).toBe("01712345678");
  });
  it("keeps email optional for hand-added leads", () => {
    const base = { name: "Demo Contact", phone: "01712345678", institution: "Demo School", institutionType: "school", source: "PHONE" };
    expect(manualLeadSchema.parse(base).email).toBeUndefined();
    expect(manualLeadSchema.parse({ ...base, email: "" }).email).toBeNull();
    expect(manualLeadSchema.parse({ ...base, email: "A@B.co" }).email).toBe("a@b.co");
    expect(manualLeadSchema.safeParse({ ...base, email: "bad" }).success).toBe(false);
  });
  it("requires explicit contact consent and rejects the spam trap", () => {
    expect(createLeadSchema.safeParse({ ...valid, consent: false }).success).toBe(false);
    expect(createLeadSchema.safeParse({ ...valid, consent: undefined }).success).toBe(false);
    expect(createLeadSchema.safeParse({ ...valid, website: "spam" }).success).toBe(false);
  });
  it("preserves attribution, trims inputs and prevents public status assignment", () => {
    const result = createLeadSchema.parse({ ...valid, name: " Demo Contact ", utmCampaign: "ad-01", status: "CONVERTED" });
    expect(result.name).toBe("Demo Contact");
    expect(result.utmCampaign).toBe("ad-01");
    expect(result).not.toHaveProperty("status");
  });
  it("allows only known stages and valid follow-up timestamps for admin updates", () => {
    expect(updateLeadSchema.safeParse({ status: "CONVERTED", followUpAt: "2026-11-08T12:00:00+06:00" }).success).toBe(true);
    expect(updateLeadSchema.safeParse({ followUpAt: null, assignedToId: null }).success).toBe(true);
    expect(updateLeadSchema.safeParse({ status: "LOST", lostReason: "PRICE", lostNote: "costly" }).success).toBe(true);
    expect(updateLeadSchema.safeParse({ lostReason: "WHATEVER" }).success).toBe(false);
    expect(updateLeadSchema.safeParse({ assignedToId: 1.5 }).success).toBe(false);
    // Legacy notes are read-only now (timeline NOTE activities replace them).
    expect(updateLeadSchema.safeParse({ notes: "" }).success).toBe(false);
    expect(updateLeadSchema.safeParse({ status: "INVALID" }).success).toBe(false);
    expect(updateLeadSchema.safeParse({ followUpAt: "tomorrow" }).success).toBe(false);
    expect(updateLeadSchema.safeParse({ phone: "01712345678" }).success).toBe(false);
    expect(updateLeadSchema.safeParse({}).success).toBe(false);
  });
  it("manual leads cannot claim the WEBSITE source", () => {
    const manual = { name: "Demo Contact", phone: "01712345678", institution: "Demo School", institutionType: "school" };
    expect(manualLeadSchema.safeParse({ ...manual, source: "PHONE" }).success).toBe(true);
    expect(manualLeadSchema.safeParse({ ...manual, source: "WEBSITE" }).success).toBe(false);
  });
  it("NOTE activities need text, other touches do not", () => {
    expect(addActivitySchema.safeParse({ type: "NOTE", body: "  " }).success).toBe(false);
    expect(addActivitySchema.safeParse({ type: "CALL" }).success).toBe(true);
    expect(addActivitySchema.safeParse({ type: "STATUS_CHANGE" }).success).toBe(false);
  });
  it("date filter covers whole Dhaka days and rejects bad dates", async () => {
    expect(leadListQuerySchema.parse({ from: "", to: "" })).toMatchObject({ from: undefined, to: undefined });
    expect(leadListQuerySchema.safeParse({ from: "2026-02-30" }).success).toBe(false);
    expect(await buildLeadWhere(leadListQuerySchema.parse({ from: "2026-12-01", to: "2026-12-27" }), 1)).toEqual({ AND: [
      { createdAt: { gte: new Date("2026-12-01T00:00:00+06:00") } },
      { createdAt: { lt: new Date("2026-12-28T00:00:00+06:00") } },
    ] });
  });
  it("list filters cap pageSize at 100 and validate assigned", () => {
    expect(leadListQuerySchema.parse({}).pageSize).toBe(20);
    expect(leadListQuerySchema.safeParse({ pageSize: "101" }).success).toBe(false);
    expect(leadListQuerySchema.parse({ assigned: "me", hot: "true", sort: "followup" })).toMatchObject({ assigned: "me", hot: true, sort: "followup" });
    expect(leadListQuerySchema.safeParse({ assigned: "abc" }).success).toBe(false);
  });
});
