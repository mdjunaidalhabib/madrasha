import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { Check, CircleCheckBig, Copy, Info } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import { localizeDigits, toAsciiDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donationMethodDetails, type DonationMethod } from "@madrasha/shared-ui/src/website/donations";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { donorPortalApi } from "./donorPortalApi";
import { useDonorConfig, useDonorMembers } from "./donorPortalHooks";
import { donorPortalText } from "./donorPortal.text";
import { DonorEmpty, DonorPageTitle } from "./DonorUi";
import { dhakaToday, donorBase, money } from "./donorPortalUtils";
import { DONOR_CLAIM_METHODS, type DonorClaimMethod } from "./donorPortal.types";

type Field = "amount" | "trxId" | "paidOn";

export default function DonorPayPage() {
  const t = useText(donorPortalText);
  const lang = useLang();
  const slug = useTenantSlug();
  const base = donorBase(slug);
  const config = useDonorConfig();
  const members = useDonorMembers();
  const memberNo = Number(useParams().memberNo);
  const member = members?.find((m) => m.memberNo === memberNo);
  const methods = config?.methods ?? [];
  const today = dhakaToday();
  const oldest = dhakaToday(-60);

  const firstType = methods.find((m) => (DONOR_CLAIM_METHODS as string[]).includes(m.type))?.type as DonorClaimMethod | undefined;
  const [amount, setAmount] = useState(() => (member && member.totalDue > 0 ? String(member.totalDue) : ""));
  const [amountTouched, setAmountTouched] = useState(false);
  const [method, setMethod] = useState<DonorClaimMethod>(firstType ?? "bkash");
  const [sender, setSender] = useState("");
  const [trxId, setTrxId] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<Field, string | null>>({ amount: null, trxId: null, paidOn: null });
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [copyError, setCopyError] = useState(false);

  // Prefill with the due once /me arrives (unless the donor already typed).
  const shownAmount = !amountTouched && !amount && member && member.totalDue > 0 ? String(member.totalDue) : amount;

  if (config && !config.allowOnlineClaim) {
    return (
      <div>
        <DonorPageTitle title={t.payTitle} backTo={base} backLabel={t.home} />
        <DonorEmpty title={t.claimsDisabled} />
      </div>
    );
  }

  if (done) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-emerald-200 bg-white p-7 text-center shadow-sm">
        <CircleCheckBig className="mx-auto text-emerald-600" size={56} strokeWidth={1.6} />
        <h1 className="mt-4 text-2xl font-bold text-slate-900">{t.successTitle}</h1>
        <p className="mt-3 text-base leading-7 text-slate-600">{t.successBody}</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Link to={`${base}/claims`} className="rounded-xl bg-emerald-600 px-4 py-3 text-base font-bold text-white hover:bg-emerald-700">
            {t.viewClaims}
          </Link>
          <Link to={base} className="rounded-xl border border-slate-200 px-4 py-3 text-base font-bold text-slate-700 hover:bg-slate-50">
            {t.backHome}
          </Link>
        </div>
      </div>
    );
  }

  const copy = async (value: string, index: number) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(index);
      setCopyError(false);
      window.setTimeout(() => setCopied((c) => (c === index ? null : c)), 2000);
    } catch {
      setCopyError(true);
    }
  };

  const submit = async () => {
    if (loading) return;
    const value = Number(toAsciiDigits(shownAmount).replace(/,/g, ""));
    const trx = trxId.trim();
    const next: Record<Field, string | null> = {
      amount: !Number.isFinite(value) || value <= 0 ? t.amountRequired : null,
      trxId: method !== "other" && !trx ? t.trxRequired : null,
      paidOn: !paidOn ? t.dateRequired : paidOn > today ? t.dateFuture : paidOn < oldest ? t.dateTooOld : null,
    };
    setErrors(next);
    setServerError(null);
    const first = (["amount", "trxId", "paidOn"] as Field[]).find((k) => next[k]);
    if (first) {
      document.getElementById(`donor-pay-${first}`)?.focus();
      return;
    }
    setLoading(true);
    try {
      await donorPortalApi.submitClaim(memberNo, {
        amount: value,
        method,
        senderNumber: toAsciiDigits(sender.trim()) || undefined,
        trxId: trx || undefined,
        paidOn,
        note: note.trim() || undefined,
      });
      setDone(true);
      window.scrollTo(0, 0);
    } catch (err: any) {
      const status = err?.response?.status;
      const code = err?.response?.data?.code;
      if (status === 401 || code === "DONOR_PASSWORD_CHANGE_REQUIRED" || code === "PORTAL_DISABLED") return;
      if (status === 409) {
        setErrors((p) => ({ ...p, trxId: err?.response?.data?.message || t.duplicateTrx }));
        document.getElementById("donor-pay-trxId")?.focus();
      } else {
        setServerError(err?.response?.data?.message || t.loadError);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <DonorPageTitle
        title={t.payTitle}
        subtitle={member ? `${member.name} · ${t.memberNo} ${localizeDigits(member.memberNo, lang)}` : t.paySubtitle}
        backTo={`${base}/m/${memberNo}`}
        backLabel={t.history}
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-slate-900">{t.step1}</h2>
          {methods.length === 0 && (
            <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800">{t.noMethods}</p>
          )}
          {methods.map((m, index) => {
            const details = donationMethodDetails(m as DonationMethod, lang);
            return (
              <article key={index} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900">{t.claimMethod[m.type] || m.type}</h3>
                    {m.accountName && <p className="text-sm text-slate-500">{m.accountName}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => void copy(m.accountNumber, index)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700"
                  >
                    {copied === index ? <Check size={16} /> : <Copy size={16} />}
                    {copied === index ? t.copied : t.copy}
                  </button>
                </div>
                <p dir="ltr" className="mt-3 select-all break-all text-start text-xl font-bold tracking-wide text-slate-900">
                  {m.accountNumber}
                </p>
                {details && <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600">{details}</p>}
              </article>
            );
          })}
          {copyError && <p role="alert" className="text-sm text-rose-600">{t.copyFailed}</p>}
          {config?.payInstructions && (
            <div className="flex gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4">
              <Info className="mt-0.5 shrink-0 text-sky-700" size={18} />
              <div>
                <p className="text-sm font-bold text-sky-900">{t.instructions}</p>
                <p className="mt-1 whitespace-pre-line text-sm leading-6 text-sky-900">{config.payInstructions}</p>
              </div>
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-lg font-bold text-slate-900">{t.step2}</h2>
          <form
            noValidate
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <FieldBox id="donor-pay-amount" label={t.amount} error={errors.amount} hint={member && member.totalDue > 0 ? t.currentDue(money(member.totalDue, lang)) : undefined}>
              <Input
                id="donor-pay-amount"
                inputMode="decimal"
                value={shownAmount}
                invalid={!!errors.amount}
                onChange={(e) => {
                  setAmountTouched(true);
                  setAmount(e.target.value);
                  setErrors((p) => ({ ...p, amount: null }));
                }}
                className="text-lg font-bold"
              />
            </FieldBox>

            <div>
              <p className="mb-1.5 text-sm font-semibold text-slate-700">{t.method}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t.method}>
                {DONOR_CLAIM_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={method === m}
                    onClick={() => {
                      setMethod(m);
                      setErrors((p) => ({ ...p, trxId: null }));
                    }}
                    className={`rounded-full border px-4 py-2 text-sm font-semibold ${method === m ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}
                  >
                    {t.claimMethod[m]}
                  </button>
                ))}
              </div>
            </div>

            <FieldBox id="donor-pay-sender" label={t.senderNumber}>
              <Input id="donor-pay-sender" type="tel" inputMode="tel" value={sender} onChange={(e) => setSender(e.target.value)} placeholder="01XXXXXXXXX" />
            </FieldBox>

            <FieldBox id="donor-pay-trxId" label={method === "other" ? `${t.trxId}` : `${t.trxId} *`} error={errors.trxId} hint={t.trxIdHint}>
              <Input
                id="donor-pay-trxId"
                value={trxId}
                invalid={!!errors.trxId}
                autoCapitalize="characters"
                onChange={(e) => {
                  setTrxId(e.target.value.toUpperCase());
                  setErrors((p) => ({ ...p, trxId: null }));
                }}
                className="font-mono tracking-wide"
              />
            </FieldBox>

            <FieldBox id="donor-pay-paidOn" label={t.paidOn} error={errors.paidOn}>
              <Input
                id="donor-pay-paidOn"
                type="date"
                value={paidOn}
                min={oldest}
                max={today}
                invalid={!!errors.paidOn}
                onChange={(e) => {
                  setPaidOn(e.target.value);
                  setErrors((p) => ({ ...p, paidOn: null }));
                }}
              />
            </FieldBox>

            <FieldBox id="donor-pay-note" label={t.note}>
              <textarea
                id="donor-pay-note"
                rows={2}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </FieldBox>

            {serverError && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{serverError}</p>}

            <Button type="submit" disabled={loading} className="w-full py-3 text-base">
              {loading ? t.submitting : t.submitClaim}
            </Button>
          </form>
        </section>
      </div>
    </div>
  );
}

function FieldBox({ id, label, error, hint, children }: { id: string; label: string; error?: string | null; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-slate-700">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-sm font-semibold text-rose-600">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}
