import { describe, it, expect, vi } from "vitest";
import { SuperAdminService } from "../superadmin.service";

const serviceWith = (slugs: string[]) =>
  new SuperAdminService({ findAllMadrasaSlugs: vi.fn().mockResolvedValue(slugs.map((slug) => ({ slug }))) } as any);

describe("nextInstitutionCode", () => {
  it("starts at 501 when no numeric code exists yet", async () => {
    expect(await serviceWith(["demo", "ahmadiya", "Arqam"]).nextInstitutionCode()).toBe("501");
  });

  it("counts up from the highest numeric code, trashed ones included", async () => {
    expect(await serviceWith(["demo", "501", "503", "502"]).nextInstitutionCode()).toBe("504");
  });

  it("ignores codes that only contain digits partly", async () => {
    expect(await serviceWith(["900-a", "a900", "501"]).nextInstitutionCode()).toBe("502");
  });
});
