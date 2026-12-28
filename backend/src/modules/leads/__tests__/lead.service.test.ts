import { beforeEach, describe, expect, it, vi } from "vitest";

const tx = {
  $executeRaw: vi.fn(),
  $queryRaw: vi.fn(),
  platformLead: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  platformLeadActivity: { create: vi.fn(), createMany: vi.fn() },
  superAdmin: { findFirst: vi.fn() },
  madrasa: { findUnique: vi.fn() },
};
vi.mock("../../../shared/database/prisma", () => ({
  prisma: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) },
}));

import {
  LeadHttpError, addLeadActivity, convertLead, createManualLead, isHotLead, studentCountIsLarge,
  submitPublicLead, toLeadJson, updateLead, type LeadRecord,
} from "../lead.service";

const NOW = new Date("2026-12-20T10:00:00Z");
const lead = (over: Partial<LeadRecord> = {}): LeadRecord => ({
  id: 7, name: "Demo", phone: "01712345678", institution: "Demo School", institutionType: "school",
  studentCount: null, message: null, status: "NEW", notes: null, followUpAt: null,
  utmSource: null, utmMedium: null, utmCampaign: null, utmContent: null, utmTerm: null, fbclid: null, landingPath: null,
  consentAt: NOW, source: "WEBSITE", lostReason: null, lostNote: null, enquiryCount: 1,
  lastEnquiryAt: new Date(NOW.getTime() - 60 * 60 * 1000), firstContactedAt: null, convertedAt: null,
  assignedToId: null, assignedTo: null, convertedMadrasaId: null, convertedMadrasa: null, activities: [],
  createdAt: new Date("2026-12-19T10:00:00Z"), updatedAt: new Date("2026-12-19T10:00:00Z"),
  ...over,
} as LeadRecord);

const activityTypes = () => tx.platformLeadActivity.createMany.mock.calls.flatMap((c) => c[0].data.map((a: { type: string }) => a.type));
const errorOf = async (promise: Promise<unknown>) => promise.then(() => null, (e) => e);

beforeEach(() => {
  vi.clearAllMocks();
  tx.platformLeadActivity.create.mockImplementation(async ({ data }) => ({ id: 1, meta: null, body: null, actor: null, createdAt: NOW, ...data }));
});

describe("public form submission", () => {
  const input = { name: "Demo", phone: "01712345678", institution: "Demo School", institutionType: "school" as const, message: "again", utmSource: "fb" };

  it("creates a lead with a CREATED activity when the phone is new", async () => {
    tx.platformLead.findFirst.mockResolvedValue(null);
    tx.platformLead.create.mockResolvedValue(lead());
    const result = await submitPublicLead(input, NOW);
    expect(result.kind).toBe("created");
    const data = tx.platformLead.create.mock.calls[0][0].data;
    expect(data.source).toBe("WEBSITE");
    expect(data.activities.create[0]).toMatchObject({ type: "CREATED", meta: { utmSource: "fb" } });
    expect(tx.platformLead.findFirst.mock.calls[0][0].where).toEqual({ phone: "01712345678", status: { not: "CONVERTED" } });
  });

  it("bumps enquiryCount and logs RE_ENQUIRY for an existing open lead", async () => {
    tx.platformLead.findFirst.mockResolvedValue(lead({ status: "CONTACTED" }));
    const result = await submitPublicLead(input, NOW);
    expect(result).toEqual({ kind: "reenquiry", leadId: 7, reopened: false });
    expect(tx.platformLead.update.mock.calls[0][0].data).toEqual({ enquiryCount: { increment: 1 }, lastEnquiryAt: NOW });
    const [activity] = tx.platformLeadActivity.createMany.mock.calls[0][0].data;
    expect(activity).toMatchObject({ type: "RE_ENQUIRY", body: "again", meta: { utmSource: "fb" } });
    expect(tx.platformLead.create).not.toHaveBeenCalled();
  });

  it("ignores a retry within 10 minutes", async () => {
    tx.platformLead.findFirst.mockResolvedValue(lead({ lastEnquiryAt: new Date(NOW.getTime() - 5 * 60 * 1000) }));
    expect((await submitPublicLead(input, NOW)).kind).toBe("retry");
    expect(tx.platformLead.update).not.toHaveBeenCalled();
    expect(tx.platformLeadActivity.createMany).not.toHaveBeenCalled();
  });

  it("reopens a LOST lead to NEW and clears the lost reason", async () => {
    tx.platformLead.findFirst.mockResolvedValue(lead({ status: "LOST", lostReason: "PRICE", lostNote: "costly" }));
    const result = await submitPublicLead(input, NOW);
    expect(result).toEqual({ kind: "reenquiry", leadId: 7, reopened: true });
    expect(tx.platformLead.update.mock.calls[0][0].data).toMatchObject({ status: "NEW", lostReason: null, lostNote: null });
    expect(tx.platformLeadActivity.createMany.mock.calls[0][0].data[1]).toMatchObject({ type: "STATUS_CHANGE", meta: { from: "LOST", to: "NEW", auto: true } });
  });
});

