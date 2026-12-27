import { describe, expect, it, vi } from "vitest";
vi.mock("../../../shared/database/prisma", () => ({ prisma: {} }));
vi.mock("../../../shared/utils/activity.util", () => ({ logActivity: vi.fn() }));
vi.mock("../../students/registration-block.provisioner", () => ({
  assignMissingRegistrationBlocksOnTx: vi.fn(),
}));
const { snapshot, purchaseOnTx, countStudents } = vi.hoisted(() => ({
  snapshot: vi.fn(async () => ({ classMap: new Map<number, number>() })),
  purchaseOnTx: vi.fn(async (_tx: unknown, _id: number, dto: any) => ({ planId: Number(dto.plan_id) })),
  countStudents: vi.fn(async () => 0),
}));
vi.mock("../tenant-academic.service", () => ({
  snapshotTenantAcademicOnTx: snapshot,
  remapFeeTemplates: vi.fn((rows: unknown[]) => rows),
}));
vi.mock("../../settings/settings.repository", () => ({
  settingsRepository: { countActiveStudents: countStudents },
}));
vi.mock("../../../shared/subscription/subscription-state", () => ({
  invalidateSubscriptionCache: vi.fn(),
}));
import { parsePlanFields } from "../plans.validation";
import { PlansService } from "../plans.service";
import { SubscriptionsService } from "../subscriptions.service";
import { SuperAdminService } from "../superadmin.service";
import { subscriptionsService } from "../subscriptions.service";
import { PLAN_SEEDS, WEBSITE_PLAN_SEED } from "../../../../prisma/data/plans.seed";

const fullPlans = PLAN_SEEDS.map((p, index) => ({ ...p, id: index + 1 }));
const websitePlan = { ...WEBSITE_PLAN_SEED, id: 50 };

describe("plan fields: service package", () => {
  it("defaults to FULL and accepts the snake_case alias", () => {
    expect(parsePlanFields({ name: "X", price: 1 }).servicePackage).toBe("FULL");
    expect(parsePlanFields({ name: "X", price: 1, service_package: "WEBSITE_ONLY" }).servicePackage).toBe("WEBSITE_ONLY");
  });
  it("rejects an unknown package", () => {
    expect(() => parsePlanFields({ name: "X", price: 1, service_package: "OTHER" })).toThrow();
  });
  it("drops the student limit and extra-student prices of a website plan", () => {
    const parsed = parsePlanFields({
      name: "Web", price: 1000, service_package: "WEBSITE_ONLY",
      student_limit: 300, extra_student_price_first: 20, extra_student_price_renewal: 10,
    });
    expect(parsed).toMatchObject({ studentLimit: 0, extraStudentPriceFirst: null, extraStudentPriceRenewal: null });
  });
  it("keeps the stored package when an update omits it", () => {
    expect(parsePlanFields({ price: 3500 }, WEBSITE_PLAN_SEED).servicePackage).toBe("WEBSITE_ONLY");
  });
});

describe("plans service: service package", () => {
  it("filters the list by package", async () => {
    const repo = { findMany: vi.fn(async () => []) };
    await new PlansService(repo as any).listPlans({ service_package: "WEBSITE_ONLY" });
    expect(repo.findMany).toHaveBeenCalledWith(expect.objectContaining({ servicePackage: "WEBSITE_ONLY" }));
    await new PlansService(repo as any).listPlans({ service_package: "junk" });
    expect(repo.findMany.mock.calls[1][0]).not.toHaveProperty("servicePackage");
  });
  it("refuses to move a plan with running subscriptions to the other package", async () => {
    const repo = {
      findActiveById: vi.fn(async () => ({ ...fullPlans[0] })),
      findActiveByNameExcludingId: vi.fn(async () => null),
      countRunningSubscriptions: vi.fn(async () => 2),
      updateActiveById: vi.fn(),
    };
    await expect(new PlansService(repo as any).updatePlan(1, { service_package: "WEBSITE_ONLY" })).rejects.toThrow();
    expect(repo.updateActiveById).not.toHaveBeenCalled();
  });
  it("clears registration blocks when a plan becomes a website plan", async () => {
    const repo = {
      findActiveById: vi.fn(async () => ({ ...fullPlans[0] })),
      findActiveByNameExcludingId: vi.fn(async () => null),
      countRunningSubscriptions: vi.fn(async () => 0),
      updateActiveById: vi.fn(async () => ({ count: 1 })),
      replaceRegBlocks: vi.fn(),
    };
    await new PlansService(repo as any).updatePlan(1, {
      service_package: "WEBSITE_ONLY",
      reg_block_sizes: [{ division_id: 1, block_size: 50 }],
    });
    expect(repo.replaceRegBlocks).toHaveBeenCalledWith(1, []);
  });
});

