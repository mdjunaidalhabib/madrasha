import { useCallback, useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { analyzeSms, fillTemplate, useSmsLimits } from "@madrasha/shared-ui/src/utils/smsLength";
import { commonText, useText } from "@madrasha/shared-ui/src/i18n";
import { madrasaSmsApi, type SmsSetting } from "../../../services/madrasaSmsApi";
import { fmtInt } from "../billing/billingHelpers";
import { madrasaSmsText } from "./madrasaSms.text";
import { LoadFailed, Switch, panel, useSmsPage } from "./smsUi";

/** Typical values, to count the SMS a text costs once the names are filled in. */
const SAMPLE = {
  name: "আব্দুল্লাহ আল মামুন", class: "হিফজ বিভাগ", exam: "প্রথম সাময়িক পরীক্ষা", roll: "125", amount: "12500", due: "10500",
  month: "2026-12", time: "08:15 AM", date: "29/12/2026", from: "20/12/2026", days: "12", status: "দেরিতে উপস্থিত",
};

export default function SmsAutoPage() {
  const t = useText(madrasaSmsText);
  const { madrasaId, reload: reloadOverview } = useSmsPage();
  const [master, setMaster] = useState(true);
  const [items, setItems] = useState<SmsSetting[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const data = await madrasaSmsApi.settings(madrasaId);
      setMaster(data.masterEnabled);
      setItems(data.items);
    } catch (err) {
      logger.error("Load institution auto SMS failed:", err);
      setFailed(true);
    }
  }, [madrasaId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** The switch moves only after the server has saved it. */
  const save = async (work: () => Promise<unknown>, apply: () => void, done: string) => {
    if (busy) return false;
    setBusy(true);
    try {
      await work();
      apply();
      useToastStore.getState().show(done, "success");
      void reloadOverview();
      return true;
    } catch (err) {
      // The API layer has already shown the reason.
      logger.error("Save institution auto SMS failed:", err);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const applyMaster = (enabled: boolean) =>
    save(() => madrasaSmsApi.setMaster(madrasaId, enabled), () => setMaster(enabled), enabled ? t.masterOn : t.masterOff);

  const toggleMaster = () => {
    if (!master) return void applyMaster(true);
    useConfirmStore.getState().show({
      title: t.masterOffTitle,
      message: t.masterOffMessage,
      confirmText: t.turnOff,
      danger: true,
      onConfirm: async () => void (await applyMaster(false)),
    });
  };

  const change = (key: string, patch: { isEnabled?: boolean; template?: string }) =>
    save(
      () => madrasaSmsApi.updateSetting(madrasaId, key, patch),
      () => setItems((rows) => rows && rows.map((row) => (row.eventKey === key ? { ...row, ...patch } : row))),
      t.settingSaved,
    );

  if (failed) return <LoadFailed onRetry={() => void load()} />;
  if (!items) return <SkeletonList items={5} />;

  return (
    <>
      <section className={`${panel} flex items-center justify-between gap-4`}>
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.master}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.masterHint}</p>
        </div>
        <Switch checked={master} onChange={toggleMaster} disabled={busy} label={t.master} />
      </section>
      <section className={`divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900 ${master ? "" : "opacity-60"}`}>
        {items.map((item) => (
          <EventRow key={item.eventKey} item={item} disabled={busy || !master} onChange={(patch) => change(item.eventKey, patch)} />
        ))}
      </section>
    </>
  );
}

function EventRow({
  item,
  disabled,
  onChange,
}: {
  item: SmsSetting;
  disabled: boolean;
  onChange: (patch: { isEnabled?: boolean; template?: string }) => Promise<boolean>;
}) {
  const t = useText(madrasaSmsText);
  const c = useText(commonText);
  const limits = useSmsLimits();
  const [draft, setDraft] = useState<string | null>(null);
  const meta = t.events[item.eventKey] ?? { title: item.eventKey, vars: "" };
  const size = analyzeSms(fillTemplate(draft ?? item.template, SAMPLE), limits);

  const saveText = async () => {
    if (draft?.trim() && (await onChange({ template: draft.trim() }))) setDraft(null);
  };

  return (
    <div className="p-4 sm:px-5">
      <div className="flex items-start justify-between gap-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{meta.title}</h3>
        <Switch checked={item.isEnabled} onChange={() => void onChange({ isEnabled: !item.isEnabled })} disabled={disabled} label={meta.title} />
      </div>
      {draft === null ? (
        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-slate-600 dark:text-slate-300">{item.template}</p>
      ) : (
        <>
          <textarea
            autoFocus
            rows={3}
            maxLength={1000}
            aria-label={`${t.editText}: ${meta.title}`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm outline-none focus:ring-2 focus:ring-teal-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t.vars(meta.vars)}</p>
        </>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-medium tabular-nums">
        <span className="text-slate-500 dark:text-slate-400">{fmtInt(size.length)}/{fmtInt(size.capacity)}</span>
        <span className={`rounded-full px-2 py-0.5 ${size.segments > 1 ? "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400" : "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400"}`}>
          {t.smsCount(fmtInt(size.segments))}
        </span>
        <span className="ms-auto flex flex-wrap items-center gap-2">
          {draft === null ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => setDraft(item.template)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 font-semibold text-teal-700 hover:bg-teal-50 disabled:opacity-50 dark:text-teal-300 dark:hover:bg-teal-950/40"
            >
              <Pencil size={14} aria-hidden="true" />
              {t.editText}
            </button>
          ) : (
            <>
              {draft !== item.defaultTemplate && (
                <Button variant="ghost" onClick={() => setDraft(item.defaultTemplate)} disabled={disabled}>{t.useDefault}</Button>
              )}
              <Button variant="secondary" onClick={() => setDraft(null)}>{c.cancel}</Button>
              <Button onClick={() => void saveText()} disabled={disabled || !draft.trim() || draft.trim() === item.template}>{c.save}</Button>
            </>
          )}
        </span>
      </div>
    </div>
  );
}
