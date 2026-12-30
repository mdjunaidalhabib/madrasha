import { describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../shared/storage", () => ({ storageProvider: {} }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));
vi.mock("../../super-admin/vendor-promo.service", () => ({ vendorPromoService: {} }));

import { SettingsService } from "../settings.service";
import type { SettingsRepository } from "../settings.repository";

function setup() {
  let layout: Record<string, unknown> = {};
  const repository = {
    findBranding: vi.fn(async () => ({ reportBrandLayout: layout })),
    updateBranding: vi.fn(async (_tenant: number, data: { reportBrandLayout?: Record<string, unknown> }) => {
      if (data.reportBrandLayout) layout = data.reportBrandLayout;
    }),
  };
  return { repository, service: new SettingsService(repository as unknown as SettingsRepository) };
}

describe("institution name size on ID and admit cards", () => {
  it("is 100% by default and each card type saves on its own", async () => {
    const { service } = setup();
    await service.updateBranding(7, 4, { report_brand_layout: { id_card_name_scale: 80 } });
    const saved = (await service.getBranding(7)).report_brand_layout;
    expect(saved.id_card_name_scale).toBe(80);
    expect(saved.admit_card_name_scale).toBe(100);
  });

  it.each([39, 161, "abc"])("rejects %j", async (value) => {
    const { repository, service } = setup();
    await expect(
      service.updateBranding(7, 4, { report_brand_layout: { admit_card_name_scale: value } }),
    ).rejects.toThrow();
    expect(repository.updateBranding).not.toHaveBeenCalled();
  });
});
