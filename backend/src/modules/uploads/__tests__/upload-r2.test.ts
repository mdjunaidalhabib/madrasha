import { describe, expect, it, vi, beforeEach } from "vitest";
import sharp from "sharp";

vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../shared/storage/image-references", () => ({ findReferencedImageKeys: vi.fn(async () => new Set<string>()) }));

const { creds, resolveStorageCredentials, putObject, deleteObject, getObject } = vi.hoisted(() => {
  const creds = {
    accountId: "a".repeat(32),
    accessKeyId: "AK",
    secretAccessKey: "SK",
    bucket: "madrasha-files",
    publicUrl: "https://files.example.com",
  };
  return {
    creds,
    resolveStorageCredentials: vi.fn(async () => creds as typeof creds | null),
    putObject: vi.fn(async (_c: unknown, key: string, _b: Buffer, _t: string) => `https://files.example.com/${key}`),
    deleteObject: vi.fn(async (_c: unknown, _key: string) => true),
    getObject: vi.fn(async (_c: unknown, _key: string) => null as { body: Buffer; contentType: string } | null),
  };
});
vi.mock("../../super-admin/platform-settings.service", () => ({
  platformSettingsService: { resolveStorageCredentials: () => resolveStorageCredentials() },
}));

vi.mock("../../../shared/storage/r2.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../shared/storage/r2.service")>();
  return { ...actual, r2Service: { putObject, deleteObject, getObject } };
});

import { uploadService } from "../upload.service";
import { safeSegment, tenantPrefix } from "../../../shared/storage/r2.service";
import { PROFILE_PHOTO_PRESET } from "../../../shared/storage/image-processing";
import { findReferencedImageKeys } from "../../../shared/storage/image-references";

const pngDataUri = async (width: number, height: number) => {
  const buf = await sharp({ create: { width, height, channels: 3, background: { r: 200, g: 100, b: 50 } } })
    .png()
    .toBuffer();
  return `data:image/png;base64,${buf.toString("base64")}`;
};

const tenant = { madrasaId: 7, slug: "darul-uloom" };

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DATABASE_URL", "postgresql://u:p@db.example.com:5432/app");
  vi.stubEnv("IMAGE_CLEANUP_DISABLED", "");
  putObject.mockClear();
  deleteObject.mockClear();
  resolveStorageCredentials.mockResolvedValue(creds);
  vi.mocked(findReferencedImageKeys).mockResolvedValue(new Set());
});

