import { describe, expect, it } from "vitest";
import { parsePersonQuery, studentSearchOr, teacherSearchOr } from "../person-search.util";

describe("person search (name / reg no / phone only)", () => {
  it("empty query -> no filter", () => {
    expect(parsePersonQuery("  ")).toBeNull();
    expect(studentSearchOr("")).toBeNull();
  });

  it("text -> names only", () => {
    expect(studentSearchOr("করিম")).toEqual([
      { nameBn: { contains: "করিম", mode: "insensitive" } },
      { nameEn: { contains: "করিম", mode: "insensitive" } },
    ]);
  });

  it("short digits -> registration no only (Bangla digits ok), never roll", () => {
    expect(studentSearchOr("১২")).toEqual([{ registrationNo: 12 }]);
    expect(teacherSearchOr("7")).toEqual([{ registrationNo: 7 }]);
  });

  it("mobile-looking digits -> phones too, +880 prefix stripped", () => {
    expect(parsePersonQuery("+880 1712-345")).toEqual({ kind: "digits", registrationNo: null, phone: "01712345" });
    expect(teacherSearchOr("01712")).toEqual([
      { registrationNo: 1712 },
      { phone: { contains: "01712" } },
      { parentPhone: { contains: "01712" } },
    ]);
  });

  it("a number too big for a reg no and not a phone matches nobody", () => {
    expect(studentSearchOr("99999999999")).toEqual([{ id: -1 }]);
  });
});
