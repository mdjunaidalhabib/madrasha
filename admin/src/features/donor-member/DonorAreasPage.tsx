import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, MapPin, Pencil, Plus, RefreshCw, Trash2, UserCog } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorMemberApi } from "../../services/donorMemberApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import type { DonorArea, DonorCollector } from "./donorMember.types";
import { btn, EmptyPanel, field, FormField, PageHeading, panel, SelectField, Spinner, ToggleSwitch } from "./components/DonorBits";
import { ActivePill } from "./components/DonorOpsBits";

type Draft = { id: number | null; name: string; defaultCollectorId: string; isActive: boolean };

const blankDraft = (): Draft => ({ id: null, name: "", defaultCollectorId: "", isActive: true });

export default function DonorAreasPage() {
  const t = useText(donorMemberText);
  const o = useText(donorOpsText);
  const a = o.areas;
  const lang = useLang();
  const [areas, setAreas] = useState<DonorArea[]>([]);
  const [collectors, setCollectors] = useState<DonorCollector[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [assigning, setAssigning] = useState<DonorArea | null>(null);
  const [reordering, setReordering] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [areaList, collectorList] = await Promise.all([donorMemberApi.areas(), donorMemberApi.collectors().catch(() => [] as DonorCollector[])]);
      setAreas(areaList);
      setCollectors(collectorList);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const move = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= areas.length || reordering) return;
    const next = [...areas];
    [next[index], next[target]] = [next[target], next[index]];
    const previous = areas;
    setAreas(next);
    setReordering(true);
    try {
      await donorMemberApi.reorderAreas(next.map((area) => area.id));
      useToastStore.getState().show(o.common.orderSaved, "success");
    } catch {
      setAreas(previous);
    } finally {
      setReordering(false);
    }
  };

  const remove = (area: DonorArea) => {
    if (area.memberCount > 0) {
      useToastStore.getState().show(a.deleteBlocked(localizeDigits(area.memberCount, lang)), "error");
      return;
    }
    useConfirmStore.getState().show({
      title: a.deleteTitle,
      message: a.deleteMessage(area.name),
      confirmText: t.detail.confirmDelete,
      danger: true,
      onConfirm: async () => {
        try {
          await donorMemberApi.removeArea(area.id);
          useToastStore.getState().show(a.deleted, "success");
          setAreas((prev) => prev.filter((item) => item.id !== area.id));
        } catch {
          // interceptor toasts (409 - members still use it)
        }
      },
    });
  };

  return (
    <div className="mx-auto w-full max-w-[1080px] space-y-5 pb-8">
      <PageHeading
        title={a.title}
        subtitle={a.subtitle}
        backTo="/donor-members"
        backLabel={t.common.backToList}
        actions={
          <button type="button" className={btn.primary} onClick={() => setDraft(blankDraft())}>
            <Plus size={17} aria-hidden="true" />
            {a.add}
          </button>
        }
      />

      <section className={`${panel} overflow-hidden`}>
        {loading ? (
          <RowsSkeleton />
        ) : error ? (
          <EmptyPanel
            icon={RefreshCw}
            title={t.common.loadFailed}
            action={
              <button type="button" className={btn.secondary} onClick={() => void load()}>
                <RefreshCw size={15} aria-hidden="true" />
                {t.common.retry}
              </button>
            }
          />
        ) : areas.length === 0 ? (
          <EmptyPanel
            icon={MapPin}
            title={a.empty}
            hint={a.emptyHint}
            action={
              <button type="button" className={btn.primary} onClick={() => setDraft(blankDraft())}>
                <Plus size={17} aria-hidden="true" />
                {a.add}
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-[15px]">
              <thead>
                <tr className="bg-slate-50 text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                  <th className="w-14 py-3 ps-5 text-start font-medium">#</th>
                  <th className="px-4 py-3 text-start font-medium">{a.col.name}</th>
                  <th className="px-4 py-3 text-start font-medium">{a.col.collector}</th>
                  <th className="px-4 py-3 text-start font-medium">{a.col.members}</th>
                  <th className="px-4 py-3 text-start font-medium">{a.col.status}</th>
                  <th className="py-3 pe-5 ps-4 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody>
                {areas.map((area, index) => (
                  <tr key={area.id || area.name} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-3 ps-5 tabular-nums text-slate-500 dark:text-slate-400">{localizeDigits(String(index + 1).padStart(2, "0"), lang)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{area.name}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {area.defaultCollector?.name || <span className="text-slate-400">{t.common.dash}</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{o.common.members(localizeDigits(area.memberCount, lang))}</td>
                    <td className="px-4 py-3">
                      <ActivePill active={area.isActive} />
                    </td>
                    <td className="py-2 pe-4 ps-4">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          className={btn.icon}
                          title={a.assign}
                          aria-label={a.assign}
                          disabled={!area.memberCount || !collectors.length}
                          onClick={() => setAssigning(area)}
                        >
                          <UserCog size={16} />
                        </button>
                        <button type="button" className={btn.icon} title={o.common.moveUp} aria-label={o.common.moveUp} disabled={index === 0 || reordering} onClick={() => void move(index, -1)}>
                          <ArrowUp size={16} />
                        </button>
                        <button
                          type="button"
                          className={btn.icon}
                          title={o.common.moveDown}
                          aria-label={o.common.moveDown}
                          disabled={index === areas.length - 1 || reordering}
                          onClick={() => void move(index, 1)}
                        >
                          <ArrowDown size={16} />
                        </button>
                        <button
                          type="button"
                          className={btn.icon}
                          title={t.common.edit}
                          aria-label={t.common.edit}
                          onClick={() =>
                            setDraft({
                              id: area.id,
                              name: area.name,
                              defaultCollectorId: area.defaultCollector ? String(area.defaultCollector.id) : "",
                              isActive: area.isActive,
                            })
                          }
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          className={`${btn.icon} hover:!bg-rose-50 hover:!text-rose-600 dark:hover:!bg-rose-950/40`}
                          title={t.common.delete}
                          aria-label={t.common.delete}
                          onClick={() => remove(area)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <AreaDialog draft={draft} collectors={collectors} onClose={() => setDraft(null)} onSaved={() => void load()} />
      <AssignCollectorDialog area={assigning} collectors={collectors} onClose={() => setAssigning(null)} onDone={() => void load()} />
    </div>
  );
}

function RowsSkeleton() {
  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <div className="h-4 w-40 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
          <div className="h-4 w-24 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
          <div className="ms-auto h-9 w-24 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
        </div>
      ))}
    </div>
  );
}

function AreaDialog({
  draft,
  collectors,
  onClose,
  onSaved,
}: {
  draft: Draft | null;
  collectors: DonorCollector[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useText(donorMemberText);
  const o = useText(donorOpsText);
  const a = o.areas;
  const [form, setForm] = useState<Draft>(blankDraft);
  const [nameError, setNameError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (draft) {
      setForm(draft);
      setNameError("");
      setBusy(false);
    }
  }, [draft]);

  if (!draft) return null;
  const isNew = draft.id === null;
  const options = collectors.filter((c) => c.isActive || String(c.id) === form.defaultCollectorId);

  const submit = async () => {
    if (!form.name.trim()) {
      setNameError(t.form.required);
      return;
    }
    const body = { name: form.name.trim(), defaultCollectorId: form.defaultCollectorId ? Number(form.defaultCollectorId) : null, isActive: form.isActive };
    setBusy(true);
    try {
      if (isNew) await donorMemberApi.createArea(body);
      else await donorMemberApi.updateArea(draft.id as number, body);
      useToastStore.getState().show(isNew ? a.created : a.updated, "success");
      onSaved();
      onClose();
    } catch {
      // interceptor toasts (e.g. duplicate name)
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={isNew ? a.addTitle : a.editTitle} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-lg">
      <div className="space-y-4">
        <FormField label={a.name} required error={nameError}>
          <input
            className={`${field.input} ${nameError ? field.invalid : ""}`}
            autoFocus
            maxLength={120}
            value={form.name}
            placeholder={a.namePlaceholder}
            onChange={(e) => {
              setNameError("");
              setForm((prev) => ({ ...prev, name: e.target.value }));
            }}
          />
        </FormField>
        <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          <span>{a.defaultCollector}</span>
          <SelectField value={form.defaultCollectorId} onChange={(v) => setForm((prev) => ({ ...prev, defaultCollectorId: v }))} ariaLabel={a.defaultCollector}>
            <option value="">{a.noDefault}</option>
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{a.defaultCollectorHint}</span>
        </div>
        <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
          <span className="min-w-0">
            <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{o.common.active}</span>
            <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{a.activeHint}</span>
          </span>
          <ToggleSwitch checked={form.isActive} onChange={(v) => setForm((prev) => ({ ...prev, isActive: v }))} label={o.common.active} />
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" className={btn.secondary} onClick={onClose} disabled={busy}>
            {t.common.cancel}
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={busy}>
            {busy && <Spinner light />}
            {busy ? t.common.saving : t.common.save}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function AssignCollectorDialog({
  area,
  collectors,
  onClose,
  onDone,
}: {
  area: DonorArea | null;
  collectors: DonorCollector[];
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useText(donorMemberText);
  const a = useText(donorOpsText).areas;
  const o = useText(donorOpsText).common;
  const lang = useLang();
  const [collectorId, setCollectorId] = useState("");
  const [onlyUnassigned, setOnlyUnassigned] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!area) return;
    setCollectorId(area.defaultCollector ? String(area.defaultCollector.id) : "");
    setOnlyUnassigned(true);
    setError("");
    setBusy(false);
  }, [area]);

  if (!area) return null;

  const submit = async () => {
    if (!collectorId) {
      setError(t.form.required);
      return;
    }
    setBusy(true);
    try {
      const updated = await donorMemberApi.assignAreaCollector(area.id, { collectorId: Number(collectorId), onlyUnassigned });
      useToastStore.getState().show(updated !== null ? a.assignedCount(localizeDigits(updated, lang)) : a.assigned, "success");
      onDone();
      onClose();
    } catch {
      // interceptor toasts
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={a.assignTitle} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-md">
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">{a.assignMessage(area.name, localizeDigits(area.memberCount, lang))}</p>
        <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          <span>
            {o.collector} <span className="text-rose-600 dark:text-rose-400">*</span>
          </span>
          <SelectField
            value={collectorId}
            invalid={!!error}
            onChange={(v) => {
              setError("");
              setCollectorId(v);
            }}
            ariaLabel={o.collector}
          >
            <option value="">{o.selectCollector}</option>
            {collectors
              .filter((c) => c.isActive)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </SelectField>
          {error && <span className="text-xs font-normal text-rose-600 dark:text-rose-400">{error}</span>}
        </div>
        <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
          <span className="min-w-0">
            <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{a.onlyUnassigned}</span>
            <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{a.onlyUnassignedHint}</span>
          </span>
          <ToggleSwitch checked={onlyUnassigned} onChange={setOnlyUnassigned} label={a.onlyUnassigned} />
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" className={btn.secondary} onClick={onClose} disabled={busy}>
            {t.common.cancel}
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={busy}>
            {busy && <Spinner light />}
            {a.assignSubmit}
          </button>
        </div>
      </div>
    </Modal>
  );
}
