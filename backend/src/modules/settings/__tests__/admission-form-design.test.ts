import { describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../shared/storage", () => ({ storageProvider: {} }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));
vi.mock("../../super-admin/vendor-promo.service", () => ({ vendorPromoService: {} }));

import { SettingsService } from "../settings.service";
import type { SettingsRepository } from "../settings.repository";

function setup() {
  let layout: Record<string, unknown> = { signature_text: "মুহতামিম" };
  const repository = {
    findBranding: vi.fn(async () => ({ reportBrandLayout: layout })),
    updateBranding: vi.fn(async (_tenant: number, data: { reportBrandLayout?: Record<string, unknown> }) => {
      if (data.reportBrandLayout) layout = data.reportBrandLayout;
    }),
  };
  return { repository, service: new SettingsService(repository as unknown as SettingsRepository) };
}

describe("default admission form design", () => {
  it("is null (blue) until chosen, then saves without touching other settings", async () => {
    const { service } = setup();
    expect((await service.getBranding(7)).report_brand_layout.admission_form_design).toBeNull();
    await service.updateBranding(7, 4, { report_brand_layout: { admission_form_design: -804 } });
    const saved = (await service.getBranding(7)).report_brand_layout;
    expect(saved.admission_form_design).toBe(-804);
    expect(saved.signature_text).toBe("মুহতামিম");
  });

  it("survives saving another setting, and null goes back to blue", async () => {
    const { service } = setup();
    await service.updateBranding(7, 4, { report_brand_layout: { admission_form_design: -805 } });
    await service.updateBranding(7, 4, { report_brand_layout: { logo_size: 80 } });
    expect((await service.getBranding(7)).report_brand_layout.admission_form_design).toBe(-805);
    await service.updateBranding(7, 4, { report_brand_layout: { admission_form_design: null } });
    expect((await service.getBranding(7)).report_brand_layout.admission_form_design).toBeNull();
  });

  it.each([0, -101, -803, -807, 804, -804.5, "-804", {}])("rejects %j", async (value) => {
    const { repository, service } = setup();
    await expect(
      service.updateBranding(7, 4, { report_brand_layout: { admission_form_design: value as number } }),
    ).rejects.toThrow();
    expect(repository.updateBranding).not.toHaveBeenCalled();
  });
});