describe("subscription purchase: service package", () => {
  const setup = (servicePackage: string, latest: any = null) => {
    const repo = {
      lock: vi.fn(async () => ({ id: 7, servicePackage })),
      latest: vi.fn(async () => latest),
      plans: vi.fn(async () => [...fullPlans, websitePlan]),
      deactivate: vi.fn(),
      create: vi.fn(async (_tx: unknown, data: any) => ({ id: 30, ...data })),
      payment: vi.fn(),
      activate: vi.fn(),
      log: vi.fn(),
    };
    return { service: new SubscriptionsService(repo as any), repo };
  };

  it("never sells a plan of the other package", async () => {
    const { service } = setup("WEBSITE_ONLY");
    await expect(service.purchaseOnTx({} as any, 7, { plan_id: 2 })).rejects.toThrow();
    const ok = await service.purchaseOnTx({} as any, 7, { plan_id: websitePlan.id });
    expect(ok).toMatchObject({ planId: websitePlan.id, cycle: "FIRST" });
  });
  it("renews a website institution on its website plan, ignoring student count", async () => {
    countStudents.mockResolvedValueOnce(400);
    const latest = { planId: websitePlan.id, endDate: new Date(Date.now() + 10 * 86_400_000), plan: { servicePackage: "WEBSITE_ONLY" } };
    const { service } = setup("WEBSITE_ONLY", latest);
    const result = await service.purchaseOnTx({} as any, 7, {});
    expect(result).toMatchObject({ planId: websitePlan.id, cycle: "RENEWAL" });
  });
  it("treats an upgrade to full software as a first purchase of the chosen plan", async () => {
    const latest = { planId: websitePlan.id, endDate: new Date(Date.now() + 100 * 86_400_000), plan: { servicePackage: "WEBSITE_ONLY" } };
    const { service } = setup("FULL", latest);
    const result = await service.purchaseOnTx({} as any, 7, { plan_id: 3 });
    expect(result).toMatchObject({ planId: 3, cycle: "FIRST", pricePaid: fullPlans[2].price });
  });
  it("still auto-picks a fitting FULL tier on renewal, never the website plan", async () => {
    const latest = { planId: 1, endDate: new Date(Date.now() + 10 * 86_400_000), plan: { servicePackage: "FULL" } };
    const { service } = setup("FULL", latest);
    const result = await service.purchaseOnTx({} as any, 7, {});
    expect(result).toMatchObject({ planId: 1, cycle: "RENEWAL" });
  });
});

type Before = { institutionType: string; servicePackage: string; defaultLanguage?: string | null };

