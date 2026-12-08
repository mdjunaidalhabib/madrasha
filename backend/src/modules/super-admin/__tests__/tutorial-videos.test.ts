import { beforeEach, describe, expect, it, vi } from "vitest";

const { madrasaFindUnique } = vi.hoisted(() => ({ madrasaFindUnique: vi.fn() }));
vi.mock("../../../shared/database/prisma", () => ({
  prisma: { madrasa: { findUnique: madrasaFindUnique } },
}));

import { parseYoutubeId } from "../tutorial-video.youtube";
import { TutorialVideoService } from "../tutorial-video.service";
import type { TutorialVideoRepository } from "../tutorial-video.repository";

const ID = "dQw4w9WgXcQ";

describe("parseYoutubeId", () => {
  it.each([
    [ID],
    [`https://www.youtube.com/watch?v=${ID}`],
    [`https://www.youtube.com/watch?feature=share&v=${ID}&t=42s`],
    [`youtube.com/watch?v=${ID}`],
    [`https://m.youtube.com/watch?v=${ID}`],
    [`https://youtu.be/${ID}?si=abc`],
    [`https://www.youtube.com/shorts/${ID}`],
    [`https://www.youtube.com/embed/${ID}?rel=0`],
    [`https://www.youtube-nocookie.com/embed/${ID}`],
    [`https://www.youtube.com/live/${ID}`],
    [`  ${ID}  `],
  ])("reads %s", (input) => {
    expect(parseYoutubeId(input)).toBe(ID);
  });

  it.each([
    [""],
    [null],
    ["hello"],
    [`https://vimeo.com/${ID}`],
    [`https://evil.com/watch?v=${ID}`],
    ["https://www.youtube.com/watch?v=short"],
    ["https://www.youtube.com/@channel"],
  ])("rejects %s", (input) => {
    expect(parseYoutubeId(input)).toBeNull();
  });
});

const row = (over: Record<string, unknown> = {}) => ({
  id: 1,
  title: "ভর্তি",
  titleEn: null,
  description: null,
  descriptionEn: null,
  youtubeId: ID,
  module: "students",
  pageKeys: ["students.new"],
  institutionTypes: [] as string[],
  durationSec: 120,
  sortOrder: 1,
  isActive: true,
  createdAt: new Date("2026-12-01T00:00:00Z"),
  updatedAt: new Date("2026-12-01T00:00:00Z"),
  ...over,
});

function makeService(rows = [row()]) {
  const repo = {
    findMany: vi.fn(async () => rows),
    findActive: vi.fn(async () => rows.filter((r) => r.isActive)),
    findById: vi.fn(async (id: number) => rows.find((r) => r.id === id) ?? null),
    findMaxSortOrder: vi.fn(async () => ({ _max: { sortOrder: 4 } })),
    create: vi.fn(async (data: any) => row({ ...data, id: 9 })),
    update: vi.fn(async (id: number, data: any) => row({ id, ...data })),
    delete: vi.fn(),
    findAllIds: vi.fn(async () => rows.map((r) => ({ id: r.id }))),
    reorder: vi.fn(),
  };
  return { repo, service: new TutorialVideoService(repo as unknown as TutorialVideoRepository) };
}

describe("TutorialVideoService.create", () => {
  it("stores the parsed id, cleaned fields and the next sort order", async () => {
    const { repo, service } = makeService();
    const dto = await service.create({
      youtube_url: `https://youtu.be/${ID}`,
      title: "  নতুন ভর্তি  ",
      module: "students",
      page_keys: ["students.new", "students.new", "students.list"],
      institution_types: ["madrasa"],
      duration_sec: 272,
    });
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        youtubeId: ID,
        title: "নতুন ভর্তি",
        pageKeys: ["students.new", "students.list"],
        institutionTypes: ["MADRASA"],
        durationSec: 272,
        sortOrder: 5,
        isActive: true,
      }),
    );
    expect(dto.youtube_id).toBe(ID);
  });

  it("treats every institution type ticked as no restriction", async () => {
    const { repo, service } = makeService();
    await service.create({
      youtube_url: ID,
      title: "x",
      module: "fee",
      institution_types: ["MADRASA", "SCHOOL", "COLLEGE", "KINDERGARTEN"],
    });
    expect(repo.create.mock.calls[0][0].institutionTypes).toEqual([]);
  });

  it.each([
    [{ youtube_url: "not a link", title: "x", module: "students" }],
    [{ youtube_url: ID, title: "  ", module: "students" }],
    [{ youtube_url: ID, title: "x", module: "nope" }],
    [{ youtube_url: ID, title: "x", module: "students", page_keys: ["../etc"] }],
    [{ youtube_url: ID, title: "x", module: "students", institution_types: ["UNIVERSITY"] }],
    [{ youtube_url: ID, title: "x", module: "students", duration_sec: -5 }],
  ])("rejects invalid input %#", async (input) => {
    const { repo, service } = makeService();
    await expect(service.create(input as any)).rejects.toThrow();
    expect(repo.create).not.toHaveBeenCalled();
  });
});

describe("TutorialVideoService.update / reorder", () => {
  it("updates only the given fields", async () => {
    const { repo, service } = makeService();
    await service.update(1, { is_active: false });
    expect(repo.update).toHaveBeenCalledWith(1, { isActive: false });
  });

  it("404s an unknown video", async () => {
    const { service } = makeService();
    await expect(service.update(99, { title: "x" })).rejects.toThrow();
  });

  it("requires the exact set of ids to reorder", async () => {
    const { repo, service } = makeService([row({ id: 1 }), row({ id: 2 })]);
    await expect(service.reorder([1])).rejects.toThrow();
    await expect(service.reorder([1, 1])).rejects.toThrow();
    await service.reorder([2, 1]);
    expect(repo.reorder).toHaveBeenCalledWith([2, 1]);
  });
});

describe("TutorialVideoService.listForTenant", () => {
  const rows = [
    row({ id: 1, module: "students" }),
    row({ id: 2, module: "website" }),
    row({ id: 3, module: "students", institutionTypes: ["SCHOOL"] }),
    row({ id: 4, module: "getting_started", isActive: false }),
  ];

  beforeEach(() => madrasaFindUnique.mockReset());

  it("filters by institution type and hides admin-only fields", async () => {
    madrasaFindUnique.mockResolvedValue({ institutionType: "MADRASA", servicePackage: "FULL" });
    const list = await makeService(rows).service.listForTenant(7);
    expect(list.map((v) => v.id)).toEqual([1, 2]);
    expect(list[0]).not.toHaveProperty("is_active");
    expect(list[0]).not.toHaveProperty("institution_types");
  });

  it("gives a school its own videos", async () => {
    madrasaFindUnique.mockResolvedValue({ institutionType: "SCHOOL", servicePackage: "FULL" });
    const list = await makeService(rows).service.listForTenant(7);
    expect(list.map((v) => v.id)).toEqual([1, 2, 3]);
  });

  it("limits a website-only institution to website-package modules", async () => {
    madrasaFindUnique.mockResolvedValue({ institutionType: "MADRASA", servicePackage: "WEBSITE_ONLY" });
    const list = await makeService(rows).service.listForTenant(7);
    expect(list.map((v) => v.id)).toEqual([2]);
  });
});
