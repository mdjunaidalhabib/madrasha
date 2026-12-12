/** Plans come in 50-student steps, bundled into display groups (Starter …
 * Max) by plans.group_id. One helper so the landing page, super-admin plan
 * list and plan pickers all group and order them the same way. */
export interface PlanGroupInfo {
  id: number;
  name: string;
  nameBn?: string | null;
  tagline?: string | null;
  taglineBn?: string | null;
  accentColor?: string | null;
  sortOrder?: number | null;
}

export interface GroupablePlan {
  id: number;
  studentLimit: number;
  sortOrder?: number | null;
  groupId?: number | null;
  group?: PlanGroupInfo | null;
}

export interface PlanGroupBucket<T> {
  /** null = the plans without a group, always listed last. */
  group: PlanGroupInfo | null;
  plans: T[];
}

/** Groups in their sortOrder, each group's plans by student count. Group data
 * comes from `plan.group` or, when the API sends only `groupId`, `groups`. */
export function groupPlans<T extends GroupablePlan>(
  plans: readonly T[],
  groups: readonly PlanGroupInfo[] = [],
): PlanGroupBucket<T>[] {
  const known = new Map(groups.map((group) => [group.id, group]));
  const buckets = new Map<number | null, PlanGroupBucket<T>>();
  for (const plan of plans) {
    const id = plan.group?.id ?? plan.groupId ?? null;
    const group = id == null ? null : (plan.group ?? known.get(id) ?? null);
    const key = group ? group.id : null;
    if (!buckets.has(key)) buckets.set(key, { group, plans: [] });
    buckets.get(key)!.plans.push(plan);
  }
  const rows = [...buckets.values()];
  for (const row of rows) {
    row.plans.sort((a, b) => a.studentLimit - b.studentLimit || (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id);
  }
  return rows.sort((a, b) => {
    if (!a.group || !b.group) return Number(!a.group) - Number(!b.group);
    return (a.group.sortOrder ?? 0) - (b.group.sortOrder ?? 0) || a.group.id - b.group.id;
  });
}

export function planGroupName(group: PlanGroupInfo, lang: string): string {
  return lang === "bn" ? group.nameBn || group.name : group.name;
}
