import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, Layers, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { formatNumber, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorMemberApi } from "../../services/donorMemberApi";
import { useAccountOptions } from "../accounts/useAccountOptions";
import { donorMemberText } from "./donorMember.text";
import { DONOR_FREQUENCIES, type DonorFrequency, type DonorMemberType } from "./donorMember.types";
import { toAsciiNumber } from "./donorMemberFormat";
import { btn, EmptyPanel, field, FormField, PageHeading, panel, SelectField, Spinner, ToggleSwitch } from "./components/DonorBits";

type Draft = {
  id: number | null;
  name: string;
  frequency: DonorFrequency;
  defaultAmount: string;
  fundName: string;
  categoryName: string;
  isActive: boolean;
};

const blankDraft = (): Draft => ({ id: null, name: "", frequency: "MONTHLY", defaultAmount: "", fundName: "", categoryName: "", isActive: true });

export default function DonorMemberTypesPage() {
  const t = useText(donorMemberText);
  const tt = t.types;
  const lang = useLang();
  const [types, setTypes] = useState<DonorMemberType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reordering, setReordering] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const list = await donorMemberApi.types();
      setTypes([...list].sort((a, b) => a.sortOrder - b.sortOrder));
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
    if (target < 0 || target >= types.length || reordering) return;
    const next = [...types];
    [next[index], next[target]] = [next[target], next[index]];
    const previous = types;
    setTypes(next);
    setReordering(true);
    try {
      await donorMemberApi.reorderTypes(next.map((type) => type.id));
      useToastStore.getState().show(tt.orderSaved, "success");
    } catch {
      setTypes(previous);
    } finally {
      setReordering(false);
    }
  };

  const remove = (type: DonorMemberType) => {
    if (type.memberCount > 0) {
      useToastStore.getState().show(tt.deleteBlocked(localizeDigits(type.memberCount, lang)), "error");
      return;
    }
    useConfirmStore.getState().show({
      title: tt.deleteTitle,
      message: tt.deleteMessage(type.name),
      confirmText: t.detail.confirmDelete,
      danger: true,
      onConfirm: async () => {
        try {
          await donorMemberApi.removeType(type.id);
          useToastStore.getState().show(tt.deleted, "success");
          setTypes((prev) => prev.filter((item) => item.id !== type.id));
        } catch {
          // interceptor toasts (e.g. 409 - members still use it)
        }
      },
    });
  };

  const edit = (type: DonorMemberType) =>
    setDraft({
      id: type.id,
      name: type.name,
      frequency: type.frequency,
      defaultAmount: String(type.defaultAmount ?? ""),
      fundName: type.fundName || "",
      categoryName: type.categoryName || "",
      isActive: type.isActive,
    });

  return (
    <div className="mx-auto w-full max-w-[1080px] space-y-5 pb-8">
      <PageHeading
        title={tt.title}
        subtitle={tt.subtitle}
        backTo="/donor-members"
        backLabel={t.common.backToList}
        actions={
          <button type="button" className={btn.primary} onClick={() => setDraft(blankDraft())}>
            <Plus size={17} aria-hidden="true" />
            {tt.add}
          </button>
        }
      />

      <section className={`${panel} overflow-hidden`}>
        {loading ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-4">
                <div className="h-4 w-40 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                <div className="h-4 w-24 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                <div className="ms-auto h-9 w-24 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
              </div>
            ))}
          </div>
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
        ) : types.length === 0 ? (
          <EmptyPanel
            icon={Layers}
            title={tt.empty}
            hint={tt.emptyHint}
            action={
              <button type="button" className={btn.primary} onClick={() => setDraft(blankDraft())}>
                <Plus size={17} aria-hidden="true" />
                {tt.add}
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-[15px]">
              <thead>
                <tr className="bg-slate-50 text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                  <th className="w-14 py-3 ps-5 text-start font-medium">#</th>
                  <th className="px-4 py-3 text-start font-medium">{tt.col.name}</th>
                  <th className="px-4 py-3 text-start font-medium">{tt.col.frequency}</th>
                  <th className="px-4 py-3 text-end font-medium">{tt.col.amount}</th>
                  <th className="px-4 py-3 text-start font-medium">{tt.col.fund}</th>
                  <th className="px-4 py-3 text-start font-medium">{tt.col.members}</th>
                  <th className="px-4 py-3 text-start font-medium">{tt.col.status}</th>
                  <th className="py-3 pe-5 ps-4 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody>
                {types.map((type, index) => (
                  <tr key={type.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-3 ps-5 tabular-nums text-slate-500 dark:text-slate-400">{localizeDigits(String(index + 1).padStart(2, "0"), lang)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{type.name}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{t.common.frequency[type.frequency]}</td>
                    <td className="px-4 py-3 text-end tabular-nums text-slate-800 dark:text-slate-200">৳ {formatNumber(type.defaultAmount, lang)}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {type.fundName ? (
                        <>
                          {type.fundName}
                          {type.categoryName && <span className="text-slate-400 dark:text-slate-500"> / {type.categoryName}</span>}
                        </>
                      ) : (
                        <span className="text-slate-400">{t.common.dash}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{tt.members(localizeDigits(type.memberCount, lang))}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[13px] leading-6 ${
                          type.isActive
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300"
                            : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                        }`}
                      >
                        {type.isActive ? tt.active : tt.inactive}
                      </span>
                    </td>
                    <td className="py-2 pe-4 ps-4">
                      <div className="flex justify-end gap-1">
                        <button type="button" className={btn.icon} title={tt.moveUp} aria-label={tt.moveUp} disabled={index === 0 || reordering} onClick={() => void move(index, -1)}>
                          <ArrowUp size={16} />
                        </button>
                        <button
                          type="button"
                          className={btn.icon}
                          title={tt.moveDown}
                          aria-label={tt.moveDown}
                          disabled={index === types.length - 1 || reordering}
                          onClick={() => void move(index, 1)}
                        >
                          <ArrowDown size={16} />
                        </button>
                        <button type="button" className={btn.icon} title={t.common.edit} aria-label={t.common.edit} onClick={() => edit(type)}>
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          className={`${btn.icon} hover:!bg-rose-50 hover:!text-rose-600 dark:hover:!bg-rose-950/40`}
                          title={t.common.delete}
                          aria-label={t.common.delete}
                          onClick={() => remove(type)}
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

      <TypeDialog
        draft={draft}
        onClose={() => setDraft(null)}
        onSaved={(saved, isNew) => {
          setTypes((prev) => (isNew ? [...prev, saved] : prev.map((item) => (item.id === saved.id ? { ...item, ...saved } : item))));
          void load();
        }}
      />
    </div>
  );
}

function TypeDialog({ draft, onClose, onSaved }: { draft: Draft | null; onClose: () => void; onSaved: (type: DonorMemberType, isNew: boolean) => void }) {
  const t = useText(donorMemberText);
  const tt = t.types;
  const lang = useLang();
  const { incomeFunds, loading: optionsLoading } = useAccountOptions();
  const [form, setForm] = useState<Draft>(blankDraft);
  const [errors, setErrors] = useState<{ name?: string; amount?: string; category?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (draft) {
      setForm(draft);
      setErrors({});
      setBusy(false);
    }
  }, [draft]);

  const fundNames = useMemo(() => {
    const names = incomeFunds.map((fund) => fund.name);
    return form.fundName && !names.includes(form.fundName) ? [form.fundName, ...names] : names;
  }, [incomeFunds, form.fundName]);
  const categories = useMemo(() => {
    const list = incomeFunds.find((fund) => fund.name === form.fundName)?.categories ?? [];
    return form.categoryName && !list.includes(form.categoryName) ? [form.categoryName, ...list] : list;
  }, [incomeFunds, form.fundName, form.categoryName]);

  if (!draft) return null;
  const isNew = draft.id === null;

  const submit = async () => {
    const amount = toAsciiNumber(form.defaultAmount || "0");
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = t.form.required;
    if (!Number.isFinite(amount) || amount < 0) next.amount = t.form.invalidAmount;
    if (form.fundName && !form.categoryName) next.category = t.form.required;
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const body = {
      name: form.name.trim(),
      frequency: form.frequency,
      defaultAmount: amount,
      fundName: form.fundName || null,
      categoryName: form.fundName ? form.categoryName || null : null,
      isActive: form.isActive,
    };
    setBusy(true);
    try {
      const saved = isNew ? await donorMemberApi.createType(body) : await donorMemberApi.updateType(draft.id as number, body);
      useToastStore.getState().show(isNew ? tt.created : tt.updated, "success");
      onSaved(isNew ? saved : { ...saved, id: draft.id as number }, isNew);
      onClose();
    } catch {
      // interceptor toasts
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={isNew ? tt.addTitle : tt.editTitle} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-lg">
      <div className="space-y-4">
        <FormField label={tt.name} required error={errors.name}>
          <input
            className={`${field.input} ${errors.name ? field.invalid : ""}`}
            autoFocus
            maxLength={120}
            value={form.name}
            placeholder={tt.namePlaceholder}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
          />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>{tt.frequency}</span>
            <SelectField value={form.frequency} onChange={(v) => setForm((prev) => ({ ...prev, frequency: v as DonorFrequency }))} ariaLabel={tt.frequency}>
              {DONOR_FREQUENCIES.map((freq) => (
                <option key={freq} value={freq}>
                  {t.common.frequency[freq]}
                </option>
              ))}
            </SelectField>
          </div>
          <FormField label={tt.defaultAmount} error={errors.amount}>
            <input
              className={`${field.input} ${errors.amount ? field.invalid : ""}`}
              inputMode="decimal"
              value={localizeDigits(form.defaultAmount, lang)}
              onChange={(e) => setForm((prev) => ({ ...prev, defaultAmount: localizeDigits(e.target.value, "en").replace(/[^\d.]/g, "") }))}
            />
          </FormField>
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>{tt.fund}</span>
            <SelectField
              value={form.fundName}
              disabled={optionsLoading}
              onChange={(v) => setForm((prev) => ({ ...prev, fundName: v, categoryName: "" }))}
              ariaLabel={tt.fund}
            >
              <option value="">{tt.fundNone}</option>
              {fundNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>
              {tt.category} {form.fundName && <span className="text-rose-600 dark:text-rose-400">*</span>}
            </span>
            <SelectField
              value={form.categoryName}
              disabled={optionsLoading || !form.fundName}
              invalid={!!errors.category}
              onChange={(v) => {
                setErrors((prev) => ({ ...prev, category: undefined }));
                setForm((prev) => ({ ...prev, categoryName: v }));
              }}
              ariaLabel={tt.category}
            >
              <option value="">{tt.categoryNone}</option>
              {categories.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </SelectField>
            {errors.category && <span className="text-xs font-normal text-rose-600 dark:text-rose-400">{errors.category}</span>}
          </div>
        </div>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {tt.fundHint}{" "}
          <Link to="/accounts/funds" className="text-teal-700 hover:underline dark:text-teal-300">
            {tt.fundSettings}
          </Link>
        </p>
        <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
          <span className="min-w-0">
            <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{tt.active}</span>
            <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{tt.activeHint}</span>
          </span>
          <ToggleSwitch checked={form.isActive} onChange={(v) => setForm((prev) => ({ ...prev, isActive: v }))} label={tt.active} />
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
