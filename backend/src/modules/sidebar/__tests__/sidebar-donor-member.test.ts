import { afterEach, describe, expect, it, vi } from "vitest";
import { SidebarService } from "../sidebar.service";
import { feeService } from "../../fee/fee.service";

afterEach(() => vi.restoreAllMocks());

function setup(permissions: string[], role = "custom_collector", pendingClaims = 0) {
  vi.spyOn(feeService, "getAdmissionCategoryNames").mockResolvedValue([]);
  const repository = {
    findRoleById: vi.fn().mockResolvedValue({ keyName: role }),
    findRolePermissionKeys: vi.fn().mockResolvedValue(permissions.map((keyName) => ({ permission: { keyName } }))),
    findActiveMadrasaModules: vi.fn().mockResolvedValue([
      { module: { id: 13, keyName: "donor_member", nameBn: "দাতা সদস্য", groupName: "core", sortOrder: 13 } },
    ]),
    findFeaturesByModuleIds: vi.fn().mockResolvedValue([
      { id: 1, moduleId: 13, keyName: "list", nameBn: "সদস্য তালিকা", sortOrder: 1 },
      { id: 2, moduleId: 13, keyName: "collect", nameBn: "চাঁদা গ্রহণ", sortOrder: 2 },
      { id: 3, moduleId: 13, keyName: "types", nameBn: "সদস্যের ধরণ", sortOrder: 12 },
    ]),
    findServicePackage: vi.fn().mockResolvedValue("FULL"),
    findMenuLabels: vi.fn().mockResolvedValue(null),
    countPendingAdmissions: vi.fn().mockResolvedValue(0),
    countRejectedAdmissions: vi.fn().mockResolvedValue(0),
    countPendingFeeStudents: vi.fn().mockResolvedValue(0),
    countOverdueFeeStudents: vi.fn().mockResolvedValue(0),
    countPendingDonorClaims: vi.fn().mockResolvedValue(pendingClaims),
  };
  return new SidebarService(repository as any);
}

const childKeys = async (service: SidebarService) =>
  (await service.getSidebarTree(42, 3)).find((m) => m.key === "donor_member")?.children.map((c) => c.key);

describe("দাতা সদস্য sidebar children", () => {
  it("a pure আদায়কারী (donor_member.own) sees only the চাঁদা আদায় group (আমার আদায় inside)", async () => {
    expect(await childKeys(setup(["donor_member.own"]))).toEqual(["hub_collection"]);
  });

  it("accountant (read/manage/collect) sees everything but আমার আদায়, incl. Phase 2 fallbacks", async () => {
    const keys = await childKeys(setup(["donor_member.read", "donor_member.manage", "donor_member.collect"]));
    // 15 pages → 5 sidebar entries (settings-style groups).
    expect(keys).toEqual(["list", "hub_collection", "hub_field", "hub_reports", "hub_settings"]);
  });

  it("a group shows only when one of its pages is allowed", async () => {
    // collect only → চাঁদা আদায় (চাঁদা গ্রহণ + অনলাইন আবেদন); no settings/field/reports groups.
    expect(await childKeys(setup(["donor_member.collect"]))).toEqual(["hub_collection"]);
    // read only → list + reports.
    expect(await childKeys(setup(["donor_member.read"]))).toEqual(["list", "hub_reports"]);
  });

  it("অনলাইন আবেদন shows the pending-claims badge only when > 0", async () => {
    const claims = async (n: number) =>
      (await setup(["donor_member.collect"], "custom_collector", n).getSidebarTree(42, 3))
        .find((m) => m.key === "donor_member")
        ?.children.find((c) => c.key === "hub_collection");
    expect((await claims(4))?.count).toBe(4);
    expect((await claims(0))?.count).toBeUndefined();
  });

  it("muhtamim sees every child", async () => {
    expect(await childKeys(setup([], "MUHTAMIM"))).toEqual(["list", "hub_collection", "hub_field", "hub_reports", "hub_settings"]);
  });
});