describe("upload to R2", () => {
  it("stores a profile photo as 300x400 WebP under the madrasa's own folder", async () => {
    const result = await uploadService.uploadImage(tenant, { image: await pngDataUri(1200, 900), folder: "students" });

    expect(result.uploaded).toBe(true);
    const [, key, body, contentType] = putObject.mock.calls[0] as unknown as [unknown, string, Buffer, string];
    expect(key).toMatch(/^madrasas\/darul-uloom\/students\/[0-9a-f-]{36}\.webp$/);
    expect(contentType).toBe("image/webp");
    const meta = await sharp(body).metadata();
    expect(meta.format).toBe("webp");
    expect([meta.width, meta.height]).toEqual([PROFILE_PHOTO_PRESET.width, PROFILE_PHOTO_PRESET.height]);
    expect(result.public_id).toBe(key);
    expect(result.url).toBe(`https://files.example.com/${key}`);
  });

  it("only shrinks other images, keeping the aspect ratio", async () => {
    await uploadService.uploadImage(tenant, { image: await pngDataUri(3200, 1600), folder: "gallery" });
    const body = (putObject.mock.calls[0] as unknown as [unknown, string, Buffer])[2];
    const meta = await sharp(body).metadata();
    expect([meta.width, meta.height]).toEqual([1600, 800]);

    putObject.mockClear();
    await uploadService.uploadImage(tenant, { image: await pngDataUri(200, 100), folder: "gallery" });
    const small = await sharp((putObject.mock.calls[0] as unknown as [unknown, string, Buffer])[2]).metadata();
    expect([small.width, small.height]).toEqual([200, 100]);
  });

  it("falls back to misc for unknown folders and reports when storage isn't configured", async () => {
    await uploadService.uploadImage(tenant, { image: await pngDataUri(10, 10), folder: "../../etc" });
    expect((putObject.mock.calls[0] as unknown as [unknown, string])[1]).toMatch(/^madrasas\/darul-uloom\/misc\//);

    resolveStorageCredentials.mockResolvedValue(null);
    await expect(uploadService.uploadImage(tenant, { image: await pngDataUri(10, 10) })).rejects.toThrow();
  });

  it("rejects non-images", async () => {
    await expect(uploadService.uploadImage(tenant, { image: "data:image/png;base64,bm90IGFuIGltYWdl" })).rejects.toThrow();
    await expect(uploadService.uploadImage(tenant, { image: "https://x/y.png" })).rejects.toThrow();
  });
});

describe("delete from R2", () => {
  it("protects files still used by any saved record or template version", async () => {
    const key = "madrasas/darul-uloom/students/2026/10/x.webp";
    vi.mocked(findReferencedImageKeys).mockResolvedValue(new Set([key]));
    await expect(uploadService.deleteImage(tenant, { public_id: key })).resolves.toEqual({ deleted: false, reason: "in_use" });
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it("does not delete if the database reference check fails", async () => {
    vi.mocked(findReferencedImageKeys).mockRejectedValueOnce(new Error("database unavailable"));
    await expect(uploadService.deleteImage(tenant, { public_id: "madrasas/darul-uloom/students/x.webp" })).rejects.toThrow("database unavailable");
    expect(deleteObject).not.toHaveBeenCalled();
  });
  it("deletes inside the madrasa's own prefix", async () => {
    await expect(
      uploadService.deleteImage(tenant, { public_id: "madrasas/darul-uloom/students/2026/10/x.webp" }),
    ).resolves.toEqual({ deleted: true });
    expect(deleteObject).toHaveBeenCalledWith(creds, "madrasas/darul-uloom/students/2026/10/x.webp");
  });

  it("refuses another madrasa's files and path tricks", async () => {
    await expect(uploadService.deleteImage(tenant, { public_id: "madrasas/other/students/x.webp" })).rejects.toThrow();
    await expect(
      uploadService.deleteImage(tenant, { public_id: "madrasas/darul-uloom/../other/x.webp" }),
    ).rejects.toThrow();
    // prefix must end at a "/" boundary: "darul-uloom-2" is a different madrasa
    await expect(
      uploadService.deleteImage({ madrasaId: 8, slug: "darul-uloom" }, { public_id: "madrasas/darul-uloom-2/x.webp" }),
    ).rejects.toThrow();
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it("ignores ids outside madrasas/", async () => {
    await expect(uploadService.deleteImage(tenant, { public_id: "madrasha/students/abc" })).resolves.toEqual({ deleted: false });
    expect(deleteObject).not.toHaveBeenCalled();
  });
});

describe("key helpers", () => {
  it("sanitises slugs so they can't escape the prefix", () => {
    expect(safeSegment("../Evil/Slug")).toBe("evil-slug");
    expect(tenantPrefix("Darul Uloom")).toBe("madrasas/darul-uloom/");
    expect(safeSegment("")).toBe("unknown");
  });
});

describe("image source (own image → data URI for in-browser editing)", () => {
  it("returns the madrasa's own image as a data URI", async () => {
    getObject.mockResolvedValueOnce({ body: Buffer.from("abc"), contentType: "image/webp" });
    const key = `${tenantPrefix(tenant.slug)}branding/x.webp`;
    const res = await uploadService.imageSource(tenant, { url: `https://files.example.com/${key}` });
    expect(res.data_uri).toBe(`data:image/webp;base64,${Buffer.from("abc").toString("base64")}`);
    expect(getObject.mock.calls.at(-1)?.[1]).toBe(key);
  });

  it.each([
    "https://files.example.com/madrasas/other-madrasa/branding/x.webp",
    "https://files.example.com/madrasas/darul-uloom/../other/x.webp",
    "https://evil.example.com/madrasas/darul-uloom/branding/x.webp",
    "",
  ])("refuses %s without reading storage", async (url) => {
    getObject.mockClear();
    await expect(uploadService.imageSource(tenant, { url })).rejects.toThrow();
    expect(getObject).not.toHaveBeenCalled();
  });

  it("refuses a non-image object", async () => {
    getObject.mockResolvedValueOnce({ body: Buffer.from("<html>"), contentType: "text/html" });
    await expect(
      uploadService.imageSource(tenant, { url: `https://files.example.com/${tenantPrefix(tenant.slug)}branding/x.webp` }),
    ).rejects.toThrow();
  });
});
