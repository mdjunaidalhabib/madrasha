import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Bot, Inbox } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { toAsciiDigits, useText } from "@madrasha/shared-ui/src/i18n";
import { deleteMadrasaPricingOverride, setMadrasaPricingOverride } from "../../../services/superAdminBillingApi";
import { fmtInt } from "../billing/billingHelpers";
import { madrasaSmsText } from "./madrasaSms.text";
import { panel, taka, useSmsPage } from "./smsUi";

const linkCls = "font-semibold text-teal-700 hover:underline dark:text-teal-300";

export default function SmsOverviewPage() {
  const t = useText(madrasaSmsText);
  const { overview } = useSmsPage();
  const { wallet, pricing, sms, auto, pendingRequests } = overview;

  return (
    <>
      {pendingRequests > 0 && (
        <Notice icon={<Inbox size={18} aria-hidden="true" />}>
          {t.pendingRequests(fmtInt(pendingRequests))}
          <Link to="/billing/requests" className="ms-auto font-semibold underline">{t.review}</Link>
        </Notice>
      )}
      {(wallet.isFrozen || wallet.isLowBalance) && (
        <Notice icon={<AlertTriangle size={18} aria-hidden="true" />}>
          {wallet.isFrozen ? t.frozenHint : t.lowBalance}
          {wallet.isFrozen && wallet.freezeNote && ` — ${wallet.freezeNote}`}
        </Notice>
      )}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile label={t.balance} value={taka(wallet.balance)} hint={wallet.approxUnits != null && !wallet.isFrozen ? t.approx(fmtInt(wallet.approxUnits)) : undefined} />
        <Tile label={t.price} value={taka(wallet.pricePerUnit, 4)} hint={pricing.custom != null ? t.customPrice : t.standardPrice} />
        <Tile label={t.sent} value={fmtInt(sms.sent)} hint={t.sentHint} />
        <Tile
          label={t.failed}
          value={fmtInt(sms.failed)}
          hint={sms.failed > 0 ? <Link to="history?status=FAILED" className={linkCls}>{t.seeFailed}</Link> : t.sentHint}
        />
      </section>

      <section className={`${panel} flex flex-wrap items-center gap-x-8 gap-y-3 text-sm`}>
        <Figure label={t.added} value={taka(wallet.totalAdded)} />
        <Figure label={t.spent} value={taka(wallet.totalSpent)} />
        <div className="flex min-w-0 items-center gap-2 sm:ms-auto">
          <Bot size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
          <span className="text-slate-700 dark:text-slate-200">
            {t.auto}: {auto.masterEnabled ? t.autoOn(fmtInt(auto.enabled), fmtInt(auto.total)) : t.autoPaused}
          </span>
          <Link to="auto" className={linkCls}>{t.manage}</Link>
        </div>
      </section>

      <PriceForm key={pricing.custom ?? "standard"} />
    </>
  );
}

/** The institution's own price per SMS, or back to the standard one. */
function PriceForm() {
  const t = useText(madrasaSmsText);
  const { madrasaId, overview, reload } = useSmsPage();
  const { standard, custom } = overview.pricing;
  const [value, setValue] = useState(custom != null ? String(custom) : "");
  const [saving, setSaving] = useState(false);
  const price = Number(value);
  // The column holds at most 4 decimals.
  const valid = /^\d{1,4}(\.\d{1,4})?$/.test(value) && price > 0;

  const run = async (work: () => Promise<unknown>, done: string) => {
    if (saving) return;
    setSaving(true);
    try {
      await work();
      useToastStore.getState().show(done, "success");
      await reload();
    } catch (err) {
      // The API layer has already shown the reason.
      logger.error("Save institution SMS price failed:", err);
    } finally {
      setSaving(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid && price !== custom) void run(() => setMadrasaPricingOverride("SMS", madrasaId, price), t.priceSaved);
  };

  const remove = () =>
    useConfirmStore.getState().show({
      title: t.removePrice,
      message: t.removePriceMessage(taka(standard, 4)),
      confirmText: t.removePrice,
      onConfirm: () => run(() => deleteMadrasaPricingOverride("SMS", madrasaId), t.priceRemoved),
    });

  return (
    <form onSubmit={submit} className={panel}>
      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.priceTitle}</h2>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.priceHint(taka(standard, 4))}</p>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="block text-sm text-slate-600 dark:text-slate-300">
          {t.priceLabel}
          <input
            inputMode="decimal"
            value={value}
            placeholder={String(standard)}
            onChange={(e) => setValue(toAsciiDigits(e.target.value).replace(/[^\d.]/g, ""))}
            className="mt-1 block h-10 w-40 rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-teal-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </label>
        <Button type="submit" disabled={saving || !valid || price === custom}>{saving ? t.saving : t.savePrice}</Button>
        {custom != null && <Button variant="secondary" onClick={remove} disabled={saving}>{t.removePrice}</Button>}
      </div>
    </form>
  );
}

function Notice({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
      {icon}
      {children}
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: ReactNode }) {
  return (
    <div className={`${panel} min-w-0`}>
      <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 break-words text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <p className="text-slate-500 dark:text-slate-400">
      {label}: <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{value}</span>
    </p>
  );
}
