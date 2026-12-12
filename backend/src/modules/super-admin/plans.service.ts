import { parsePlanFields, parsePlanGroupFields } from "./plans.validation";
import { PLAN_SEEDS, STEP_PLAN_SEEDS, WEBSITE_PLAN_SEED } from "../../shared/subscription/plan-defaults";
import { logActivity } from "../../shared/utils/activity.util";
import { Prisma } from "@prisma/client";
import { BadRequestError } from "../../shared/errors";
import { plansRepository, PlansRepository } from "./plans.repository";
import { CreatePlanRequestDto, ListPlansQueryDto } from "./plans.dto";
import { InvalidPlanIdError, PlanConflictError, PlanNotFoundError } from "./plans.types";
import { t } from "../../shared/i18n";
import { isServicePackage } from "../../shared/subscription/service-package";

/** Website plans lay out no registration blocks (WEBSITE_ONLY has no classes). */
const regBlocksForPackage = (
  rows: { divisionId: number; blockSize: number }[] | null,
  servicePackage: string,
) => (servicePackage === "WEBSITE_ONLY" ? [] : rows);

const num = (v: unknown, def = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
};

/** null = not sent (leave unchanged). Sizes of 0/empty are dropped. */
const parseRegBlockSizes = (dto: CreatePlanRequestDto) => {
  if (!Array.isArray(dto.reg_block_sizes)) return null;
  const rows: { divisionId: number; blockSize: number }[] = [];
  for (const item of dto.reg_block_sizes) {
    const divisionId = Number(item?.division_id);
    const blockSize = num(item?.block_size);
    if (!divisionId) continue;
    if (!Number.isInteger(blockSize) || blockSize < 0 || blockSize > 100_000) {
      throw new BadRequestError(t({ bn: "রেজি. ব্লকের সাইজ 0 থেকে 100000 এর মধ্যে পূর্ণসংখ্যা হতে হবে", en: "Registration block size must be a whole number between 0 and 100000" }));
    }
    if (blockSize > 0) rows.push({ divisionId, blockSize });
  }
  return rows;
};

export class PlansService {
  constructor(private readonly repository: PlansRepository = plansRepository) {}

  listPlans(query: ListPlansQueryDto) {
    const q = String(query.q || "").trim();
    const active = String(query.active || "all");

    const where: Prisma.PlanWhereInput = { deletedAt: null };
    if (q) where.name = { contains: q };
    if (active !== "all") where.isActive = active === "1" ? 1 : 0;
    if (isServicePackage(query.service_package)) where.servicePackage = query.service_package;

    return this.repository.findMany(where);
  }

  listTrash() {
    return this.repository.findTrashed();
  }

  countPlans() {
    return this.repository.countListed();
  }

  async getDefaults(id: number) {
    const plan = await this.repository.findActiveById(id);
    if (!plan) throw new PlanNotFoundError(t({ bn: "প্ল্যান পাওয়া যায়নি।", en: "Plan not found." }));
    const steps = STEP_PLAN_SEEDS.map(({ tierName: _tierName, ...row }) => row);
    return [...PLAN_SEEDS, ...steps, WEBSITE_PLAN_SEED].find((row) => row.name === plan.name) ?? null;
  }

