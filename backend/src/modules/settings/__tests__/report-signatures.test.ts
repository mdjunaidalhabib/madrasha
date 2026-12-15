import { describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../shared/storage", () => ({
  storageProvider: {
    isValidImage: (v: unknown) => v === null || v === "" || (typeof v === "string" && v.startsWith("https://")),
    persistImage: (v: string | null) => v ?? null,
  },
}));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));
vi.mock("../../super-admin/vendor-promo.service", () => ({ vendorPromoService: {} }));

import { SettingsService } from "../settings.service";
import type { SettingsRepository } from "../settings.repository";

function setup(initial: unknown = null) {
  let stored: unknown = initial;
  const repository = {
    findBranding: vi.fn(async () => ({ reportSignatures: stored })),
    updateBranding: vi.fn(async (_tenant: number, data: { reportSignatures?: unknown }) => {
      if (data.reportSignatures !== undefined) stored = data.reportSignatures;
    }),
  };
  return { repository, service: new SettingsService(repository as unknown as SettingsRepository) };
}

describe("report signature images", () => {
  it("reads an untouched madrasa as all-empty", async () => {
    const { service } = setup();
    expect((await service.getBranding(1)).report_signatures).toEqual({
      head: null,
      exam_controller: null,
      education_secretary: null,
      authority: null,
      class_teachers: {},
      labels: {},
      sizes: {},
    });
  });

  it("patches only the roles sent and keeps the rest", async () => {
    const { service } = setup({ head: "https://cdn/head.png", class_teachers: { "5": "https://cdn/c5.png" } });
    await service.updateBranding(1, 2, {
      report_signatures: { exam_controller: "https://cdn/ec.png", class_teachers: { "9": "https://cdn/c9.png" } },
    });
    const sig = (await service.getBranding(1)).report_signatures;
    expect(sig.head).toBe("https://cdn/head.png");
    expect(sig.exam_controller).toBe("https://cdn/ec.png");
    expect(sig.class_teachers).toEqual({ "5": "https://cdn/c5.png", "9": "https://cdn/c9.png" });
  });

  it("removes an image with null / empty string", async () => {
    const { service } = setup({ head: "https://cdn/head.png", class_teachers: { "5": "https://cdn/c5.png" } });
    await service.updateBranding(1, 2, { report_signatures: { head: null, class_teachers: { "5": "" } } });
    const sig = (await service.getBranding(1)).report_signatures;
    expect(sig.head).toBeNull();
    expect(sig.class_teachers).toEqual({});
  });

  it.each([
    { head: "data:image/png;base64,AAA" },
    { class_teachers: { abc: "https://cdn/x.png" } },
    { class_teachers: ["https://cdn/x.png"] },
  ])("rejects %j before saving", async (patch) => {
    const { repository, service } = setup();
    await expect(service.updateBranding(1, 2, { report_signatures: patch as never })).rejects.toThrow();
    expect(repository.updateBranding).not.toHaveBeenCalled();
  });
});

describe("report signature captions", () => {
  it("saves trimmed captions, keeps images, and clears with empty/null", async () => {
    const { service } = setup({ head: "https://cdn/head.png", labels: { authority: "হিসাবরক্ষকের স্বাক্ষর" } });
    await service.updateBranding(1, 2, {
      report_signatures: { labels: { exam_controller: "  নাজিমে ইমতিহান  ", authority: "" } },
    });
    const sig = (await service.getBranding(1)).report_signatures;
    expect(sig.labels).toEqual({ exam_controller: "নাজিমে ইমতিহান" });
    expect(sig.head).toBe("https://cdn/head.png");
  });

  it.each([{ head: "x" }, { exam_controller: 5 }, { authority: "x".repeat(151) }])(
    "rejects invalid caption %j",
    async (labels) => {
      const { repository, service } = setup();
      await expect(service.updateBranding(1, 2, { report_signatures: { labels } as never })).rejects.toThrow();
      expect(repository.updateBranding).not.toHaveBeenCalled();
    },
  );
});

describe("report signature sizes", () => {
  it("saves sizes, drops 100% (default), and keeps images", async () => {
    const { service } = setup({ head: "https://cdn/head.png", sizes: { authority: 80 } });
    await service.updateBranding(1, 2, {
      report_signatures: { sizes: { head: 150, class_teacher: 120, authority: 100 } },
    });
    const sig = (await service.getBranding(1)).report_signatures;
    expect(sig.sizes).toEqual({ head: 150, class_teacher: 120 });
    expect(sig.head).toBe("https://cdn/head.png");
    await service.updateBranding(1, 2, { report_signatures: { sizes: { head: null } } });
    expect((await service.getBranding(1)).report_signatures.sizes).toEqual({ class_teacher: 120 });
  });

  it("ignores malformed stored sizes on read", async () => {
    const { service } = setup({ sizes: { head: 999, authority: "120", foo: 120, exam_controller: 60 } });
    expect((await service.getBranding(1)).report_signatures.sizes).toEqual({ exam_controller: 60 });
  });

  it.each([{ head: 49 }, { head: 251 }, { head: 120.5 }, { head: "150" }, { foo: 120 }])(
    "rejects invalid size %j",
    async (sizes) => {
      const { repository, service } = setup();
      await expect(service.updateBranding(1, 2, { report_signatures: { sizes } as never })).rejects.toThrow();
      expect(repository.updateBranding).not.toHaveBeenCalled();
    },
  );
});
