import PlanManagementCard from "./PlanManagementCard";
import {
  Package,
  Search,
  LayoutGrid,
  CheckCircle2,
  Sparkles,
  Globe2,
  Pencil,
} from "lucide-react";
import PlanGroupsPanel from "./PlanGroupsPanel";
import { planGroupsText } from "./planGroups.text";
import { groupPlans } from "@madrasha/shared-ui/src/components/plans/planGroups";
import { planAccent } from "@madrasha/shared-ui/src/components/plans/plan-colors";
import PlanCard from "@madrasha/shared-ui/src/components/plans/PlanCard";
import PlanEditorFields, {
  displayDraft,
  displayPayload,
  type PlanDisplayDraft,
} from "./PlanEditorFields";
import {
  getPlanDefaults,
  updatePlanDisplay,
  type PlanDisplayFields,
  type PlanDefaults,
} from "../../../services/subscriptionApi";
import { planToolsText } from "./plan-tools.text";
import { useEffect, useMemo, useState } from "react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import ConfirmModal from "@madrasha/shared-ui/src/components/ui/ConfirmModal";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";

import {
  listPlansAdmin as fetchPlans,
  listTrashPlans,
  createPlan,
  updatePlan,
  togglePlan,
  deletePlan, // ✅ moves to trash
  restorePlan,
  permanentDeletePlan,
  normalizeServicePackage,
  SERVICE_PACKAGES,
  listPlanGroups,
  type PlanGroup,
  type ServicePackage,
} from "../../../services/superAdminApi";
import { servicePackageText } from "../../../components/super-admin/servicePackage.text";
import {
  catalogDivisionApi,
  type CatalogDivisionDto,
} from "../../../services/superAdminCatalogApi";
import {
  INSTITUTION_TYPE_LABELS,
  LOCALE_MAP,
  commonText,
  formatNumber,
  getLang,
  useLang,
  useText,
} from "@madrasha/shared-ui/src/i18n";
import { plansText } from "./plans.text";
import SaPageHeader, { SaTabs } from "../../../components/ui/SaPageHeader";

type Plan = Partial<PlanDisplayFields> & {
  id: number;
  name: string;
  studentLimit: number;
  userLimit: number;
  durationDays: number;
  price: number;
  isActive: number | boolean;
  deletedAt?: string | null;
  regBlocks?: { divisionId: number; blockSize: number }[];
  servicePackage?: string | null;
  groupId?: number | null;
  group?: { id: number; name: string; nameBn?: string | null; sortOrder?: number; accentColor?: string | null } | null;
};

type PlanForm = PlanDisplayDraft & {
  /** Which service package the plan is sold for. */
  service_package: ServicePackage;
  name: string;
  student_limit: number;
  user_limit: number;
  duration_days: number;
  price: number;
  is_active: 0 | 1;
  /** Display group (plan_groups.id); null = ungrouped. */
  group_id: number | null;
};

/** divisionId -> block size text, as typed (empty = no automatic block). */
type RegBlockDraft = Record<number, string>;

function formSignature(form: PlanForm, price: string, blocks: RegBlockDraft) {
  return JSON.stringify({
    ...form,
    ...displayPayload(form),
    name: form.name.trim(),
    price: Number(price || 0),
    blocks: Object.entries(blocks)
      .map(([id, size]) => [Number(id), Number(size || 0)])
      .filter(([, size]) => size !== 0)
      .sort(([a], [b]) => a - b),
  });
}

const emptyForm: PlanForm = {
  ...displayDraft(),
  name: "",
  student_limit: 100,
  user_limit: 0,
  duration_days: 365,
  price: 0,
  is_active: 1,
  service_package: "FULL",
  group_id: null,
};

function fmtMoney(v: number | string | null | undefined) {
  const n = Number(v ?? 0);
  return n.toLocaleString(LOCALE_MAP[getLang()], { maximumFractionDigits: 2 });
}

