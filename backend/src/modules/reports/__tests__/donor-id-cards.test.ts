import { describe, expect, it } from "vitest";
import { donorIdCardWhere, parseDonorIdCardQuery, toDonorIdCardRow } from "../controllers/donor-report.service";

describe("donor ID-card rows", () => {
  it("parses filters (camel/snake, members list) and defaults status", () => {
    expect(parseDonorIdCardQuery({ typeId: "4", area_id: "6", collectorId: "x", members: "101, 102,101,abc" })).toEqual({
      typeId: 4,
      areaId: 6,
      collectorId: undefined,
      status: undefined,
      memberNos: [101, 102],
    });
    expect(parseDonorIdCardQuery({ status: "inactive" }).status).toBe("INACTIVE");
    expect(parseDonorIdCardQuery({ status: "all" }).status).toBe("ALL");
    expect(parseDonorIdCardQuery({ status: "bogus" }).status).toBeUndefined();
  });

  it("ACTIVE by default; picked members print whatever their status", () => {
    expect(donorIdCardWhere(2, {})).toEqual({ madrasaId: 2, deletedAt: null, status: "ACTIVE" });
    expect(donorIdCardWhere(2, { memberNos: [101] })).toEqual({ madrasaId: 2, deletedAt: null, memberNo: { in: [101] } });
    expect(donorIdCardWhere(2, { typeId: 4, areaId: 6, collectorId: 8, status: "ALL" })).toEqual({
      madrasaId: 2,
      deletedAt: null,
      typeId: 4,
      areaId: 6,
      collectorId: 8,
    });
  });

  it("maps a member onto the teacher/staff-like row shape, with no attendance QR", () => {
    const row = toDonorIdCardRow({
      id: 9,
      memberNo: 101,
      name: "আব্দুল করিম",
      phone: null,
      altPhone: "01711000000",
      address: "মিরপুর",
      area: "পুরনো নাম",
      photoUrl: "https://cdn/x.jpg",
      joinDate: new Date("2024-03-01T00:00:00.000Z"),
      status: "ACTIVE",
      type: { id: 4, name: "মাসিক দাতা" },
      areaRef: { id: 6, name: "মিরপুর" },
      collector: null,
    } as never);
    expect(row).toMatchObject({
      person_type: "DONOR",
      member_no: 101,
      registration_no: 101,
      name: "আব্দুল করিম",
      phone: "01711000000",
      type_name: "মাসিক দাতা",
      area_name: "মিরপুর",
      image: "https://cdn/x.jpg",
      join_date: "2024-03-01",
      join_year: 2024,
    });
    expect(row).not.toHaveProperty("attendance_qr");
  });
});
