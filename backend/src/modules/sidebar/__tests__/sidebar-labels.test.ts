import { afterEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { SidebarService } from "../sidebar.service";
import { sanitizeMenuLabels, MENU_LABEL_MAX_LENGTH } from "../sidebar.labels";
import { feeService } from "../../fee/fee.service";
import * as activity from "../../../shared/utils/activity.util";
import * as events from "../sidebar.events";

afterEach(() => vi.restoreAllMocks());

describe("sanitizeMenuLabels", () => {
  it("keeps valid module/child keys and trims names", () => {
    expect(
      sanitizeMenuLabels({
        students: { bn: "  ছাত্র   তালিকা ", en: "" },
        "students/list": { en: "Pupils" },
      }),
    ).toEqual({ students: { bn: "ছাত্র তালিকা" }, "students/list": { en: "Pupils" } });
  });

  it("drops bad keys, non-strings, empty entries and caps length", () => {
    const out = sanitizeMenuLabels({
      "a/b/c": { bn: "x" },
      "bad key": { bn: "x" },
      __proto__: { bn: "x" },
      fee: { bn: 5, en: null },
      talimat: "x",
      library: { bn: "ক".repeat(200) },
    });
    expect(Object.keys(out)).toEqual(["library"]);
    expect(out.library.bn).toHaveLength(MENU_LABEL_MAX_LENGTH);
    expect(sanitizeMenuLabels(null)).toEqual({});
    expect(sanitizeMenuLabels([1])).toEqual({});
  });
});

function setup(labels: unknown) {
  vi.spyOn(feeService, "getAdmissionCategoryNames").mockResolvedValue([]);
  const repository = {
    findRoleById: vi.fn().mockResolvedValue({ keyName: "MUHTAMIM" }),
    findRolePermissionKeys: vi.fn().mockResolvedValue([]),
    findActiveMadrasaModules: vi.fn().mockResolvedValue([
      { module: { id: 1, keyName: "library", nameBn: "লাইব্রেরি", groupName: "core", sortOrder: 5 } },
    ]),
    findServicePackage: vi.fn().mockResolvedValue("FULL"),
    findFeaturesByModuleIds: vi.fn().mockResolvedValue([
      { id: 11, moduleId: 1, keyName: "catalog", nameBn: "বই তালিকা", sortOrder: 1 },
    ]),
    findMenuLabels: vi.fn().mockResolvedValue(labels),
    updateMenuLabels: vi.fn().mockResolvedValue({ id: 42 }),
    countPendingAdmissions: vi.fn().mockResolvedValue(0),
    countRejectedAdmissions: vi.fn().mockResolvedValue(0),
    countPendingFeeStudents: vi.fn().mockResolvedValue(0),
    countOverdueFeeStudents: vi.fn().mockResolvedValue(0),
  };
  return { repository, service: new SidebarService(repository as any) };
}

describe("custom menu labels on the sidebar tree", () => {
  it("attaches custom_label while keeping the default label", async () => {
    const { service } = setup({ library: { bn: "কুতুবখানা" }, "library/catalog": { en: "Books" } });
    const [lib] = await service.getSidebarTree(42, 3);
    expect(lib.label).toBe("লাইব্রেরি");
    expect(lib.custom_label).toEqual({ bn: "কুতুবখানা" });
    const catalog = lib.children.find((c) => c.key === "catalog");
    expect(catalog?.label).toBe("বই তালিকা");
    expect(catalog?.custom_label).toEqual({ en: "Books" });
  });

  it("has no custom_label when nothing is customized", async () => {
    const { service } = setup(null);
    const [lib] = await service.getSidebarTree(42, 3);
    expect(lib.custom_label).toBeUndefined();
    expect(lib.children.every((c) => c.custom_label === undefined)).toBe(true);
  });

  it("saves sanitized labels, stores NULL for a full reset, and notifies open sidebars", async () => {
    const log = vi.spyOn(activity, "logActivity").mockResolvedValue(undefined);
    const publish = vi.spyOn(events, "publishSidebarChange").mockImplementation(() => {});
    const { service, repository } = setup({ library: { bn: "কুতুবখানা" } });

    await expect(service.updateMenuLabels(42, 7, { library: { bn: " লাইব্রেরি ঘর " } })).resolves.toEqual({
      library: { bn: "লাইব্রেরি ঘর" },
    });
    expect(repository.updateMenuLabels).toHaveBeenLastCalledWith(42, { library: { bn: "লাইব্রেরি ঘর" } });

    await service.updateMenuLabels(42, 7, {});
    const [, stored] = repository.updateMenuLabels.mock.calls.at(-1)!;
    expect(stored).toBe(Prisma.DbNull);
    expect(publish).toHaveBeenCalledWith(42);
    expect(log).toHaveBeenCalled();
  });
});