// allow digits + one dot, max 2 decimals
function sanitizePriceText(input: string) {
  const cleaned = input.replace(/[^\d.]/g, "");
  const parts = cleaned.split(".");
  const intPart = (parts[0] || "0").replace(/^0+(?=\d)/, "");
  if (parts.length === 1) return intPart || "0";
  const dec = (parts[1] || "").replace(/[^\d]/g, "").slice(0, 2);
  return `${intPart || "0"}.${dec}`;
}

export default function SuperAdminPlansPage() {
  const { show } = useToastStore();
  const t = useText(plansText);
  const c = useText(commonText);
  const pt = useText(planToolsText);
  const sp = useText(servicePackageText);
  const gt = useText(planGroupsText);
  const [groups, setGroups] = useState<PlanGroup[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  /** Main group whose plans are shown (group id, "none" = ungrouped). */
  const [activeGroupKey, setActiveGroupKey] = useState<string | null>(null);
  const [displayBusy, setDisplayBusy] = useState<number | null>(null);
  const [resetDraft, setResetDraft] = useState<PlanDefaults | null>(null);
  const lang = useLang();
  const n = (v: number) => formatNumber(v, lang);

  // tabs: "plans" | "trash"
  const [tab, setTab] = useState<"plans" | "groups" | "trash">("plans");

  const [rows, setRows] = useState<Plan[]>([]);
  const [orderCount, setOrderCount] = useState(0);
  const [trashRows, setTrashRows] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(false);

  const [q, setQ] = useState("");
  const [active, setActive] = useState<"all" | "1" | "0">("all");
  const [packageFilter, setPackageFilter] = useState<"" | ServicePackage>("");

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [form, setForm] = useState<PlanForm>(emptyForm);
  const [saving, setSaving] = useState(false);

  // price input as text (for formatting/sanitize)
  const [priceText, setPriceText] = useState("0");
  const [divisions, setDivisions] = useState<CatalogDivisionDto[]>([]);
  const [regBlocks, setRegBlocks] = useState<RegBlockDraft>({});
  const [initialForm, setInitialForm] = useState("");
  const isDirty =
    !editing || formSignature(form, priceText, regBlocks) !== initialForm;

  // confirm modal
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmMode, setConfirmMode] = useState<
    "trash" | "restore" | "permanent"
  >("trash");
  const [target, setTarget] = useState<Plan | null>(null);

  const modalTitle = useMemo(
    () => (editing ? t.editPlanTitle(String(editing.id)) : t.createPlanTitle),
    [editing, t],
  );

  async function loadPlans() {
    setLoading(true);
    try {
      const res = await fetchPlans({ q, active, service_package: packageFilter || undefined });
      setOrderCount(
        res?.meta?.totalPlans ??
          Math.max(
            (res?.data || []).length,
            ...(res?.data || []).map((p: Plan) => p.sortOrder ?? 0),
          ),
      );
      setRows(
        ((res?.data || []) as Plan[]).sort(
          (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id,
        ),
      );
    } catch (e: any) {
      show(e?.response?.data?.message || t.loadFailed, "error");
    } finally {
      setLoading(false);
    }
  }

  async function loadTrash() {
    setLoading(true);
    try {
      const res = await listTrashPlans();
      setTrashRows((res?.data || []) as Plan[]);
    } catch (e: any) {
      show(e?.response?.data?.message || t.trashLoadFailed, "error");
    } finally {
      setLoading(false);
    }
  }

  async function loadGroups() {
    setGroupsLoading(true);
    try {
      setGroups(await listPlanGroups());
    } catch (e: any) {
      show(e?.response?.data?.message || gt.loadFailed, "error");
    } finally {
      setGroupsLoading(false);
    }
  }

  async function load() {
    if (tab === "plans") await loadPlans();
    else if (tab === "groups") await loadGroups();
    else await loadTrash();
  }

  useEffect(() => {
    void loadGroups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    catalogDivisionApi
      .list()
      .then((res) => setDivisions(res?.data?.data || []))
      .catch(() => setDivisions([]));
  }, []);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (tab !== "plans") return;
    loadPlans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, active, packageFilter]);

  function openCreate() {
    setEditing(null);
    setForm({
      ...emptyForm,
      // Creating from a filtered list starts in that package.
      service_package: packageFilter || "FULL",
      sortOrder: orderCount + 1,
    });
    setPriceText("0");
    setRegBlocks({});
    setOpen(true);
  }

  function openEdit(p: Plan) {
    setEditing(p);
    const draft: PlanForm = {
      ...displayDraft(p),
      name: p.name ?? "",
      student_limit: Number(p.studentLimit ?? 0),
      user_limit: Number(p.userLimit ?? 0),
      duration_days: Number(p.durationDays ?? 0),
      price: Number(p.price ?? 0),
      is_active: p.isActive ? 1 : 0,
      service_package: normalizeServicePackage(p.servicePackage),
      group_id: p.groupId ?? null,
    };
    const price = String(Number(p.price ?? 0));
    const blocks = Object.fromEntries(
      (p.regBlocks || []).map((b) => [b.divisionId, String(b.blockSize)]),
    );
    setForm(draft);
    setPriceText(price);
    setRegBlocks(blocks);
    setInitialForm(formSignature(draft, price, blocks));
    setOpen(true);
  }

  function validate(): string | null {
    const priceNum = Number(priceText || 0);

    if (
      !Number.isInteger(form.sortOrder) ||
      form.sortOrder < 0 ||
      (form.accentColor &&
        !/^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(form.accentColor.trim())) ||
      [
        form.renewalPrice,
        form.extraStudentPriceFirst,
        form.extraStudentPriceRenewal,
      ].some((v) => v !== null && (!Number.isFinite(v) || v < 0)) ||
      (form.renewalPrice !== null && form.renewalPrice > priceNum)
    )
      return pt.invalid;
    if (!form.name.trim()) return t.errName;
    if (form.student_limit < 0) return t.errStudentLimit;
    if (form.user_limit < 0) return t.errUserLimit;
    if (form.duration_days <= 0) return t.errDuration;
    if (Number.isNaN(priceNum) || priceNum < 0) return t.errPrice;
    for (const d of websiteOnly ? [] : divisions) {
      const v = (regBlocks[d.id] || "").trim();
      if (v && (!/^\d+$/.test(v) || Number(v) > 100000)) return t.errRegBlock;
    }

    return null;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || (editing && !isDirty)) return;
    const err = validate();
    if (err) {
      show(err, "error");
      return;
    }

    setSaving(true);
    try {
      // Website plans: no student limit, extra-student prices or reg. blocks
      // (the backend enforces the same defaults).
      const payload = {
        ...form,
        ...displayPayload(form),
        ...(websiteOnly
          ? { student_limit: 0, extraStudentPriceFirst: null, extraStudentPriceRenewal: null }
          : {}),
        price: Number(priceText || 0),
      };
      const reg_block_sizes = websiteOnly
        ? []
        : divisions.map((d) => ({
            division_id: d.id,
            block_size: Number((regBlocks[d.id] || "").trim() || 0),
          }));

      if (editing) {
        const response = await updatePlan(editing.id, {
          ...payload,
          reg_block_sizes,
        });
        response?.warnings?.forEach((warning: string) => show(warning, "info"));
        show(t.updated, "success");
      } else {
        const response = await createPlan({ ...payload, reg_block_sizes });
        response?.warnings?.forEach((warning: string) => show(warning, "info"));
        show(t.created, "success");
      }

      setOpen(false);
      await loadPlans();
    } catch (e2: any) {
      show(e2?.response?.data?.message || t.saveFailed, "error");
    } finally {
      setSaving(false);
    }
  }

  async function changeDisplay(p: Plan, patch: Partial<PlanDisplayFields>) {
    setDisplayBusy(p.id);
    try {
      const response = await updatePlanDisplay(p.id, patch);
      response.warnings?.forEach((warning) => show(warning, "info"));
      await loadPlans();
      show(pt.visibilitySaved, "success");
    } catch {
      show(pt.failed, "error");
    } finally {
      setDisplayBusy(null);
    }
  }

  async function resetDefaults() {
    if (!editing) return;
    try {
      const defaults = await getPlanDefaults(editing.id);
      if (!defaults) {
        show(pt.noDefaults, "info");
        return;
      }
      setResetDraft(defaults);
    } catch {
      show(pt.failed, "error");
    }
  }

  async function onToggle(id: number) {
    try {
      await togglePlan(id);
      show(t.statusUpdated, "success");
      await loadPlans();
    } catch (e: any) {
      show(e?.response?.data?.message || t.toggleFailed, "error");
    }
  }

  function openConfirm(mode: "trash" | "restore" | "permanent", p: Plan) {
    setConfirmMode(mode);
    setTarget(p);
    setConfirmOpen(true);
  }

  async function runConfirmAction() {
    if (!target) return;
    setConfirmLoading(true);

    try {
      if (confirmMode === "trash") {
        await deletePlan(target.id);
        show(t.movedToTrash, "success");
        setConfirmOpen(false);
        await loadPlans();
      }

      if (confirmMode === "restore") {
        await restorePlan(target.id);
        show(t.restored, "success");
        setConfirmOpen(false);
        await loadTrash();
      }

      if (confirmMode === "permanent") {
        await permanentDeletePlan(target.id);
        show(t.permanentlyDeleted, "success");
        setConfirmOpen(false);
        await loadTrash();
      }
    } catch (e: any) {
      show(e?.response?.data?.message || t.actionFailed, "error");
    } finally {
      setConfirmLoading(false);
      setTarget(null);
    }
  }

  const websiteOnly = form.service_package === "WEBSITE_ONLY";

  const confirmTitle =
    confirmMode === "trash"
      ? t.confirmTrashTitle
      : confirmMode === "restore"
        ? t.confirmRestoreTitle
        : t.confirmPermanentTitle;

  const confirmMessage =
    confirmMode === "trash"
      ? t.confirmTrashMessage(target?.name ?? "")
      : confirmMode === "restore"
        ? t.confirmRestoreMessage(target?.name ?? "")
        : t.confirmPermanentMessage(target?.name ?? "");

  return (
    <div className="w-full">
      <SaPageHeader
        className="!mb-1"
        title={t.title}
        subtitle={t.catalogHint}
        actions={
          tab === "plans" ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-emerald-600/20 hover:bg-emerald-700 sm:flex-none"
            >
              {t.newPlan}
            </button>
          ) : undefined
        }
      >
        <SaTabs
          value={tab}
          onChange={setTab}
          items={[
            { value: "plans" as typeof tab, label: t.tabPlans },
            { value: "groups" as typeof tab, label: gt.tabGroups },
            { value: "trash" as typeof tab, label: t.tabTrash },
          ]}
        />
      </SaPageHeader>

      {/* Filters (Plans tab only) */}
      {tab === "plans" && (
        <div className="mt-5 grid gap-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <label className="mb-1 block text-xs text-gray-600 dark:text-slate-400">
              {t.search}
            </label>
            <div className="flex items-center gap-2 rounded-xl border bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
              <Search
                size={17}
                aria-hidden="true"
                className="shrink-0 text-slate-400"
              />
              <input
                className="w-full bg-transparent text-sm outline-none dark:text-slate-100"
                placeholder={t.searchPlaceholder}
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-xs text-gray-600 dark:text-slate-400">
              {t.status}
            </label>
            <select
              className="w-full rounded-xl border bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              value={active}
              onChange={(e) => setActive(e.target.value as "all" | "1" | "0")}
            >
              <option value="all">{t.all}</option>
              <option value="1">{t.active}</option>
              <option value="0">{t.inactive}</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="plans-package-filter"
              className="mb-1 block text-xs text-gray-600 dark:text-slate-400"
            >
              {sp.colPackage}
            </label>
            <select
              id="plans-package-filter"
              aria-label={sp.filterByPackage}
              className="w-full rounded-xl border bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              value={packageFilter}
              onChange={(e) => setPackageFilter(e.target.value as "" | ServicePackage)}
            >
              <option value="">{sp.allPackages}</option>
              <option value="FULL">{sp.fullTitle}</option>
              <option value="WEBSITE_ONLY">{sp.websiteTitle}</option>
            </select>
          </div>

          <div className="md:col-span-4 flex items-end gap-2">
            <button
              onClick={load}
              disabled={loading}
              className="rounded-xl border bg-white px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {loading ? c.loading : t.refresh}
            </button>

            <div className="text-xs text-gray-500 dark:text-slate-400">
              {t.total}:{" "}
              <span className="font-medium text-gray-800 dark:text-slate-100">
                {n(rows.length)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Trash summary */}
      {tab === "trash" && (
        <div className="mt-5 flex items-center justify-between">
          <button
            onClick={load}
            disabled={loading}
            className="rounded-xl border bg-white px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            {loading ? c.loading : t.refreshTrash}
          </button>

          <div className="text-xs text-gray-500 dark:text-slate-400">
            {t.totalTrash}:{" "}
            <span className="font-medium text-gray-800 dark:text-slate-100">
              {n(trashRows.length)}
            </span>
          </div>
        </div>
      )}

      {tab === "plans" && (
        <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-4">
          {[
            {
              label: t.total,
              value: rows.length,
              icon: LayoutGrid,
              color: "text-indigo-500 bg-indigo-50 dark:bg-indigo-950/40",
            },
            {
              label: t.active,
              value: rows.filter((p) => !!p.isActive).length,
              icon: CheckCircle2,
              color: "text-emerald-500 bg-emerald-50 dark:bg-emerald-950/40",
            },
            {
              label: t.featuredCount,
              value: rows.filter((p) => !!p.isFeatured).length,
              icon: Sparkles,
              color: "text-amber-500 bg-amber-50 dark:bg-amber-950/40",
            },
          ].map(({ label, value, icon: Icon, color }) => (
            <div
              key={label}
              className="flex min-w-0 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 sm:p-4"
            >
              <span className={"hidden rounded-xl p-2.5 sm:block " + color}>
                <Icon size={20} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {label}
                </p>
                <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                  {loading ? "—" : n(value)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
      {tab === "groups" && (
        <PlanGroupsPanel
          groups={groups}
          loading={groupsLoading}
          onChanged={async () => {
            await Promise.all([loadGroups(), loadPlans()]);
          }}
        />
      )}

      {tab === "plans" && !loading && rows.length > 0 && (() => {
        // Main groups (1-500, 501-1000 …) on top; the chosen group's plans
        // below as cards. A stale choice (filtered away) falls back to the first.
        const buckets = groupPlans(rows, groups);
        const keyOf = (b: (typeof buckets)[number]) => (b.group ? String(b.group.id) : "none");
        const current = buckets.find((b) => keyOf(b) === activeGroupKey) ?? buckets[0];
        return (
          <div className="mt-6">
            <div role="tablist" aria-label={gt.tabGroups} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {buckets.map((bucket) => {
                const key = keyOf(bucket);
                const on = bucket === current;
                const accent = planAccent(bucket.group?.accentColor, bucket.group?.sortOrder ?? undefined);
                const limits = bucket.plans.map((p) => p.studentLimit);
                const prices = bucket.plans.map((p) => Number(p.price ?? 0));
                const full = bucket.plans.every((p) => normalizeServicePackage(p.servicePackage) === "FULL");
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setActiveGroupKey(key)}
                    className={
                      "relative overflow-hidden rounded-2xl border p-4 text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 " +
                      (on
                        ? "text-white shadow-lg"
                        : "border-slate-200 bg-white hover:-translate-y-0.5 hover:shadow-md dark:border-slate-700 dark:bg-slate-900")
                    }
                    style={on ? { backgroundColor: accent, borderColor: accent } : { borderTop: `4px solid ${accent}` }}
                  >
                    <span
                      className={"block text-xl font-bold " + (on ? "" : "text-slate-900 dark:text-slate-100")}
                    >
                      {bucket.group ? (lang === "bn" ? bucket.group.nameBn || bucket.group.name : bucket.group.name) : gt.ungrouped}
                    </span>
                    <span className={"mt-1 block text-xs " + (on ? "text-white/85" : "text-slate-500 dark:text-slate-400")}>
                      {gt.planCount(n(bucket.plans.length))}
                      {full && " · " + gt.range(n(Math.min(...limits)), n(Math.max(...limits)))}
                    </span>
                    <span className={"mt-2 block text-sm font-semibold tabular-nums " + (on ? "" : "text-slate-700 dark:text-slate-200")}>
                      {gt.priceRange(fmtMoney(Math.min(...prices)), fmtMoney(Math.max(...prices)))}
                    </span>
                  </button>
                );
              })}
            </div>

            {current && (
              <div role="tabpanel" className="mt-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {current.group
                      ? lang === "bn" ? current.group.nameBn || current.group.name : current.group.name
                      : gt.ungrouped}
                    <span className="ms-2 text-sm font-normal text-slate-500 dark:text-slate-400">
                      {gt.planCount(n(current.plans.length))}
                    </span>
                  </h2>
                  {current.group && (
                    <button
                      type="button"
                      onClick={() => setTab("groups")}
                      className="inline-flex items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <Pencil size={14} aria-hidden="true" />
                      {gt.edit}
                    </button>
                  )}
                </div>
                <div className="grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {current.plans.map((p) => (
                    <PlanManagementCard
                      key={p.id}
                      plan={p}
                      divisions={divisions}
                      trash={false}
                      busy={displayBusy !== null}
                      orderCount={orderCount}
                      onEdit={() => openEdit(p)}
                      onToggle={() => void onToggle(p.id)}
                      onTrash={() => openConfirm("trash", p)}
                      onRestore={() => openConfirm("restore", p)}
                      onPermanent={() => openConfirm("permanent", p)}
                      onDisplay={(patch) => void changeDisplay(p, patch)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      <div
        className={
          tab === "groups" || (tab === "plans" && !loading && rows.length > 0)
            ? "hidden"
            : "mt-6 grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
        }
        aria-busy={loading}
      >
        {loading
          ? Array.from({ length: 6 }, (_, index) => (
              <div
                key={index}
                className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900"
              >
                <SkeletonList items={4} />
              </div>
            ))
          : (tab === "trash" ? trashRows : []).map((p) => (
              <PlanManagementCard
                key={p.id}
                plan={p}
                divisions={divisions}
                trash={tab === "trash"}
                busy={displayBusy !== null}
                orderCount={orderCount}
                onEdit={() => openEdit(p)}
                onToggle={() => void onToggle(p.id)}
                onTrash={() => openConfirm("trash", p)}
                onRestore={() => openConfirm("restore", p)}
                onPermanent={() => openConfirm("permanent", p)}
                onDisplay={(patch) => void changeDisplay(p, patch)}
              />
            ))}
        {!loading && (tab === "plans" ? rows : trashRows).length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900">
            <Package
              size={32}
              className="mx-auto mb-4 text-slate-300"
              aria-hidden="true"
            />
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              {tab === "plans" ? t.noPlans : t.trashEmpty}
            </p>
            <p className="mt-2 text-sm text-slate-400">
              {tab === "plans" ? t.noPlansHint : t.trashEmptyHint}
            </p>
            {tab === "plans" && (
              <button
                type="button"
                onClick={openCreate}
                className="mt-5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                {t.newPlan}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      <Modal
        open={open}
        title={modalTitle}
        onClose={() => {
          if (!saving) setOpen(false);
        }}
        maxWidthClassName="max-w-6xl"
      >
        <form
          onSubmit={onSubmit}
          className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px]"
        >
          <div className="grid gap-4">
            <fieldset className="grid gap-2">
              <legend className="text-xs text-gray-600 dark:text-slate-400">
                {sp.sectionTitle}
              </legend>
              <div role="radiogroup" aria-label={sp.sectionTitle} className="grid grid-cols-2 gap-2">
                {SERVICE_PACKAGES.map((pkg) => {
                  const on = form.service_package === pkg;
                  const Icon = pkg === "WEBSITE_ONLY" ? Globe2 : LayoutGrid;
                  return (
                    <button
                      key={pkg}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() =>
                        setForm({
                          ...form,
                          service_package: pkg,
                          // A group belongs to one package.
                          group_id:
                            groups.find((g) => g.id === form.group_id)?.servicePackage === pkg
                              ? form.group_id
                              : null,
                        })
                      }
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-start text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        on
                          ? pkg === "WEBSITE_ONLY"
                            ? "border-cyan-500 bg-cyan-50 text-cyan-800 ring-1 ring-cyan-500 dark:bg-cyan-950/40 dark:text-cyan-200"
                            : "border-indigo-500 bg-indigo-50 text-indigo-800 ring-1 ring-indigo-500 dark:bg-indigo-950/40 dark:text-indigo-200"
                          : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      }`}
                    >
                      <Icon size={17} aria-hidden="true" className="shrink-0" />
                      {pkg === "WEBSITE_ONLY" ? sp.websiteTitle : sp.fullTitle}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-gray-500 dark:text-slate-400">
                {websiteOnly ? sp.websitePlanNoLimits : sp.planPackageHint}
              </p>
            </fieldset>

            <div className="grid gap-2">
              <label htmlFor="plan-name" className="text-xs text-gray-600">
                {t.planName}
              </label>
              <input
                id="plan-name"
                className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                placeholder={t.planNamePlaceholder}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            <div className="grid gap-2">
              <label htmlFor="plan-group" className="text-xs text-gray-600">
                {gt.groupField}
              </label>
              <select
                id="plan-group"
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                value={form.group_id ?? ""}
                onChange={(e) =>
                  setForm({ ...form, group_id: e.target.value ? Number(e.target.value) : null })
                }
              >
                <option value="">{gt.noGroupOption}</option>
                {groups
                  .filter((g) => g.servicePackage === form.service_package)
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {lang === "bn" ? g.nameBn || g.name : g.name}
                    </option>
                  ))}
              </select>
              <p className="text-[11px] text-gray-500 dark:text-slate-400">{gt.groupFieldHint}</p>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {!websiteOnly && (
              <div className="grid gap-2">
                <label
                  htmlFor="plan-student-limit"
                  className="text-xs text-gray-600"
                >
                  {t.studentLimit}
                </label>
                <input
                  id="plan-student-limit"
                  type="number"
                  className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                  value={form.student_limit}
                  onChange={(e) =>
                    setForm({ ...form, student_limit: Number(e.target.value) })
                  }
                />
              </div>
              )}

              <div className="grid gap-2">
                <label
                  htmlFor="plan-duration"
                  className="text-xs text-gray-600"
                >
                  {t.durationDays}
                </label>
                <input
                  id="plan-duration"
                  type="number"
                  className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                  value={form.duration_days}
                  onChange={(e) =>
                    setForm({ ...form, duration_days: Number(e.target.value) })
                  }
                />
              </div>

              <div className="grid gap-2">
                <label
                  htmlFor="plan-first-price"
                  className="text-xs text-gray-600"
                >
                  {pt.firstPrice}{" "}
                  <span className="text-[11px] text-gray-400">
                    (৳ {fmtMoney(priceText)})
                  </span>
                </label>
                <input
                  id="plan-first-price"
                  inputMode="decimal"
                  className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                  value={priceText}
                  onChange={(e) =>
                    setPriceText(sanitizePriceText(e.target.value))
                  }
                  onBlur={() => {
                    const n = Number(priceText || 0);
                    setPriceText(String(Number.isNaN(n) ? 0 : n));
                  }}
                />
              </div>
            </div>

            <PlanEditorFields
              websiteOnly={websiteOnly}
              orderCount={orderCount + (editing ? 0 : 1)}
              value={form}
              onChange={(patch) =>
                setForm((current) => ({ ...current, ...patch }))
              }
            />
            {editing && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void resetDefaults()}
                className="justify-self-start rounded-lg border px-3 py-2 text-sm dark:border-slate-600 dark:text-slate-200"
              >
                {pt.reset}
              </button>
            )}
            {!websiteOnly && divisions.length > 0 && (
              <div className="grid gap-2 rounded-xl border p-3 dark:border-slate-700">
                <div>
                  <div className="text-sm font-medium text-gray-800 dark:text-slate-200">
                    {t.regBlockTitle}
                  </div>
                  <p className="mt-0.5 text-[11px] text-gray-500 dark:text-slate-400">
                    {t.regBlockHint}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  {divisions.map((d) => (
                    <div key={d.id} className="grid gap-1">
                      <label className="truncate text-xs text-gray-600 dark:text-slate-400">
                        {d.label || d.name}
                        <span className="ms-1 text-[10px] text-gray-400 dark:text-slate-500">
                          (
                          {
                            INSTITUTION_TYPE_LABELS[
                              d.institution_type ?? "MADRASA"
                            ][lang]
                          }
                          )
                        </span>
                      </label>
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        placeholder="0"
                        className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                        value={regBlocks[d.id] ?? ""}
                        onChange={(e) =>
                          setRegBlocks({ ...regBlocks, [d.id]: e.target.value })
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={!!form.is_active}
                onChange={(e) =>
                  setForm({ ...form, is_active: e.target.checked ? 1 : 0 })
                }
              />
              <span className="text-gray-700">{t.active}</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-xl border bg-white px-4 py-2 text-sm hover:bg-gray-50"
              >
                {c.cancel}
              </button>

              {isDirty && (
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? c.saving : editing ? c.update : c.create}
                </button>
              )}
            </div>
          </div>
          <aside className="min-w-0 space-y-3 lg:sticky lg:top-0">
            <h3 className="text-sm font-semibold dark:text-slate-100">
              {pt.preview}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {pt.previewHint}
            </p>
            <PlanCard
              preview
              plan={{
                ...form,
                studentLimit: websiteOnly ? 0 : form.student_limit,
                price: Number(priceText || 0),
                servicePackage: form.service_package,
              }}
            />
          </aside>
        </form>
      </Modal>

      <ConfirmModal
        open={!!resetDraft}
        title={pt.resetTitle}
        message={pt.resetMessage}
        confirmText={pt.reset}
        onClose={() => setResetDraft(null)}
        onConfirm={() => {
          if (!resetDraft) return;
          setForm({
            ...displayDraft(resetDraft),
            name: resetDraft.name,
            student_limit: resetDraft.studentLimit,
            user_limit: 0,
            duration_days: resetDraft.durationDays,
            price: Number(resetDraft.price),
            is_active: resetDraft.isActive ? 1 : 0,
            service_package: normalizeServicePackage(resetDraft.servicePackage),
            // Defaults carry no group: keep the one chosen.
            group_id: form.group_id,
          });
          setPriceText(String(resetDraft.price));
          setResetDraft(null);
        }}
      />
      {/* Confirm Modal */}
      <ConfirmModal
        open={confirmOpen}
        title={confirmTitle}
        message={confirmMessage}
        confirmText={
          confirmMode === "trash"
            ? t.moveToTrash
            : confirmMode === "restore"
              ? t.restore
              : t.permanentDelete
        }
        cancelText={c.cancel}
        danger={confirmMode === "permanent"}
        loading={confirmLoading}
        onClose={() => {
          if (confirmLoading) return;
          setConfirmOpen(false);
          setTarget(null);
        }}
        onConfirm={runConfirmAction}
      />
    </div>
  );
}