function madrasaService(before: Before, planPackage: Record<number, string> = { 1: "FULL", 50: "WEBSITE_ONLY" }) {
  const tx = {
    madrasaSubscription: { findFirst: vi.fn(async () => ({ planId: 50 })) },
    madrasaDivision: { findMany: vi.fn(async () => []) },
    madrasaClass: { findMany: vi.fn(async () => []) },
    madrasaBook: { findMany: vi.fn(async () => []) },
    madrasaModule: { findMany: vi.fn(async () => []) },
    division: {
      findMany: vi.fn(async ({ where }: any) =>
        (where.institutionType === "SCHOOL" ? [{ id: 21 }, { id: 22 }] : [{ id: 1 }]).filter(
          (row) => !where.id?.in || where.id.in.includes(row.id),
        ),
      ),
    },
    class: { findMany: vi.fn(async () => [{ id: 210 }]) },
    book: { findMany: vi.fn(async () => [{ id: 2100 }]) },
    exam: { count: vi.fn(async () => 0) },
    session: { count: vi.fn(async () => 0) },
  };
  const repository = {
    findMadrasaNameSlug: vi.fn(async () => ({ name: "Jamia", slug: "jamia", websiteStatus: "active", subscriptions: [], ...before })),
    findActivePlan: vi.fn(async (id: number) => (planPackage[id] ? { id, name: `Plan ${id}`, servicePackage: planPackage[id] } : null)),
    findActivePlanOnTx: vi.fn(async (_tx: unknown, id: number) => (planPackage[id] ? { id, name: `Plan ${id}` } : null)),
    runTransaction: vi.fn(async (fn: any) => fn(tx)),
    updateMadrasaFieldsOnTx: vi.fn(),
    createActivityLogOnTx: vi.fn(),
    findAllModuleIdsOnTx: vi.fn(async () => []),
    findModuleIdsByKeysOnTx: vi.fn(async () => []),
    seedMadrasaModulesOnTx: vi.fn(),
    deactivateAllMadrasaModulesOnTx: vi.fn(),
    activateMadrasaModulesOnTx: vi.fn(),
  };
  const service = new SuperAdminService(repository as any);
  const provision = vi.spyOn(service as any, "provisionAcademicDefaultsOnTx").mockResolvedValue(undefined);
  return { service, repository, tx, provision };
}

describe("institution create/update: plan must match the package", () => {
  it("rejects creating a website institution on a full-software plan before provisioning", async () => {
    const { service, repository } = madrasaService({ institutionType: "MADRASA", servicePackage: "FULL" });
    await expect(service.createMadrasa({ name: "Site", service_package: "WEBSITE_ONLY", plan_id: 1 } as any)).rejects.toThrow(
      /এই সার্ভিস প্যাকেজের জন্য নয়|does not belong to this service package/,
    );
    expect(repository.runTransaction).not.toHaveBeenCalled();
  });
  it("rejects assigning a plan of the other package on update", async () => {
    const { service, repository } = madrasaService({ institutionType: "MADRASA", servicePackage: "FULL" });
    await expect(service.updateMadrasa(7, { plan_id: 50 } as any)).rejects.toThrow();
    expect(repository.runTransaction).not.toHaveBeenCalled();
  });
  it("requires a full-software plan to upgrade and a website plan to downgrade", async () => {
    const web = madrasaService({ institutionType: "MADRASA", servicePackage: "WEBSITE_ONLY" });
    await expect(web.service.updateMadrasa(7, { service_package: "FULL" } as any)).rejects.toThrow();
    await expect(web.service.updateMadrasa(7, { service_package: "FULL", plan_id: 50 } as any)).rejects.toThrow();
    const full = madrasaService({ institutionType: "MADRASA", servicePackage: "FULL" });
    await expect(full.service.updateMadrasa(7, { service_package: "WEBSITE_ONLY" } as any)).rejects.toThrow();
    await expect(full.service.updateMadrasa(7, { service_package: "WEBSITE_ONLY", plan_id: 1 } as any)).rejects.toThrow();
    expect(web.repository.runTransaction).not.toHaveBeenCalled();
    expect(full.repository.runTransaction).not.toHaveBeenCalled();
  });
  it("lets the purchase run when the upgrade brings a full-software plan", async () => {
    purchaseOnTx.mockClear();
    vi.spyOn(subscriptionsService, "purchaseOnTx").mockImplementation(purchaseOnTx as any);
    const { service } = madrasaService({ institutionType: "MADRASA", servicePackage: "WEBSITE_ONLY" });
    await service.updateMadrasa(7, { service_package: "FULL", plan_id: 1, divisions: [1], modules: [] } as any);
    expect(purchaseOnTx).toHaveBeenCalledTimes(1);
  });
  it("applies the chosen start and days after the purchase of the same request", async () => {
    purchaseOnTx.mockClear();
    vi.spyOn(subscriptionsService, "purchaseOnTx").mockImplementation(purchaseOnTx as any);
    const updateTerm = vi.spyOn(subscriptionsService, "updateTermOnTx").mockResolvedValue(null);
    const { service, tx } = madrasaService({ institutionType: "MADRASA", servicePackage: "FULL" });
    const subscription_term = { start_date: "2026-01-01", days: 200 };
    await service.updateMadrasa(7, { plan_id: 1, subscription_term } as any);
    expect(updateTerm).toHaveBeenCalledWith(tx, 7, subscription_term);
    expect(purchaseOnTx.mock.invocationCallOrder[0]).toBeLessThan(updateTerm.mock.invocationCallOrder[0]);
    updateTerm.mockRestore();
  });
});