describe("last note on the lead card", () => {
  const activity = (over: object) => ({ id: 1, leadId: 7, type: "NOTE", body: null, meta: null, actorId: 1, actor: { id: 1, name: "Karim" }, createdAt: NOW, ...over });

  it("is the newest written entry, skipping stage changes, bare calls and SMS template names", () => {
    const activities = [
      activity({ id: 5, type: "STATUS_CHANGE" }), activity({ id: 4, type: "CALL" }), activity({ id: 3, type: "SMS", body: "Intro" }),
      activity({ id: 2, body: "Call after Eid" }), activity({ id: 1, body: "older" }),
    ] as unknown as LeadRecord["activities"];
    expect(toLeadJson(lead({ activities })).lastNote).toMatchObject({ id: 2, body: "Call after Eid", actor: { name: "Karim" } });
  });

  it("is null when nothing was written", () => expect(toLeadJson(lead()).lastNote).toBeNull());
});

describe("lead update (PATCH)", () => {
  beforeEach(() => tx.platformLead.findUnique.mockResolvedValueOnce(lead()).mockResolvedValue(lead()));

  it("requires a lost reason when moving to LOST", async () => {
    const error = await errorOf(updateLead(7, { status: "LOST" }, 1, NOW));
    expect(error).toBeInstanceOf(LeadHttpError);
    expect(error.status).toBe(400);
    expect(error.body.code).toBe("LOST_REASON_REQUIRED");
    expect(tx.platformLead.update).not.toHaveBeenCalled();
  });

  it("accepts LOST with a reason and logs STATUS_CHANGE with it", async () => {
    await updateLead(7, { status: "LOST", lostReason: "PRICE", lostNote: "too costly" }, 1, NOW);
    expect(tx.platformLead.update.mock.calls[0][0].data).toMatchObject({ status: "LOST", lostReason: "PRICE", lostNote: "too costly", firstContactedAt: NOW });
    expect(tx.platformLeadActivity.createMany.mock.calls[0][0].data[0]).toMatchObject({ type: "STATUS_CHANGE", actorId: 1, meta: { from: "NEW", to: "LOST", lostReason: "PRICE" } });
  });

  it("clears the lost reason when leaving LOST", async () => {
    tx.platformLead.findUnique.mockReset().mockResolvedValue(lead({ status: "LOST", lostReason: "PRICE", lostNote: "x", firstContactedAt: NOW }));
    await updateLead(7, { status: "CONTACTED" }, 1, NOW);
    expect(tx.platformLead.update.mock.calls[0][0].data).toEqual({ lostReason: null, lostNote: null, status: "CONTACTED" });
  });

  it("sets convertedAt on CONVERTED", async () => {
    await updateLead(7, { status: "CONVERTED" }, 1, NOW);
    expect(tx.platformLead.update.mock.calls[0][0].data).toMatchObject({ status: "CONVERTED", convertedAt: NOW, firstContactedAt: NOW });
  });

  it("logs ASSIGNED and FOLLOW_UP_SET diffs", async () => {
    tx.superAdmin.findFirst.mockResolvedValue({ id: 3, name: "Karim" });
    await updateLead(7, { assignedToId: 3, followUpAt: "2026-12-21T09:00:00+06:00" }, 1, NOW);
    const data = tx.platformLeadActivity.createMany.mock.calls[0][0].data;
    expect(data).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "ASSIGNED", meta: { from: null, to: 3, toName: "Karim" } }),
      expect.objectContaining({ type: "FOLLOW_UP_SET", meta: { from: null, to: "2026-12-21T03:00:00.000Z" } }),
    ]));
  });

  it("adds nothing for a no-op change", async () => {
    tx.platformLead.findUnique.mockReset().mockResolvedValue(lead({ assignedToId: 3, followUpAt: new Date("2026-12-21T03:00:00Z") }));
    await updateLead(7, { status: "NEW", assignedToId: 3, followUpAt: "2026-12-21T09:00:00+06:00" }, 1, NOW);
    expect(tx.platformLead.update).not.toHaveBeenCalled();
    expect(tx.platformLeadActivity.createMany).not.toHaveBeenCalled();
  });

  it("rejects an inactive assignee", async () => {
    tx.superAdmin.findFirst.mockResolvedValue(null);
    const error = await errorOf(updateLead(7, { assignedToId: 99 }, 1, NOW));
    expect(error.status).toBe(400);
    expect(tx.superAdmin.findFirst.mock.calls[0][0].where).toEqual({ id: 99, isActive: 1, deletedAt: null });
  });

  it("404s for a missing lead", async () => {
    tx.platformLead.findUnique.mockReset().mockResolvedValue(null);
    expect((await errorOf(updateLead(7, { status: "CONTACTED" }, 1, NOW))).status).toBe(404);
  });
});

