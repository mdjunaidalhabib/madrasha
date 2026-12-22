import { useEffect, useState } from "react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorMemberApi } from "../../../services/donorMemberApi";
import { donorMemberText } from "../donorMember.text";
import { DONOR_FREQUENCIES, type DonorFrequency, type DonorPeriod, type DonorPledge } from "../donorMember.types";
import { currentMonthDhaka, monthLabel, taka, toAsciiNumber } from "../donorMemberFormat";
import { btn, field, FormField, SelectField, Spinner } from "./DonorBits";

/** অঙ্গীকার পরিবর্তন - amount, frequency and the month it takes effect. */
export function PledgeDialog({
  open,
  memberNo,
  current,
  onClose,
  onDone,
}: {
  open: boolean;
  memberNo: number;
  current: DonorPledge | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useText(donorMemberText);
  const d = t.pledgeDialog;
  const lang = useLang();
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState<DonorFrequency>("MONTHLY");
  const [startMonth, setStartMonth] = useState(currentMonthDhaka());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAmount(current ? String(current.amount) : "");
    setFrequency(current?.frequency || "MONTHLY");
    setStartMonth(currentMonthDhaka());
    setError("");
    setBusy(false);
  }, [open, current]);

  if (!open) return null;

  const submit = async () => {
    const value = toAsciiNumber(amount);
    if (!amount.trim() || !Number.isFinite(value) || value < 0) {
      setError(t.form.invalidAmount);
      return;
    }
    setBusy(true);
    try {
      await donorMemberApi.changePledge(memberNo, { amount: value, frequency, startMonth: startMonth || currentMonthDhaka() });
      useToastStore.getState().show(d.done, "success");
      onDone();
      onClose();
    } catch {
      // interceptor toasts
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={d.title} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-md">
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{d.hint}</p>
        <FormField label={d.amount} required error={error}>
          <input
            className={`${field.input} ${error ? field.invalid : ""}`}
            inputMode="decimal"
            autoFocus
            value={localizeDigits(amount, lang)}
            onChange={(e) => {
              setError("");
              setAmount(localizeDigits(e.target.value, "en").replace(/[^\d.]/g, ""));
            }}
          />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>{d.frequency}</span>
            <SelectField value={frequency} onChange={(v) => setFrequency(v as DonorFrequency)} ariaLabel={d.frequency}>
              {DONOR_FREQUENCIES.map((freq) => (
                <option key={freq} value={freq}>
                  {t.common.frequency[freq]}
                </option>
              ))}
            </SelectField>
          </div>
          <FormField label={d.startMonth}>
            <input type="month" className={field.input} value={startMonth} onChange={(e) => setStartMonth(e.target.value)} />
          </FormField>
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" className={btn.secondary} onClick={onClose} disabled={busy}>
            {t.common.cancel}
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={busy}>
            {busy && <Spinner light />}
            {d.submit}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** একটি বকেয়া মাস মাফ - reason is required. */
export function WaiveDialog({
  memberNo,
  period,
  onClose,
  onDone,
}: {
  memberNo: number;
  period: DonorPeriod | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useText(donorMemberText);
  const d = t.waiveDialog;
  const lang = useLang();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setReason("");
    setError("");
    setBusy(false);
  }, [period]);

  if (!period) return null;

  const submit = async () => {
    if (!reason.trim()) {
      setError(t.form.required);
      return;
    }
    setBusy(true);
    try {
      await donorMemberApi.addWaiver(memberNo, { periodStart: period.periodStart, reason: reason.trim() });
      useToastStore.getState().show(d.done, "success");
      onDone();
      onClose();
    } catch {
      // interceptor toasts
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={d.title} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-md">
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {d.message(monthLabel(period.periodStart, t, lang), taka(Math.max(0, period.amount - period.paid), lang))}
        </p>
        <FormField label={d.reason} required error={error}>
          <input
            className={`${field.input} ${error ? field.invalid : ""}`}
            autoFocus
            maxLength={255}
            value={reason}
            placeholder={d.reasonPlaceholder}
            onChange={(e) => {
              setError("");
              setReason(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submit();
              }
            }}
          />
        </FormField>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" className={btn.secondary} onClick={onClose} disabled={busy}>
            {t.common.cancel}
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={busy}>
            {busy && <Spinner light />}
            {d.submit}
          </button>
        </div>
      </div>
    </Modal>
  );
}