  async createPlan(dto: CreatePlanRequestDto, actor: number | null = null) {
    const fields = parsePlanFields(dto);
    await this.assertGroupFits(fields.groupId, fields.servicePackage);
    const { name } = fields;
    const regBlocks = regBlocksForPackage(parseRegBlockSizes(dto), fields.servicePackage);

    const exist = await this.repository.findActiveByName(name);
    if (exist) throw new PlanConflictError(t({ bn: "এই নামে প্ল্যান ইতিমধ্যে আছে", en: "A plan with this name already exists" }));

    try {
      const created = await this.repository.create(fields);

      if (regBlocks) await this.repository.replaceRegBlocks(created.id, regBlocks);

      await this.audit(created.id, "PLAN_CREATED", actor);
      return created.id;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new PlanConflictError(t({ bn: "এই নামে প্ল্যান আগে ব্যবহার হয়েছে (ট্র্যাশেও থাকতে পারে), অন্য নাম দিন", en: "This plan name has been used before (it may be in the trash), choose another name" }));
      }
      throw err;
    }
  }

  async updatePlan(id: number, dto: CreatePlanRequestDto, actor: number | null = null) {
    if (!id) throw new InvalidPlanIdError();

    const current = await this.repository.findActiveById(id);
    if (!current) throw new PlanNotFoundError(t({ bn: "প্ল্যান পাওয়া যায়নি।", en: "Plan not found." }));
    const fields = parsePlanFields(dto, current);
    await this.assertGroupFits(fields.groupId, fields.servicePackage);
    const { name } = fields;
    const packageChanged = fields.servicePackage !== (current.servicePackage ?? "FULL");
    // Switching package clears the blocks too when it becomes a website plan.
    const regBlocks = regBlocksForPackage(parseRegBlockSizes(dto) ?? (packageChanged ? [] : null), fields.servicePackage);
    // Institutions on this plan were given it for their own package - moving
    // the plan to the other package would leave them on a foreign plan.
    if (packageChanged && (await this.hasRunningSubscription(id))) {
      throw new PlanConflictError(
        t({
          bn: "এই প্ল্যান চলমান সাবস্ক্রিপশনে ব্যবহৃত হচ্ছে, তাই এর সার্ভিস প্যাকেজ বদলানো যাবে না। নতুন প্ল্যান তৈরি করুন।",
          en: "This plan is used by a running subscription, so its service package cannot be changed. Create a new plan instead.",
        }),
      );
    }

    const exist = await this.repository.findActiveByNameExcludingId(name, id);
    if (exist) throw new PlanConflictError(t({ bn: "এই নামে প্ল্যান ইতিমধ্যে আছে", en: "A plan with this name already exists" }));

    let result;
    try {
      result = await this.repository.updateActiveById(id, fields);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new PlanConflictError(t({ bn: "এই নামে প্ল্যান আগে ব্যবহার হয়েছে (ট্র্যাশেও থাকতে পারে), অন্য নাম দিন", en: "This plan name has been used before (it may be in the trash), choose another name" }));
      }
      throw err;
    }

    if (result.count === 0) throw new PlanNotFoundError(t({ bn: "প্ল্যান পাওয়া যায়নি / ট্র্যাশে আছে", en: "Plan not found / it is in the trash" }));

    // Only affects blocks laid out from now on - madrasas' existing blocks
    // are never resized by a plan edit.
    if (regBlocks) await this.repository.replaceRegBlocks(id, regBlocks);
    await this.audit(id, "PLAN_UPDATED", actor);
  }

  async togglePlan(id: number, actor: number | null = null) {
    if (!id) throw new InvalidPlanIdError();

    const plan = await this.repository.findActiveById(id);
    if (!plan) throw new PlanNotFoundError(t({ bn: "প্ল্যান পাওয়া যায়নি / ট্র্যাশে আছে", en: "Plan not found / it is in the trash" }));

    await this.repository.updateById(id, { isActive: plan.isActive === 1 ? 0 : 1 });
    await this.audit(id, "PLAN_TOGGLED", actor);
  }

  /** A plan can only sit in an existing group of its own service package. */
  private async assertGroupFits(groupId: number | null, servicePackage: string) {
    if (groupId == null) return;
    const group = await this.repository.findGroupById(groupId);
    if (!group) throw new BadRequestError(t({ bn: "প্ল্যান গ্রুপ পাওয়া যায়নি", en: "Plan group not found" }));
    if (group.servicePackage !== servicePackage) {
      throw new BadRequestError(
        t({ bn: "এই গ্রুপটি অন্য সার্ভিস প্যাকেজের। একই প্যাকেজের গ্রুপ বাছাই করুন।", en: "This group belongs to the other service package. Choose a group of the same package." }),
      );
    }
  }

  /* ---------- plan groups ---------- */
  async listGroups() {
    const rows = await this.repository.listGroups();
    return rows.map(({ _count, ...group }) => ({ ...group, planCount: _count.plans }));
  }

  async createGroup(dto: Record<string, unknown>, actor: number | null = null) {
    const fields = parsePlanGroupFields(dto);
    if (await this.repository.findGroupByName(fields.name)) {
      throw new PlanConflictError(t({ bn: "এই নামে গ্রুপ ইতিমধ্যে আছে", en: "A group with this name already exists" }));
    }
    const created = await this.repository.createGroup(fields);
    await logActivity({ madrasa_id: null, user_id: actor, action: "PLAN_GROUP_CREATED", entity: "plan_groups", entity_id: created.id });
    return created.id;
  }

  async updateGroup(id: number, dto: Record<string, unknown>, actor: number | null = null) {
    if (!id) throw new BadRequestError(t({ bn: "গ্রুপ id সঠিক নয়", en: "Invalid group id" }));
    const current = await this.repository.findGroupById(id);
    if (!current) throw new PlanNotFoundError(t({ bn: "গ্রুপ পাওয়া যায়নি", en: "Group not found" }));
    const fields = parsePlanGroupFields(dto, current);
    if (await this.repository.findGroupByName(fields.name, id)) {
      throw new PlanConflictError(t({ bn: "এই নামে গ্রুপ ইতিমধ্যে আছে", en: "A group with this name already exists" }));
    }
    if (fields.servicePackage !== current.servicePackage) {
      const plans = await this.repository.findMany({ groupId: id, deletedAt: null });
      if (plans.some((plan) => plan.servicePackage !== fields.servicePackage)) {
        throw new PlanConflictError(
          t({ bn: "গ্রুপে অন্য প্যাকেজের প্ল্যান আছে, তাই প্যাকেজ বদলানো যাবে না।", en: "The group holds plans of the other package, so its package cannot change." }),
        );
      }
    }
    await this.repository.updateGroup(id, fields);
    await logActivity({ madrasa_id: null, user_id: actor, action: "PLAN_GROUP_UPDATED", entity: "plan_groups", entity_id: id });
  }

  /** Its plans are kept, only ungrouped. */
  async deleteGroup(id: number, actor: number | null = null) {
    if (!id) throw new BadRequestError(t({ bn: "গ্রুপ id সঠিক নয়", en: "Invalid group id" }));
    const result = await this.repository.deleteGroup(id);
    if (result.count === 0) throw new PlanNotFoundError(t({ bn: "গ্রুপ পাওয়া যায়নি", en: "Group not found" }));
    await logActivity({ madrasa_id: null, user_id: actor, action: "PLAN_GROUP_DELETED", entity: "plan_groups", entity_id: id });
  }

  private audit(id: number, action: string, actor: number | null) {
    return logActivity({ madrasa_id: null, user_id: actor, action, entity: "plans", entity_id: id });
  }

  async planWarnings() {
    // Only the FULL student-count tiers form a ladder; website plans have no student limit.
    const rows = (await this.repository.findMany({ isActive: 1, deletedAt: null, servicePackage: "FULL" })).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    return rows.some((row, index) => index > 0 && (row.studentLimit <= rows[index - 1].studentLimit || row.sortOrder === rows[index - 1].sortOrder))
      ? [t({ bn: "ক্রম অনুযায়ী সক্রিয় প্ল্যানের শিক্ষার্থী সীমা বাড়তে হবে।", en: "Active plan student limits should increase strictly with sort order." })] : [];
  }

  private async hasRunningSubscription(planId: number) {
    const total = await this.repository.countRunningSubscriptions(planId);
    return total > 0;
  }

  async deletePlan(id: number) {
    if (!id) throw new InvalidPlanIdError();

    if (await this.hasRunningSubscription(id)) {
      throw new PlanConflictError(
        t({ bn: "এই প্ল্যান বর্তমানে চলমান সাবস্ক্রিপশনে ব্যবহৃত হচ্ছে। ডিলিট না করে নিষ্ক্রিয় করুন।", en: "This plan is used by a running subscription. Deactivate it instead of deleting." }),
      );
    }

    const result = await this.repository.softDelete(id);
    if (result.count === 0) throw new PlanNotFoundError(t({ bn: "প্ল্যান পাওয়া যায়নি / আগেই ট্র্যাশে", en: "Plan not found / already in the trash" }));
  }

  async restorePlan(id: number) {
    if (!id) throw new InvalidPlanIdError();

    const result = await this.repository.restore(id);
    if (result.count === 0) throw new PlanNotFoundError(t({ bn: "প্ল্যান ট্র্যাশে নেই / পাওয়া যায়নি", en: "Plan is not in the trash / not found" }));
  }

  async permanentDeletePlan(id: number) {
    if (!id) throw new InvalidPlanIdError();

    if (await this.hasRunningSubscription(id)) {
      throw new PlanConflictError(
        t({ bn: "এই প্ল্যান বর্তমানে চলমান সাবস্ক্রিপশনে ব্যবহৃত হচ্ছে। স্থায়ীভাবে মুছে ফেলা যাবে না।", en: "This plan is used by a running subscription. It cannot be permanently deleted." }),
      );
    }

    const result = await this.repository.permanentDelete(id);
    if (result.count === 0) throw new PlanNotFoundError(t({ bn: "প্ল্যান ট্র্যাশে নেই / পাওয়া যায়নি", en: "Plan is not in the trash / not found" }));
  }
}

export const plansService = new PlansService();
