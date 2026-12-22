import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CalendarClock, HandCoins, IdCard, Link2Off, MapPin, Pencil, Phone, Printer, RefreshCw, Repeat, Trash2, UserRoundX } from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { formatNumber, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorMemberApi } from "../../services/donorMemberApi";
import { accountsPrintText } from "../accounts/accounts.text";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import { donorPortalText } from "./donorPortal.text";
import type { DonorPeriod, DonorPeriodStatus, DonorReceipt, DonorStatement } from "./donorMember.types";
import { currentMonthDhaka, displayDate, monthLabel, taka } from "./donorMemberFormat";
import {
  btn,
  EmptyPanel,
  MemberAvatar,
  MemberStatusChip,
  MetricTile,
  PageHeading,
  panel,
  PERIOD_DOT,
  PERIOD_TONE,
  useDonorPerms,
} from "./components/DonorBits";
import { PledgeDialog, WaiveDialog } from "./components/DonorDialogs";
import DonorReceiptModal from "./components/DonorReceiptModal";
import { PaymentSourceBadge, PortalLoginCard } from "./components/DonorPortalBits";

/** Documents page, pre-set to this member's দাতা সদস্য ID card (the documents page honours the query). */
const idCardPath = (memberNo: number) => `/reports/documents?doc=id_card&person=donor&members=${memberNo}`;

const STATUS_ORDER: DonorPeriodStatus[] = ["PAID", "PARTIAL", "DUE", "WAIVED", "ADVANCE"];

