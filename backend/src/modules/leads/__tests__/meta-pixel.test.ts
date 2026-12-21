import { beforeEach, describe, expect, it, vi } from "vitest";

const { db } = vi.hoisted(() => ({
  db: { platformMetaPixel: { findUnique: vi.fn(), upsert: vi.fn() } },
}));
vi.mock("../../../shared/database/prisma", () => ({ prisma: db }));

import {
  clearPublicMetaPixelCache, getPublicMetaPixelId, metaPixelSettingsSchema, saveMetaPixelSettings,
} from "../meta-pixel";

const ID = "123456789012345";

beforeEach(() => {
  vi.clearAllMocks();
  clearPublicMetaPixelCache();
});

describe("Meta Pixel settings", () => {
  it("rejects IDs that are not 15–16 digits", async () => {
    db.platformMetaPixel.findUnique.mockResolvedValue(null);
    for (const pixelId of ["12345", "12345678901234567", "12345678901234a"]) {
      await expect(saveMetaPixelSettings(metaPixelSettingsSchema.parse({ enabled: false, pixelId }))).rejects.toMatchObject({ status: 400 });
    }
    expect(db.platformMetaPixel.upsert).not.toHaveBeenCalled();
  });

  it("cannot be switched on without an ID, but can be saved off and empty", async () => {
    db.platformMetaPixel.findUnique.mockResolvedValue(null);
    await expect(saveMetaPixelSettings({ enabled: true, pixelId: null })).rejects.toMatchObject({ status: 400 });
    await saveMetaPixelSettings(metaPixelSettingsSchema.parse({ enabled: false, pixelId: "" }));
    expect(db.platformMetaPixel.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { enabled: false, pixelId: null } }));
  });

  it("public ID only when on, and a save takes effect at once (cache cleared)", async () => {
    db.platformMetaPixel.findUnique.mockResolvedValue({ id: 1, enabled: false, pixelId: ID });
    expect(await getPublicMetaPixelId()).toBeNull();
    db.platformMetaPixel.findUnique.mockResolvedValue({ id: 1, enabled: true, pixelId: ID });
    expect(await getPublicMetaPixelId()).toBeNull(); // still cached
    await saveMetaPixelSettings({ enabled: true, pixelId: ID });
    expect(await getPublicMetaPixelId()).toBe(ID);
  });

  it("never throws for the public site (e.g. table not created yet)", async () => {
    db.platformMetaPixel.findUnique.mockRejectedValue(new Error("relation does not exist"));
    expect(await getPublicMetaPixelId()).toBeNull();
  });
});