describe("timeline activities", () => {
  it("an outbound touch moves NEW -> CONTACTED and stamps firstContactedAt", async () => {
    tx.platformLead.findUnique.mockResolvedValue({ id: 7, status: "NEW", firstContactedAt: null });
    const activity = await addLeadActivity(7, { type: "CALL", body: "talked" }, 1, NOW);
    expect(activity).toMatchObject({ type: "CALL", body: "talked", leadId: 7 });
    expect(tx.platformLead.update.mock.calls[0][0].data).toEqual({ firstContactedAt: NOW, status: "CONTACTED" });
    expect(tx.platformLeadActivity.create.mock.calls[1][0].data).toMatchObject({ type: "STATUS_CHANGE", meta: { from: "NEW", to: "CONTACTED", auto: true } });
  });

  it("a note changes nothing on the lead", async () => {
    tx.platformLead.findUnique.mockResolvedValue({ id: 7, status: "NEW", firstContactedAt: null });
    await addLeadActivity(7, { type: "NOTE", body: "hello" }, 1, NOW);
    expect(tx.platformLead.update).not.toHaveBeenCalled();
    expect(tx.platformLeadActivity.create).toHaveBeenCalledTimes(1);
  });

  it("an outbound touch on a contacted lead keeps the stage and the first contact time", async () => {
    tx.platformLead.findUnique.mockResolvedValue({ id: 7, status: "DEMO_SCHEDULED", firstContactedAt: new Date("2026-12-01T00:00:00Z") });
    await addLeadActivity(7, { type: "WHATSAPP" }, 1, NOW);
    expect(tx.platformLead.update).not.toHaveBeenCalled();
    expect(tx.platformLeadActivity.create).toHaveBeenCalledTimes(1);
  });
});