export default function DonorMemberDetailPage() {
  const t = useText(donorMemberText);
  const d = t.detail;
  const o = useText(donorOpsText).common;
  const pt = useText(donorPortalText);
  const ap = useText(accountsPrintText);
  const lang = useLang();
  const navigate = useNavigate();
  const { canManage, canCollect, canRead } = useDonorPerms();
  const memberNo = Number(useParams().memberNo);
  const num = (n: number) => localizeDigits(n, lang);

  const [data, setData] = useState<DonorStatement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [pledgeOpen, setPledgeOpen] = useState(false);
  const [waivePeriod, setWaivePeriod] = useState<DonorPeriod | null>(null);
  const [receipt, setReceipt] = useState<DonorReceipt | null>(null);
  const [printingId, setPrintingId] = useState<number | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!Number.isFinite(memberNo) || memberNo <= 0) {
        setError(true);
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      try {
        setData(await donorMemberApi.statement(memberNo));
        setError(false);
      } catch {
        if (!silent) setError(true);
      } finally {
        setLoading(false);
      }
    },
    [memberNo],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = () => void load(true);

  // Years newest first, each with its 12 month slots.
  const years = useMemo(() => {
    const byYear = new Map<string, Map<number, DonorPeriod>>();
    for (const period of data?.periods ?? []) {
      const [y, m] = period.periodStart.split("-");
      if (!y || !m) continue;
      if (!byYear.has(y)) byYear.set(y, new Map());
      byYear.get(y)!.set(Number(m), period);
    }
    return [...byYear.entries()].sort(([a], [b]) => (a < b ? 1 : -1));
  }, [data?.periods]);

  const waiverByMonth = useMemo(() => new Map((data?.waivers ?? []).map((w) => [w.periodStart, w])), [data?.waivers]);

  if (loading && !data) return <DetailSkeleton />;

  if (error || !data) {
    return (
      <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
        <PageHeading title={t.common.module} backTo="/donor-members" backLabel={t.common.backToList} />
        <section className={panel}>
          <EmptyPanel
            icon={UserRoundX}
            title={t.common.notFound}
            action={
              <button type="button" className={btn.secondary} onClick={() => void load()}>
                <RefreshCw size={15} aria-hidden="true" />
                {t.common.retry}
              </button>
            }
          />
        </section>
      </div>
    );
  }

  const { member, totals, payments, pledges } = data;
  const pledge = member.currentPledge;
  const thisMonth = currentMonthDhaka();
  const legacyPaid = totals.legacyPaid ?? 0;

  const onPeriodClick = (period: DonorPeriod) => {
    if (!canManage) return;
    if (period.status === "DUE") {
      setWaivePeriod(period);
      return;
    }
    if (period.status === "WAIVED") {
      const waiver = waiverByMonth.get(period.periodStart);
      if (!waiver) return;
      const month = monthLabel(period.periodStart, t, lang);
      useConfirmStore.getState().show({
        title: d.removeWaiverTitle,
        message: `${d.removeWaiverMessage(month)}${waiver.reason ? ` (${waiver.reason})` : ""}`,
        confirmText: d.confirmRemove,
        danger: true,
        onConfirm: async () => {
          try {
            await donorMemberApi.removeWaiver(waiver.id);
            useToastStore.getState().show(d.waiverRemoved, "success");
            refresh();
          } catch {
            // interceptor toasts
          }
        },
      });
    }
  };

  const reprint = async (id: number) => {
    setPrintingId(id);
    try {
      setReceipt(await donorMemberApi.receipt(id));
    } catch {
      // interceptor toasts
    } finally {
      setPrintingId(null);
    }
  };

  // A পুরনো (imported) payment is only unlinked - its accounts entry stays.
  const deletePayment = (id: number, receiptNo: string, amount: number, legacy = false) => {
    useConfirmStore.getState().show({
      title: legacy ? pt.detail.unlinkTitle : d.deletePaymentTitle,
      message: (legacy ? pt.detail.unlinkMessage : d.deletePaymentMessage)(localizeDigits(receiptNo, lang), taka(amount, lang)),
      confirmText: legacy ? pt.detail.unlinkConfirm : d.confirmDelete,
      danger: true,
      onConfirm: async () => {
        try {
          await donorMemberApi.removePayment(id);
          useToastStore.getState().show(legacy ? pt.detail.unlinked : d.paymentDeleted, "success");
          refresh();
        } catch {
          // interceptor toasts
        }
      },
    });
  };

  const deleteMember = () => {
    useConfirmStore.getState().show({
      title: d.deleteMemberTitle,
      message: d.deleteMemberMessage(member.name),
      confirmText: d.confirmDelete,
      danger: true,
      onConfirm: async () => {
        try {
          await donorMemberApi.remove(member.memberNo);
          useToastStore.getState().show(d.memberDeleted, "success");
          navigate("/donor-members", { replace: true });
        } catch {
          // interceptor toasts
        }
      },
    });
  };

  const methodName = (method: string | null) => (method && ap.methodNames[method.toUpperCase()]) || method || t.common.dash;

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
      <PageHeading
        backTo="/donor-members"
        backLabel={t.common.backToList}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {member.name}
            <MemberStatusChip status={member.status} />
          </span>
        }
        meta={
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {t.common.memberNo} {num(member.memberNo)}
            </span>
            <span>{member.type?.name || t.common.noType}</span>
            {member.joinDate && <span>{d.memberSince(displayDate(member.joinDate, lang))}</span>}
          </p>
        }
        actions={
          <>
            {(canRead || canManage) && (
              <Link to={idCardPath(member.memberNo)} className={btn.secondary} title={pt.detail.idCardHint}>
                <IdCard size={16} aria-hidden="true" />
                <span className="hidden sm:inline">{pt.detail.idCard}</span>
              </Link>
            )}
            {canManage && (
              <>
                <button type="button" className={btn.dangerSoft} onClick={deleteMember}>
                  <Trash2 size={16} aria-hidden="true" />
                  <span className="hidden sm:inline">{t.common.delete}</span>
                </button>
                <Link to={`/donor-members/${member.memberNo}/edit`} className={btn.secondary}>
                  <Pencil size={16} aria-hidden="true" />
                  {t.common.edit}
                </Link>
              </>
            )}
            {canCollect && (
              <Link to={`/donor-members/collect?member=${member.memberNo}`} className={btn.primary}>
                <HandCoins size={17} aria-hidden="true" />
                {t.common.collect}
              </Link>
            )}
          </>
        }
      />

      <div className={`grid grid-cols-2 gap-3 ${legacyPaid > 0 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        <MetricTile label={d.tiles.due} value={taka(totals.totalDue, lang)} tone={totals.totalDue > 0 ? "rose" : "emerald"} />
        <MetricTile label={d.tiles.paid} value={taka(totals.paid, lang)} tone="teal" />
        <MetricTile label={d.tiles.advance} value={taka(totals.advanceBalance, lang)} tone="slate" />
        <MetricTile label={d.tiles.waived} value={taka(totals.waived, lang)} tone="slate" />
        {legacyPaid > 0 && <MetricTile label={pt.detail.legacyPaid} value={taka(legacyPaid, lang)} tone="amber" sub={pt.detail.legacyPaidSub} />}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          {/* Period grid */}
          <section className={`${panel} p-4 sm:p-5`}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{d.periodsTitle}</h2>
                {canManage && <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">{d.periodsHint}</p>}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-slate-600 dark:text-slate-400">
                {STATUS_ORDER.map((status) => (
                  <span key={status} className="inline-flex items-center gap-1.5">
                    <span className={`h-2.5 w-2.5 rounded-full ${PERIOD_DOT[status]}`} aria-hidden="true" />
                    {t.common.periodStatus[status]}
                  </span>
                ))}
              </div>
            </div>

            {years.length === 0 ? (
              <p className="mt-6 rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                {d.noPeriods}
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {years.map(([year, months]) => (
                  <div key={year}>
                    <div className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">{localizeDigits(year, lang)}</div>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-12">
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
                        const period = months.get(m);
                        const key = `${year}-${String(m).padStart(2, "0")}`;
                        if (!period) {
                          return (
                            <div
                              key={key}
                              title={d.notAPeriod}
                              className="flex h-[58px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-300 dark:border-slate-800 dark:text-slate-600"
                            >
                              {t.common.monthsShort[m - 1]}
                            </div>
                          );
                        }
                        const clickable = canManage && (period.status === "DUE" || period.status === "WAIVED");
                        const isCurrent = key === thisMonth;
                        const sub =
                          period.status === "PARTIAL"
                            ? `${formatNumber(period.paid, lang)}/${formatNumber(period.amount, lang)}`
                            : formatNumber(period.amount, lang);
                        const title = `${monthLabel(period.periodStart, t, lang)} — ${t.common.periodStatus[period.status]} (${taka(period.paid, lang)} / ${taka(period.amount, lang)})`;
                        return (
                          <button
                            key={key}
                            type="button"
                            title={title}
                            disabled={!clickable}
                            onClick={() => onPeriodClick(period)}
                            className={`flex h-[58px] flex-col items-center justify-center rounded-xl border text-sm transition ${PERIOD_TONE[period.status]} ${
                              clickable ? "cursor-pointer hover:-translate-y-px hover:shadow-md" : "cursor-default"
                            } ${isCurrent ? "ring-2 ring-teal-500 ring-offset-1 dark:ring-offset-slate-900" : ""}`}
                          >
                            <span className="font-semibold leading-tight">{t.common.monthsShort[m - 1]}</span>
                            <span className="text-[12px] tabular-nums leading-tight opacity-90">{sub}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Payments */}
          <section className={`${panel} overflow-hidden`}>
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800 sm:px-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{d.paymentsTitle}</h2>
              <span className="text-sm text-slate-500 dark:text-slate-400">{num(payments.length)}</span>
            </div>
            {payments.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">{d.noPayments}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[800px] border-collapse text-[15px]">
                  <thead>
                    <tr className="bg-slate-50 text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                      <th className="py-2.5 pe-3 ps-5 text-start font-medium">{d.col.receiptNo}</th>
                      <th className="px-3 py-2.5 text-start font-medium">{d.col.date}</th>
                      <th className="px-3 py-2.5 text-end font-medium">{d.col.amount}</th>
                      <th className="px-3 py-2.5 text-start font-medium">{d.col.method}</th>
                      <th className="px-3 py-2.5 text-start font-medium">{pt.source.column}</th>
                      <th className="px-3 py-2.5 text-start font-medium">{o.leafNo}</th>
                      <th className="px-3 py-2.5 text-start font-medium">{d.col.collectedBy}</th>
                      <th className="py-2.5 pe-5 ps-3 text-end font-medium">{t.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((payment) => (
                      <tr
                        key={payment.id}
                        title={payment.legacy ? pt.detail.legacyRowHint : undefined}
                        className={`border-t border-slate-100 dark:border-slate-800 ${payment.legacy ? "bg-slate-50/70 opacity-75 dark:bg-slate-800/30" : ""}`}
                      >
                        <td className="py-2.5 pe-3 ps-5 font-medium tabular-nums text-slate-800 dark:text-slate-100">{localizeDigits(payment.receiptNo, lang)}</td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-400">{displayDate(payment.paidOn, lang)}</td>
                        <td
                          className={`px-3 py-2.5 text-end font-semibold tabular-nums ${payment.legacy ? "text-slate-600 dark:text-slate-400" : "text-emerald-700 dark:text-emerald-400"}`}
                        >
                          {taka(payment.amount, lang)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">{methodName(payment.method)}</td>
                        <td className="px-3 py-2.5">
                          <PaymentSourceBadge source={payment.source} />
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-400">
                          {payment.bookReceiptNo ? localizeDigits(payment.bookReceiptNo, lang) : t.common.dash}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                          {payment.collector?.name || payment.collectedByName || t.common.dash}
                          {payment.collector?.name && payment.collectedByName && payment.collectedByName !== payment.collector.name && (
                            <span className="block text-xs text-slate-400">{payment.collectedByName}</span>
                          )}
                          {payment.note && <span className="block text-xs text-slate-400">{payment.note}</span>}
                        </td>
                        <td className="py-2 pe-4 ps-3">
                          <div className="flex justify-end gap-1">
                            {!payment.legacy && (
                              <button
                                type="button"
                                className={btn.icon}
                                title={d.reprint}
                                aria-label={d.reprint}
                                disabled={printingId === payment.id}
                                onClick={() => void reprint(payment.id)}
                              >
                                <Printer size={16} />
                              </button>
                            )}
                            {canManage && (
                              <button
                                type="button"
                                className={`${btn.icon} hover:!bg-rose-50 hover:!text-rose-600 dark:hover:!bg-rose-950/40`}
                                title={payment.legacy ? pt.detail.unlink : t.common.delete}
                                aria-label={payment.legacy ? pt.detail.unlink : t.common.delete}
                                onClick={() => deletePayment(payment.id, payment.receiptNo, payment.amount, payment.legacy)}
                              >
                                {payment.legacy ? <Link2Off size={16} /> : <Trash2 size={16} />}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="min-w-0 space-y-5">
          {/* Profile */}
          <section className={`${panel} p-4 sm:p-5`}>
            <div className="flex items-start gap-4">
              <MemberAvatar src={member.photoUrl} name={member.name} size="lg" />
              <div className="min-w-0 space-y-2 text-sm text-slate-700 dark:text-slate-300">
                {member.phone && (
                  <a href={`tel:${member.phone}`} className="flex items-center gap-2 hover:text-teal-700 dark:hover:text-teal-300">
                    <Phone size={15} className="shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="tabular-nums">{localizeDigits(member.phone, lang)}</span>
                  </a>
                )}
                {member.altPhone && (
                  <div className="flex items-center gap-2">
                    <Phone size={15} className="shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="tabular-nums">{localizeDigits(member.altPhone, lang)}</span>
                  </div>
                )}
                {(member.area || member.address) && (
                  <div className="flex items-start gap-2">
                    <MapPin size={15} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>{[member.area, member.address].filter(Boolean).join(", ")}</span>
                  </div>
                )}
              </div>
            </div>
            <dl className="mt-4 divide-y divide-slate-100 text-sm dark:divide-slate-800">
              <InfoRow label={o.collector} value={member.collector?.name || o.noCollector} />
              {member.referenceName && <InfoRow label={d.reference} value={member.referenceName} />}
              <InfoRow label={d.sms} value={member.smsOptIn ? d.smsOn : d.smsOff} />
              {member.note && <InfoRow label={d.note} value={member.note} />}
            </dl>
          </section>

          {/* Pledge */}
          <section className={`${panel} p-4 sm:p-5`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{d.pledgeCard}</h2>
              <Repeat size={17} className="text-teal-600 dark:text-teal-400" aria-hidden="true" />
            </div>
            {pledge ? (
              <div className="mt-3">
                <p className="text-[26px] font-semibold leading-tight tabular-nums text-slate-900 dark:text-slate-100">
                  {taka(pledge.amount, lang)}
                  <span className="ms-1.5 text-base font-normal text-slate-500 dark:text-slate-400">/ {t.common.frequencyUnit[pledge.frequency]}</span>
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
                  <CalendarClock size={14} aria-hidden="true" />
                  {t.common.frequency[pledge.frequency]} · {d.since(monthLabel(pledge.startMonth, t, lang))}
                </p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{d.noPledge}</p>
            )}
            {canManage && (
              <button type="button" className={`${btn.soft} mt-4 w-full`} onClick={() => setPledgeOpen(true)}>
                <Repeat size={15} aria-hidden="true" />
                {d.changePledge}
              </button>
            )}

            {pledges.length > 1 && (
              <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">{d.pledgeHistory}</h3>
                <ul className="space-y-2 text-sm">
                  {pledges.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3">
                      <span className="text-slate-500 dark:text-slate-400">
                        {d.pledgeRange(monthLabel(item.startMonth, t, lang), item.endMonth ? monthLabel(item.endMonth, t, lang) : d.ongoing)}
                      </span>
                      <span className="shrink-0 font-medium tabular-nums text-slate-800 dark:text-slate-200">
                        {t.common.perFrequency(formatNumber(item.amount, lang), t.common.frequencyUnit[item.frequency])}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {canManage && <PortalLoginCard memberNo={member.memberNo} memberPhone={member.phone} />}
        </aside>
      </div>

      <PledgeDialog open={pledgeOpen} memberNo={member.memberNo} current={pledge} onClose={() => setPledgeOpen(false)} onDone={refresh} />
      <WaiveDialog memberNo={member.memberNo} period={waivePeriod} onClose={() => setWaivePeriod(null)} onDone={refresh} />
      <DonorReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <dt className="shrink-0 text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 text-end text-slate-800 dark:text-slate-200">{value}</dd>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
      <div className="space-y-2">
        <div className="h-4 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-700" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-[92px] animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="h-72 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        <div className="h-72 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
      </div>
    </div>
  );
}
