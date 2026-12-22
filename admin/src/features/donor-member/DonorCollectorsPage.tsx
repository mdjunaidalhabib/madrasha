import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, HandCoins, KeyRound, Pencil, Plus, RefreshCw, Trash2, UserRoundCheck, Users, Wallet } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorMemberApi } from "../../services/donorMemberApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import type { DonorCollector, DonorLinkableUser } from "./donorMember.types";
import { collectorPath, isValidPhone, taka } from "./donorMemberFormat";
import {
  btn,
  EmptyPanel,
  field,
  FormField,
  MetricTile,
  PageHeading,
  panel,
  RowMenu,
  SelectField,
  Spinner,
  ToggleSwitch,
  type RowMenuItem,
} from "./components/DonorBits";
import { ActivePill } from "./components/DonorOpsBits";

type Draft = { id: number | null; name: string; phone: string; userId: string; note: string; isActive: boolean };

const blankDraft = (): Draft => ({ id: null, name: "", phone: "", userId: "", note: "", isActive: true });

export default function DonorCollectorsPage() {
  const t = useText(donorMemberText);
  const o = useText(donorOpsText);
  const c = o.collectors;
  const lang = useLang();
  const navigate = useNavigate();
  const [collectors, setCollectors] = useState<DonorCollector[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setCollectors(await donorMemberApi.collectors(false));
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

  const totals = useMemo(
    () => collectors.reduce((sum, item) => ({ cash: sum.cash + item.cashInHand, members: sum.members + item.memberCount }), { cash: 0, members: 0 }),
    [collectors],
  );

  const remove = (item: DonorCollector) => {
    useConfirmStore.getState().show({
      title: c.deleteTitle,
      message: `${c.deleteMessage(item.name)} ${c.deleteBlockedHint}`,
      confirmText: t.detail.confirmDelete,
      danger: true,
      onConfirm: async () => {
        try {
          await donorMemberApi.removeCollector(item.id);
          useToastStore.getState().show(c.deleted, "success");
          setCollectors((prev) => prev.filter((x) => x.id !== item.id));
        } catch {
          // interceptor toasts (409 - has payments)
        }
      },
    });
  };

  const edit = (item: DonorCollector) =>
    setDraft({ id: item.id, name: item.name, phone: item.phone || "", userId: item.user ? String(item.user.id) : "", note: item.note || "", isActive: item.isActive });

  const menuFor = (item: DonorCollector): RowMenuItem[] => [
    { label: c.view, icon: Eye, onClick: () => navigate(collectorPath(item.id)) },
    { label: t.common.edit, icon: Pencil, onClick: () => edit(item) },
    { label: t.common.delete, icon: Trash2, onClick: () => remove(item), danger: true },
  ];

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
      <PageHeading
        title={c.title}
        subtitle={c.subtitle}
        backTo="/donor-members"
        backLabel={t.common.backToList}
        actions={
          <button type="button" className={btn.primary} onClick={() => setDraft(blankDraft())}>
            <Plus size={17} aria-hidden="true" />
            {c.add}
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MetricTile label={c.title} value={localizeDigits(collectors.length, lang)} icon={UserRoundCheck} tone="teal" loading={loading} />
        <MetricTile label={c.totalMembers} value={localizeDigits(totals.members, lang)} icon={Users} tone="slate" loading={loading} />
        <MetricTile label={c.totalCash} value={taka(totals.cash, lang)} icon={Wallet} tone={totals.cash > 0 ? "amber" : "slate"} loading={loading} />
      </div>

      <section className={`${panel} overflow-hidden`}>
        {loading ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-4">
                <div className="h-4 w-48 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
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
        ) : collectors.length === 0 ? (
          <EmptyPanel
            icon={UserRoundCheck}
            title={c.empty}
            hint={c.emptyHint}
            action={
              <button type="button" className={btn.primary} onClick={() => setDraft(blankDraft())}>
                <Plus size={17} aria-hidden="true" />
                {c.add}
              </button>
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] border-collapse text-[15px]">
                <thead>
                  <tr className="bg-slate-50 text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                    <th className="py-3 pe-4 ps-5 text-start font-medium">{c.col.name}</th>
                    <th className="px-4 py-3 text-start font-medium">{c.col.user}</th>
                    <th className="px-4 py-3 text-start font-medium">{c.col.members}</th>
                    <th className="px-4 py-3 text-end font-medium">{c.col.cash}</th>
                    <th className="px-4 py-3 text-start font-medium">{c.col.status}</th>
                    <th className="py-3 pe-5 ps-4 text-end font-medium">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {collectors.map((item) => (
                    <tr key={item.id} className="border-t border-slate-100 transition-colors hover:bg-slate-50/70 dark:border-slate-800 dark:hover:bg-slate-800/30">
                      <td className="py-3 pe-4 ps-5">
                        <Link to={collectorPath(item.id)} className="group block">
                          <span className="block font-semibold text-slate-900 group-hover:text-teal-700 group-hover:underline dark:text-slate-100 dark:group-hover:text-teal-300">
                            {item.name}
                          </span>
                          {item.phone && <span className="block text-[13px] tabular-nums text-slate-500 dark:text-slate-400">{localizeDigits(item.phone, lang)}</span>}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {item.user ? (
                          <span className="inline-flex items-center gap-1.5">
                            <KeyRound size={14} className="text-teal-600 dark:text-teal-400" aria-hidden="true" />
                            {item.user.name}
                          </span>
                        ) : (
                          <span className="text-slate-400">{t.common.dash}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{o.common.members(localizeDigits(item.memberCount, lang))}</td>
                      <td className={`px-4 py-3 text-end font-semibold tabular-nums ${item.cashInHand > 0 ? "text-amber-700 dark:text-amber-300" : "text-slate-500"}`}>
                        {taka(item.cashInHand, lang)}
                      </td>
                      <td className="px-4 py-3">
                        <ActivePill active={item.isActive} />
                      </td>
                      <td className="py-3 pe-4 ps-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {item.cashInHand > 0 && (
                            <Link to={`${collectorPath(item.id)}#pending`} className={btn.soft}>
                              <HandCoins size={15} aria-hidden="true" />
                              {c.receiveCash}
                            </Link>
                          )}
                          <RowMenu items={menuFor(item)} label={t.common.moreActions} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 md:hidden">
              {collectors.map((item) => (
                <li key={item.id} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <Link to={collectorPath(item.id)} className="min-w-0">
                      <span className="block font-semibold text-slate-900 dark:text-slate-100">{item.name}</span>
                      <span className="block text-[13px] text-slate-500 dark:text-slate-400">
                        {o.common.members(localizeDigits(item.memberCount, lang))}
                        {item.phone && <> · {localizeDigits(item.phone, lang)}</>}
                      </span>
                    </Link>
                    <RowMenu items={menuFor(item)} label={t.common.moreActions} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <ActivePill active={item.isActive} />
                    <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                      {o.common.cashInHand}: {taka(item.cashInHand, lang)}
                    </span>
                    {item.cashInHand > 0 && (
                      <Link to={`${collectorPath(item.id)}#pending`} className={btn.soft}>
                        <HandCoins size={15} aria-hidden="true" />
                        {c.receiveCash}
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <CollectorDialog draft={draft} collectors={collectors} onClose={() => setDraft(null)} onSaved={() => void load()} />
    </div>
  );
}

function CollectorDialog({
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
  const c = useText(donorOpsText).collectors;
  const o = useText(donorOpsText).common;
  const [form, setForm] = useState<Draft>(blankDraft);
  const [users, setUsers] = useState<DonorLinkableUser[] | null>(null);
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!draft) return;
    setForm(draft);
    setErrors({});
    setBusy(false);
    if (users === null) donorMemberApi.collectorUsers().then(setUsers).catch(() => setUsers([]));
  }, [draft, users]);

  if (!draft) return null;
  const isNew = draft.id === null;
  // A user already linked to another collector can't be linked twice.
  const takenUserIds = new Set(collectors.filter((item) => item.id !== draft.id && item.user).map((item) => item.user?.id));
  const userOptions = (users ?? []).filter((user) => !takenUserIds.has(user.id) || String(user.id) === form.userId);
  const currentUser = draft.userId && !userOptions.some((u) => String(u.id) === draft.userId) ? collectors.find((x) => x.id === draft.id)?.user : null;

  const submit = async () => {
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = t.form.required;
    if (form.phone.trim() && !isValidPhone(form.phone)) next.phone = t.form.invalidPhone;
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    const body = {
      name: form.name.trim(),
      phone: form.phone.trim() || null,
      userId: form.userId ? Number(form.userId) : null,
      note: form.note.trim() || null,
      isActive: form.isActive,
    };
    setBusy(true);
    try {
      if (isNew) await donorMemberApi.createCollector(body);
      else await donorMemberApi.updateCollector(draft.id as number, body);
      useToastStore.getState().show(isNew ? c.created : c.updated, "success");
      onSaved();
      onClose();
    } catch {
      // interceptor toasts
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={isNew ? c.addTitle : c.editTitle} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-lg">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={c.name} required error={errors.name}>
            <input
              className={`${field.input} ${errors.name ? field.invalid : ""}`}
              autoFocus
              maxLength={200}
              value={form.name}
              placeholder={c.namePlaceholder}
              onChange={(e) => {
                setErrors((prev) => ({ ...prev, name: undefined }));
                setForm((prev) => ({ ...prev, name: e.target.value }));
              }}
            />
          </FormField>
          <FormField label={c.phone} error={errors.phone}>
            <input
              className={`${field.input} ${errors.phone ? field.invalid : ""}`}
              inputMode="tel"
              maxLength={30}
              value={form.phone}
              onChange={(e) => {
                setErrors((prev) => ({ ...prev, phone: undefined }));
                setForm((prev) => ({ ...prev, phone: e.target.value }));
              }}
            />
          </FormField>
        </div>
        <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          <span>{c.user}</span>
          <SelectField
            value={form.userId}
            disabled={users === null}
            onChange={(v) => {
              const user = users?.find((u) => String(u.id) === v);
              setForm((prev) => ({
                ...prev,
                userId: v,
                name: prev.name.trim() ? prev.name : user?.name || prev.name,
                phone: prev.phone.trim() ? prev.phone : user?.phone || prev.phone,
              }));
            }}
            ariaLabel={c.user}
          >
            <option value="">{c.noUser}</option>
            {currentUser && <option value={String(currentUser.id)}>{currentUser.name}</option>}
            {userOptions.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
                {user.phone ? ` (${user.phone})` : ""}
              </option>
            ))}
          </SelectField>
          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{c.userHint}</span>
        </div>
        <FormField label={c.note}>
          <input className={field.input} maxLength={255} value={form.note} onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))} />
        </FormField>
        <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
          <span className="min-w-0">
            <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{o.active}</span>
            <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{c.activeHint}</span>
          </span>
          <ToggleSwitch checked={form.isActive} onChange={(v) => setForm((prev) => ({ ...prev, isActive: v }))} label={o.active} />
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