describe("manual create", () => {
  const input = { name: "Demo", phone: "01712345678", institution: "Demo School", institutionType: "school" as const, source: "PHONE" as const };

  it("409s with existingId when an open lead has the phone", async () => {
    tx.platformLead.findFirst.mockResolvedValue({ id: 42 });
    const error = await errorOf(createManualLead(input, 1));
    expect(error.status).toBe(409);
    expect(error.body.existingId).toBe(42);
    expect(tx.platformLead.findFirst.mock.calls[0][0].where).toEqual({ phone: "01712345678", status: { notIn: ["CONVERTED", "LOST"] } });
    expect(tx.platformLead.create).not.toHaveBeenCalled();
  });

  it("creates with a CREATED activity carrying the actor", async () => {
    tx.platformLead.findFirst.mockResolvedValue(null);
    tx.platformLead.create.mockResolvedValue(lead({ source: "PHONE" }));
    const json = await createManualLead(input, 5);
    expect(json.source).toBe("PHONE");
    expect(tx.platformLead.create.mock.calls[0][0].data.activities.create[0]).toEqual({ type: "CREATED", actorId: 5, meta: { source: "PHONE" } });
  });
});

describe("convert", () => {
  it("links the institution and logs CONVERTED", async () => {
    tx.platformLead.findUnique.mockResolvedValue(lead({ status: "DEMO_SCHEDULED" }));
    tx.madrasa.findUnique.mockResolvedValue({ id: 9, name: "Darul Ulum" });
    await convertLead(7, 9, 1, NOW);
    expect(tx.platformLead.update.mock.calls[0][0].data).toMatchObject({ convertedMadrasaId: 9, status: "CONVERTED", convertedAt: NOW });
    expect(tx.platformLeadActivity.create.mock.calls[0][0].data).toMatchObject({ type: "CONVERTED", meta: { madrasaId: 9, madrasaName: "Darul Ulum" } });
  });

  it("is idempotent for the same institution", async () => {
    tx.platformLead.findUnique.mockResolvedValue(lead({ status: "CONVERTED", convertedMadrasaId: 9, convertedAt: NOW }));
    tx.madrasa.findUnique.mockResolvedValue({ id: 9, name: "Darul Ulum" });
    const json = await convertLead(7, 9, 1, NOW);
    expect(json.status).toBe("CONVERTED");
    expect(tx.platformLead.update).not.toHaveBeenCalled();
    expect(tx.platformLeadActivity.create).not.toHaveBeenCalled();
  });

  it("400s for an unknown institution", async () => {
    tx.platformLead.findUnique.mockResolvedValue(lead());
    tx.madrasa.findUnique.mockResolvedValue(null);
    expect((await errorOf(convertLead(7, 9, 1, NOW))).status).toBe(400);
  });
});

describe("hot leads", () => {
  it.each([["301-500", true], ["501-1000", true], ["1000+", true], ["300", true], ["2500", true], ["299", false], ["101-300", false], [null, false]])(
    "student count %s -> %s", (count, hot) => expect(studentCountIsLarge(count)).toBe(hot));

  it("repeat enquiries are hot, closed leads never are", () => {
    expect(isHotLead({ status: "NEW", enquiryCount: 2, studentCount: null })).toBe(true);
    expect(isHotLead({ status: "CONTACTED", enquiryCount: 1, studentCount: "50" })).toBe(false);
    expect(isHotLead({ status: "LOST", enquiryCount: 3, studentCount: "1000+" })).toBe(false);
    expect(isHotLead({ status: "CONVERTED", enquiryCount: 3, studentCount: "1000+" })).toBe(false);
  });

  it("serializes dates as ISO and includes hot", () => {
    const json = toLeadJson(lead({ enquiryCount: 2, assignedTo: { id: 3, name: "Karim" } }));
    expect(json.hot).toBe(true);
    expect(json.createdAt).toBe("2026-12-19T10:00:00.000Z");
    expect(json.followUpAt).toBeNull();
    expect(json.assignedTo).toEqual({ id: 3, name: "Karim" });
    expect(json).not.toHaveProperty("consentAt");
  });
});
