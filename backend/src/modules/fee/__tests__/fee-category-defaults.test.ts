import { describe, expect, it } from "vitest";
import { feeCategoryDefaultsFor, systemKeyOfGenericName } from "../fee.constants";

describe("feeCategoryDefaultsFor (ডিফল্ট ফি ধরণের নাম)", () => {
  const nameOf = (type: string, key: string) => feeCategoryDefaultsFor(type).find((c) => c.systemKey === key)?.name;

  it("a madrasa gets নতুন / পুরাতন ভর্তি ফি", () => {
    expect(nameOf("MADRASA", "ADMISSION_FEE")).toBe("নতুন ভর্তি ফি");
    expect(nameOf("MADRASA", "SESSION_CHARGE")).toBe("পুরাতন ভর্তি ফি");
    expect(nameOf("MADRASA", "ADMISSION_FORM")).toBe("ভর্তি ফরম");
  });

  it("other institution types keep ভর্তি ফি / সেশন চার্জ", () => {
    for (const type of ["SCHOOL", "COLLEGE", "KINDERGARTEN"]) {
      expect(nameOf(type, "ADMISSION_FEE")).toBe("ভর্তি ফি");
      expect(nameOf(type, "SESSION_CHARGE")).toBe("সেশন চার্জ");
    }
  });

  it("flags stay with the key whatever the name", () => {
    const madrasa = feeCategoryDefaultsFor("MADRASA");
    expect(madrasa.find((c) => c.systemKey === "ADMISSION_FEE")?.isAdmissionType).toBe(true);
    expect(madrasa.find((c) => c.systemKey === "SESSION_CHARGE")?.isSessionCharge).toBe(true);
  });

  it("maps a template's generic name to its system key", () => {
    expect(systemKeyOfGenericName("ভর্তি ফি")).toBe("ADMISSION_FEE");
    expect(systemKeyOfGenericName("সেশন চার্জ")).toBe("SESSION_CHARGE");
    expect(systemKeyOfGenericName("মাসিক বেতন")).toBeUndefined();
  });
});