describe("institution type: changeable only while WEBSITE_ONLY", () => {
  it("keeps the type locked for FULL institutions", async () => {
    const { service, repository } = madrasaService({ institutionType: "MADRASA", servicePackage: "FULL" });
    await expect(service.updateMadrasa(7, { institution_type: "SCHOOL" } as any)).rejects.toThrow(/ধরন পরিবর্তন|type cannot be changed/);
    expect(repository.runTransaction).not.toHaveBeenCalled();
    // Re-sending the unchanged type is fine.
    await service.updateMadrasa(7, { institution_type: "MADRASA" } as any);
    expect(repository.updateMadrasaFieldsOnTx.mock.calls[0][2]).not.toHaveProperty("institutionType");
  });
  it("saves a new type for a WEBSITE_ONLY institution that stays WEBSITE_ONLY", async () => {
    snapshot.mockClear();
    const { service, repository, tx, provision } = madrasaService({ institutionType: "MADRASA", servicePackage: "WEBSITE_ONLY", defaultLanguage: "bn" });
    await service.updateMadrasa(7, { institution_type: "SCHOOL", service_package: "WEBSITE_ONLY" } as any);
    expect(repository.updateMadrasaFieldsOnTx).toHaveBeenCalledWith(tx, 7, expect.objectContaining({ institutionType: "SCHOOL", defaultLanguage: "bn" }));
    expect(snapshot).not.toHaveBeenCalled();
    expect(provision).not.toHaveBeenCalled();
  });
  it("applies the new type before provisioning an upgrade to FULL", async () => {
    snapshot.mockClear();
    vi.spyOn(subscriptionsService, "purchaseOnTx").mockImplementation(purchaseOnTx as any);
    const { service, repository, tx, provision } = madrasaService({ institutionType: "MADRASA", servicePackage: "WEBSITE_ONLY" });
    const order: string[] = [];
    repository.updateMadrasaFieldsOnTx.mockImplementation(async () => { order.push("type saved"); });
    snapshot.mockImplementationOnce(async () => { order.push("catalogue"); return { classMap: new Map() }; });
    // The madrasa divisions (id 1) sent by a stale form don't belong to SCHOOL:
    // the SCHOOL catalogue is linked instead.
    await service.updateMadrasa(7, { service_package: "FULL", institution_type: "SCHOOL", plan_id: 1, divisions: [1], modules: [5] } as any);
    expect(repository.updateMadrasaFieldsOnTx).toHaveBeenCalledWith(tx, 7, expect.objectContaining({ institutionType: "SCHOOL", servicePackage: "FULL" }));
    expect(order).toEqual(["type saved", "catalogue"]);
    expect(snapshot).toHaveBeenCalledWith(tx, 7, { divisionIds: [21, 22], classIds: [210], bookIds: [2100] }, { replace: true });
    expect(provision).toHaveBeenCalledWith(tx, 7, "SCHOOL", expect.any(Map));
  });
  it("links the chosen divisions of the new type on upgrade", async () => {
    snapshot.mockClear();
    vi.spyOn(subscriptionsService, "purchaseOnTx").mockImplementation(purchaseOnTx as any);
    const { service, tx } = madrasaService({ institutionType: "MADRASA", servicePackage: "WEBSITE_ONLY" });
    await service.updateMadrasa(7, { service_package: "FULL", institution_type: "SCHOOL", plan_id: 1, divisions: [21], classes: [210], books: [], modules: [5] } as any);
    expect(snapshot).toHaveBeenCalledWith(tx, 7, { divisionIds: [21], classIds: [210], bookIds: [] }, { replace: true });
  });
});
