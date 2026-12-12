import { useState } from "react";
import { Layers3, Pencil, Trash2 } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import ConfirmModal from "@madrasha/shared-ui/src/components/ui/ConfirmModal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { planAccent } from "@madrasha/shared-ui/src/components/plans/plan-colors";
import { commonText, formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import {
  createPlanGroup,
  deletePlanGroup,
  updatePlanGroup,
  SERVICE_PACKAGES,
  type PlanGroup,
  type PlanGroupPayload,
  type ServicePackage,
} from "../../../services/superAdminApi";
import { servicePackageText } from "../../../components/super-admin/servicePackage.text";
import { planGroupsText } from "./planGroups.text";

type Draft = Required<Omit<PlanGroupPayload, "nameBn" | "tagline" | "taglineBn" | "accentColor">> & {
  nameBn: string;
  tagline: string;
  taglineBn: string;
  accentColor: string;
};

const inputCls =
  "w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const labelCls = "text-xs text-gray-600 dark:text-slate-400";

/** "গ্রুপ" tab of the Plans page: list, create, edit and delete plan groups. */
export default function PlanGroupsPanel({
  groups,
  loading,
  onChanged,
}: {
  groups: PlanGroup[];
  loading: boolean;
  onChanged: () => Promise<void> | void;
}) {
  const t = useText(planGroupsText);
  const c = useText(commonText);
  const sp = useText(servicePackageText);
  const lang = useLang();
  const { show } = useToastStore();
  const [editing, setEditing] = useState<PlanGroup | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [target, setTarget] = useState<PlanGroup | null>(null);
  const [deleting, setDeleting] = useState(false);

  function open(group: PlanGroup | null) {
    setEditing(group);
    setDraft({
      name: group?.name ?? "",
      nameBn: group?.nameBn ?? "",
      tagline: group?.tagline ?? "",
      taglineBn: group?.taglineBn ?? "",
      accentColor: group?.accentColor ?? "",
      sortOrder: group?.sortOrder ?? Math.max(0, ...groups.map((g) => g.sortOrder)) + 1,
      servicePackage: group?.servicePackage ?? "FULL",
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || saving) return;
    if (!draft.name.trim()) return show(t.errName, "error");
    if (draft.accentColor.trim() && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(draft.accentColor.trim()))
      return show(t.errColor, "error");
    setSaving(true);
    try {
      const payload: PlanGroupPayload = {
        ...draft,
        name: draft.name.trim(),
        accentColor: draft.accentColor.trim() || null,
      };
      if (editing) await updatePlanGroup(editing.id, payload);
      else await createPlanGroup(payload);
      show(editing ? t.updated : t.created, "success");
      setDraft(null);
      await onChanged();
    } catch (err: any) {
      show(err?.response?.data?.message || t.failed, "error");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!target) return;
    setDeleting(true);
    try {
      await deletePlanGroup(target.id);
      show(t.deleted, "success");
      setTarget(null);
      await onChanged();
    } catch (err: any) {
      show(err?.response?.data?.message || t.failed, "error");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-slate-500 dark:text-slate-400">{t.groupsHint}</p>
        <button
          type="button"
          onClick={() => open(null)}
          className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700"
        >
          {t.newGroup}
        </button>
      </div>

      <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
        {loading ? (
          <p className="p-6 text-sm text-slate-500">{c.loading}</p>
        ) : groups.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Layers3 size={30} className="mx-auto mb-3 text-slate-300" aria-hidden="true" />
            <p className="font-semibold text-slate-700 dark:text-slate-200">{t.noGroups}</p>
            <p className="mt-1 text-sm text-slate-400">{t.noGroupsHint}</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {groups.map((group) => {
              const accent = planAccent(group.accentColor, group.sortOrder);
              return (
                <li key={group.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: accent }} aria-hidden="true" />
                  <span className="w-8 shrink-0 text-sm tabular-nums text-slate-400">
                    {formatNumber(group.sortOrder, lang)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-900 dark:text-slate-100">
                      {lang === "bn" ? group.nameBn || group.name : group.name}
                    </span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                      {(lang === "bn" ? group.taglineBn || group.tagline : group.tagline || group.taglineBn) || "—"}
                    </span>
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {group.servicePackage === "WEBSITE_ONLY" ? sp.websiteTitle : sp.fullTitle}
                  </span>
                  <span className="w-24 text-end text-sm tabular-nums text-slate-600 dark:text-slate-300">
                    {t.planCount(formatNumber(group.planCount ?? 0, lang))}
                  </span>
                  <span className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => open(group)}
                      aria-label={`${t.edit}: ${group.name}`}
                      className="rounded-lg border p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTarget(group)}
                      aria-label={`${t.delete}: ${group.name}`}
                      className="rounded-lg border p-2 text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Modal
        open={!!draft}
        title={editing ? t.editTitle(editing.name) : t.createTitle}
        onClose={() => !saving && setDraft(null)}
        maxWidthClassName="max-w-2xl"
      >
        {draft && (
          <form onSubmit={save} className="grid gap-4">
            <div className="grid gap-3 md:grid-cols-2">
              {(
                [
                  ["name", t.name],
                  ["nameBn", t.nameBn],
                  ["tagline", t.tagline],
                  ["taglineBn", t.taglineBn],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="grid gap-1.5">
                  <label htmlFor={`plan-group-${key}`} className={labelCls}>{label}</label>
                  <input
                    id={`plan-group-${key}`}
                    className={inputCls}
                    value={draft[key]}
                    onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                  />
                </div>
              ))}
              <div className="grid gap-1.5">
                <label htmlFor="plan-group-color" className={labelCls}>{t.color}</label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    aria-label={t.color}
                    className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border dark:border-slate-700"
                    value={/^#[0-9a-f]{6}$/i.test(draft.accentColor) ? draft.accentColor : "#334155"}
                    onChange={(e) => setDraft({ ...draft, accentColor: e.target.value })}
                  />
                  <input
                    id="plan-group-color"
                    className={inputCls}
                    placeholder="#047857"
                    value={draft.accentColor}
                    onChange={(e) => setDraft({ ...draft, accentColor: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="plan-group-order" className={labelCls}>{t.order}</label>
                <input
                  id="plan-group-order"
                  type="number"
                  min={0}
                  className={inputCls}
                  value={draft.sortOrder}
                  onChange={(e) => setDraft({ ...draft, sortOrder: Math.max(0, Number(e.target.value) || 0) })}
                />
              </div>
              <div className="grid gap-1.5 md:col-span-2">
                <label htmlFor="plan-group-package" className={labelCls}>{t.package}</label>
                <select
                  id="plan-group-package"
                  className={inputCls}
                  value={draft.servicePackage}
                  onChange={(e) => setDraft({ ...draft, servicePackage: e.target.value as ServicePackage })}
                >
                  {SERVICE_PACKAGES.map((pkg) => (
                    <option key={pkg} value={pkg}>
                      {pkg === "WEBSITE_ONLY" ? sp.websiteTitle : sp.fullTitle}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="rounded-xl border px-4 py-2 text-sm dark:border-slate-700 dark:text-slate-200"
              >
                {c.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {saving ? c.saving : editing ? c.update : c.create}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        open={!!target}
        title={t.deleteTitle}
        message={t.deleteMessage(target?.name ?? "")}
        confirmText={t.delete}
        cancelText={c.cancel}
        danger
        loading={deleting}
        onClose={() => !deleting && setTarget(null)}
        onConfirm={remove}
      />
    </div>
  );
}
