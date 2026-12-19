import { describe, expect, it, vi } from "vitest";
const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../../database/prisma", () => ({ prisma: { $queryRaw: query } }));
import { findReferencedImageKeys } from "../image-references";

describe("image reference inventory", () => {
  // document_template_versions was dropped (builtin designs only), so JSON
  // coverage is checked on a live JSON column instead.
  it("checks JSON, snapshots and trash rows without relying on public image domains", async () => {
    const key = "madrasas/demo/students/test.webp";
    query.mockResolvedValueOnce([{ key }]);
    expect(await findReferencedImageKeys([key])).toEqual(new Set([key]));
    const sql = query.mock.calls[0][0];
    expect(sql.sql).not.toContain('"document_template_versions"');
    expect(sql.sql).toContain('"students"');
    expect(sql.sql).toContain('"staff"');
    expect(sql.sql).toContain('"report_signatures"::text');
    expect(sql.sql).toContain('"snapshot_json"::text');
    expect(sql.sql).not.toContain('"activity_logs"');
    expect(sql.sql).not.toContain('"deleted_at" IS NULL');
    expect(sql.values).toEqual([key]);
  });
});
