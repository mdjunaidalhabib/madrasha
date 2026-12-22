import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowRightLeft, HandCoins, History, Printer, RefreshCw, Trash2, UserPlus, Users, Wallet } from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import SearchInput from "../../components/common/SearchInput";
import { donorMemberApi } from "../../services/donorMemberApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import type { DonorCollector, DonorHandover, DonorMemberListItem, DonorPendingPayment } from "./donorMember.types";
import { displayDate, taka, todayDhaka } from "./donorMemberFormat";
import { btn, DueBadge, EmptyPanel, field, MemberAvatar, MetricTile, PageHeading, panel, SelectField, Spinner, useDonorPerms } from "./components/DonorBits";
import HandoverReceiptModal from "./components/HandoverReceiptModal";

const SEARCH_DEBOUNCE_MS = 300;

export default function DonorCollectorDetailPage() {
  const t = useText(donorMemberText);
  const o = useText(donorOpsText);
  const d = o.collectorDetail;
  const lang = useLang();
  const location = useLocation();
  const { canManage } = useDonorPerms();
  const id = Number(useParams().id) || 0;

  const [collectors, setCollectors] = useState<DonorCollector[]>([]);
  const [pending, setPending] = useState<DonorPendingPayment[]>([]);
  const [handovers, setHandovers] = useState<DonorHandover[]>([]);
  const [members, setMembers] = useState<DonorMemberListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [receiptId, setReceiptId] = useState<number | null>(null);
  const pendingRef = useRef<HTMLElement>(null);

  const collector = collectors.find((c) => c.id === id) ?? null;

  const loadCash = useCallback(async () => {
    const [p, h] = await Promise.all([donorMemberApi.pendingCash(id), donorMemberApi.handovers(id)]);
    setPending(p);
    setHandovers(h);
  }, [id]);

  const loadMembers = useCallback(async () => {
    const res = await donorMemberApi.list({ collectorId: id, pageSize: 200 }, true);
    setMembers(res.items);
  }, [id]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await donorMemberApi.collectors();
      setCollectors(list);
      await Promise.all([loadCash(), loadMembers()]);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [loadCash, loadMembers]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!loading && location.hash === "#pending") pendingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [loading, location.hash]);

  const refreshCollector = async () => {
    const list = await donorMemberApi.collectors().catch(() => null);
    if (list) setCollectors(list);
  };

  if (loading && !collector) {
    return (
      <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
        <div className="h-16 w-72 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
        <div className="grid grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
      </div>
    );
  }

  if (error || !collector) {
    return (
      <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
        <PageHeading title={o.collectors.title} backTo="/donor-members/collectors" backLabel={d.back} />
        <section className={panel}>
          <EmptyPanel
            icon={RefreshCw}
            title={error ? t.common.loadFailed : d.notFound}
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

  const handedTotal = handovers.reduce((sum, h) => sum + h.amount, 0);

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
      <PageHeading
        title={collector.name}
        subtitle={[collector.phone ? localizeDigits(collector.phone, lang) : "", collector.user ? `${o.collectors.userLinked}: ${collector.user.name}` : ""]
          .filter(Boolean)
          .join(" · ")}
        backTo="/donor-members/collectors"
        backLabel={d.back}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MetricTile label={d.tiles.members} value={localizeDigits(members.length || collector.memberCount, lang)} icon={Users} tone="teal" />
        <MetricTile label={d.tiles.cash} value={taka(collector.cashInHand, lang)} icon={Wallet} tone={collector.cashInHand > 0 ? "amber" : "slate"} />
        <MetricTile label={d.tiles.handovers} value={taka(handedTotal, lang)} icon={History} tone="emerald" />
      </div>

      <PendingSection
        sectionRef={pendingRef}
        collector={collector}
        pending={pending}
        onReceived={async (handover) => {
          await Promise.all([loadCash().catch(() => undefined), refreshCollector()]);
          if (handover.id) setReceiptId(handover.id);
        }}
      />

      <section className={`${panel} overflow-hidden`}>
        <h2 className="border-b border-slate-100 px-5 py-3.5 text-base font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">{d.historyTitle}</h2>
        {handovers.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">{d.noHistory}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-[15px]">
              <thead>
                <tr className="bg-slate-50 text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                  <th className="py-2.5 pe-3 ps-5 text-start font-medium">{o.handoverReceipt.handoverNo}</th>
                  <th className="px-3 py-2.5 text-start font-medium">{o.common.date}</th>
                  <th className="px-3 py-2.5 text-end font-medium">{o.common.amount}</th>
                  <th className="px-3 py-2.5 text-start font-medium">{d.receiptCount}</th>
                  <th className="px-3 py-2.5 text-start font-medium">{d.receivedBy}</th>
                  <th className="px-3 py-2.5 text-start font-medium">{o.common.note}</th>
                  <th className="py-2.5 pe-5 ps-3 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody>
                {handovers.map((h) => (
                  <tr key={h.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2.5 pe-3 ps-5 font-medium tabular-nums text-slate-800 dark:text-slate-100">{h.handoverNo ? localizeDigits(h.handoverNo, lang) : t.common.dash}</td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-800 dark:text-slate-200">{displayDate(h.handedOn, lang)}</td>
                    <td className="px-3 py-2.5 text-end font-semibold tabular-nums text-slate-900 dark:text-slate-100">{taka(h.amount, lang)}</td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-400">{localizeDigits(h.paymentCount, lang)}</td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">{h.receivedByName || t.common.dash}</td>
                    <td className="max-w-[220px] truncate px-3 py-2.5 text-slate-600 dark:text-slate-400">{h.note || t.common.dash}</td>
                    <td className="py-2 pe-4 ps-3">
                      <div className="flex justify-end gap-1">
                        <button type="button" className={btn.outlineSm} onClick={() => setReceiptId(h.id)}>
                          <Printer size={15} aria-hidden="true" />
                          {d.printReceipt}
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            className={`${btn.icon} hover:!bg-rose-50 hover:!text-rose-600 dark:hover:!bg-rose-950/40`}
                            title={d.deleteHandover}
                            aria-label={d.deleteHandover}
                            onClick={() =>
                              useConfirmStore.getState().show({
                                title: d.deleteHandoverTitle,
                                message: d.deleteHandoverMessage(taka(h.amount, lang)),
                                confirmText: d.deleteHandover,
                                danger: true,
                                onConfirm: async () => {
                                  try {
                                    await donorMemberApi.removeHandover(h.id);
                                    useToastStore.getState().show(d.handoverDeleted, "success");
                                    await Promise.all([loadCash(), refreshCollector()]);
                                  } catch {
                                    // interceptor toasts
                                  }
                                },
                              })
                            }
                          >
                            <Trash2 size={16} />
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

      <MembersSection
        collector={collector}
        collectors={collectors}
        members={members}
        onChanged={async () => {
          await Promise.all([loadMembers().catch(() => undefined), refreshCollector()]);
        }}
      />

      <HandoverReceiptModal handoverId={receiptId} onClose={() => setReceiptId(null)} />
    </div>
  );
}

function PendingSection({
  sectionRef,
  collector,
  pending,
  onReceived,
}: {
  sectionRef: RefObject<HTMLElement>;
  collector: DonorCollector;
  pending: DonorPendingPayment[];
  onReceived: (handover: DonorHandover) => Promise<void>;
}) {
  const t = useText(donorMemberText);
  const o = useText(donorOpsText);
  const d = o.collectorDetail;
  const lang = useLang();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [handedOn, setHandedOn] = useState(todayDhaka());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  // Everything pending is ticked by default.
  useEffect(() => {
    setSelected(new Set(pending.map((p) => p.id)));
  }, [pending]);

  const chosen = pending.filter((p) => selected.has(p.id));
  const sum = chosen.reduce((acc, p) => acc + p.amount, 0);
  const allOn = pending.length > 0 && chosen.length === pending.length;

  const toggle = (paymentId: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(paymentId)) next.delete(paymentId);
      else next.add(paymentId);
      return next;
    });

  const receive = () => {
    if (!chosen.length) {
      useToastStore.getState().show(d.nothingSelected, "error");
      return;
    }
    useConfirmStore.getState().show({
      title: d.receiveConfirmTitle,
      message: d.receiveConfirm(collector.name, localizeDigits(chosen.length, lang), taka(sum, lang)),
      confirmText: d.receive,
      onConfirm: async () => {
        setBusy(true);
        try {
          const handover = await donorMemberApi.createHandover(collector.id, {
            paymentIds: chosen.map((p) => p.id),
            handedOn: handedOn || todayDhaka(),
            note: note.trim() || undefined,
          });
          useToastStore.getState().show(d.received, "success");
          setNote("");
          await onReceived(handover);
        } catch {
          // interceptor toasts
        } finally {
          setBusy(false);
        }
      },
    });
  };

  return (
    <section ref={sectionRef} id="pending" className={`${panel} scroll-mt-20 overflow-hidden`}>
      <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{d.pendingTitle}</h2>
        {pending.length > 0 && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{d.pendingHint}</p>}
      </div>
      {pending.length === 0 ? (
        <EmptyPanel icon={HandCoins} title={d.noPending} />
      ) : (
        <>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full min-w-[640px] border-collapse text-[15px]">
              <thead className="sticky top-0 z-[1]">
                <tr className="bg-slate-50 text-sm text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  <th className="w-12 py-2.5 ps-5 text-start font-medium">
                    <input
                      type="checkbox"
                      className="h-[18px] w-[18px] accent-teal-600"
                      checked={allOn}
                      aria-label={d.selectAll}
                      onChange={() => setSelected(allOn ? new Set() : new Set(pending.map((p) => p.id)))}
                    />
                  </th>
                  <th className="px-3 py-2.5 text-start font-medium">{o.common.receiptNo}</th>
                  <th className="px-3 py-2.5 text-start font-medium">{o.common.leafNo}</th>
                  <th className="px-3 py-2.5 text-start font-medium">{o.common.member}</th>
                  <th className="px-3 py-2.5 text-start font-medium">{o.common.date}</th>
                  <th className="py-2.5 pe-5 ps-3 text-end font-medium">{o.common.amount}</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => toggle(p.id)}
                    className={`cursor-pointer border-t border-slate-100 transition-colors dark:border-slate-800 ${selected.has(p.id) ? "bg-teal-50/50 dark:bg-teal-950/20" : "hover:bg-slate-50 dark:hover:bg-slate-800/30"}`}
                  >
                    <td className="py-2.5 ps-5">
                      <input
                        type="checkbox"
                        className="h-[18px] w-[18px] accent-teal-600"
                        checked={selected.has(p.id)}
                        onChange={() => toggle(p.id)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={p.receiptNo}
                      />
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-800 dark:text-slate-200">{localizeDigits(p.receiptNo, lang)}</td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-400">{p.bookReceiptNo ? localizeDigits(p.bookReceiptNo, lang) : t.common.dash}</td>
                    <td className="px-3 py-2.5 text-slate-800 dark:text-slate-200">
                      {p.member.name} <span className="text-[13px] text-slate-500">({localizeDigits(p.member.memberNo, lang)})</span>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-400">{displayDate(p.paidOn, lang)}</td>
                    <td className="py-2.5 pe-5 ps-3 text-end font-semibold tabular-nums text-slate-900 dark:text-slate-100">{taka(p.amount, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-3 border-t border-slate-100 p-4 dark:border-slate-800 lg:flex-row lg:items-end">
            <p className="text-base font-semibold text-slate-900 dark:text-slate-100 lg:me-auto lg:self-center">
              {d.selected(localizeDigits(chosen.length, lang), taka(sum, lang))}
            </p>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 lg:w-44">
              {d.handedOn}
              <input type="date" className={field.input} value={handedOn} max={todayDhaka()} onChange={(e) => setHandedOn(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 lg:w-64">
              {o.common.note}
              <input className={field.input} maxLength={255} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <button type="button" className={`${btn.primary} h-11`} disabled={busy || !chosen.length} onClick={receive}>
              {busy ? <Spinner light /> : <HandCoins size={17} aria-hidden="true" />}
              {d.receive}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function MembersSection({
  collector,
  collectors,
  members,
  onChanged,
}: {
  collector: DonorCollector;
  collectors: DonorCollector[];
  members: DonorMemberListItem[];
  onChanged: () => Promise<void>;
}) {
  const t = useText(donorMemberText);
  const o = useText(donorOpsText);
  const d = o.collectorDetail;
  const lang = useLang();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<DonorMemberListItem[]>([]);
  const seq = useRef(0);

  useEffect(() => setSelected(new Set()), [members]);

  useEffect(() => {
    const query = search.trim();
    if (!query) {
      setMatches([]);
      return;
    }
    const mine = ++seq.current;
    const timer = window.setTimeout(async () => {
      try {
        const res = await donorMemberApi.list({ search: localizeDigits(query, "en"), pageSize: 8 }, true);
        if (mine === seq.current) setMatches(res.items);
      } catch {
        if (mine === seq.current) setMatches([]);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const others = useMemo(() => collectors.filter((c) => c.id !== collector.id && c.isActive), [collectors, collector.id]);
  const allOn = members.length > 0 && selected.size === members.length;

  const toggle = (memberNo: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(memberNo)) next.delete(memberNo);
      else next.add(memberNo);
      return next;
    });

  const reassign = async () => {
    const to = collectors.find((c) => String(c.id) === target);
    if (!to || !selected.size) return;
    setBusy(true);
    try {
      await donorMemberApi.assignCollectorMembers(to.id, [...selected]);
      useToastStore.getState().show(d.reassigned(localizeDigits(selected.size, lang), to.name), "success");
      setTarget("");
      await onChanged();
    } catch {
      // interceptor toasts
    } finally {
      setBusy(false);
    }
  };

  const bringHere = async (item: DonorMemberListItem) => {
    try {
      await donorMemberApi.assignCollectorMembers(collector.id, [item.memberNo]);
      useToastStore.getState().show(d.added(item.name), "success");
      setSearch("");
      await onChanged();
    } catch {
      // interceptor toasts
    }
  };

  return (
    <section className={`${panel} overflow-hidden`}>
      <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800 lg:flex-row lg:items-center lg:justify-between">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{d.membersTitle}</h2>
        <SearchInput value={search} onChange={setSearch} placeholder={d.addMemberHint} className="w-full lg:w-96">
          {search.trim() && (
            <div className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900">
              {matches.length === 0 ? (
                <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">{t.collect.noMatch}</div>
              ) : (
                <ul className="max-h-[320px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                  {matches.map((item) => {
                    const here = item.collector?.id === collector.id;
                    return (
                      <li key={item.memberNo} className="flex items-center gap-3 px-4 py-2.5">
                        <MemberAvatar src={item.photoUrl} name={item.name} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-slate-900 dark:text-slate-100">{item.name}</span>
                          <span className="block text-[13px] text-slate-500 dark:text-slate-400">
                            {t.common.memberNo} {localizeDigits(item.memberNo, lang)}
                            {item.collector && !here && <> · {d.currentCollector(item.collector.name)}</>}
                          </span>
                        </span>
                        {!here && (
                          <button type="button" className={btn.soft} onClick={() => void bringHere(item)}>
                            <UserPlus size={15} aria-hidden="true" />
                            {d.bringHere}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </SearchInput>
      </div>

      {members.length === 0 ? (
        <EmptyPanel icon={Users} title={d.noMembers} hint={d.noMembersHint} />
      ) : (
        <>
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full min-w-[640px] border-collapse text-[15px]">
              <thead className="sticky top-0 z-[1]">
                <tr className="bg-slate-50 text-sm text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  <th className="w-12 py-2.5 ps-5 text-start font-medium">
                    <input
                      type="checkbox"
                      className="h-[18px] w-[18px] accent-teal-600"
                      checked={allOn}
                      aria-label={d.selectMembers}
                      onChange={() => setSelected(allOn ? new Set() : new Set(members.map((m) => m.memberNo)))}
                    />
                  </th>
                  <th className="px-3 py-2.5 text-start font-medium">{t.list.col.member}</th>
                  <th className="px-3 py-2.5 text-start font-medium">{o.common.area}</th>
                  <th className="py-2.5 pe-5 ps-3 text-start font-medium">{t.list.col.due}</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.memberNo} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2.5 ps-5">
                      <input type="checkbox" className="h-[18px] w-[18px] accent-teal-600" checked={selected.has(m.memberNo)} onChange={() => toggle(m.memberNo)} aria-label={m.name} />
                    </td>
                    <td className="px-3 py-2.5">
                      <Link to={`/donor-members/${m.memberNo}`} className="font-medium text-slate-900 hover:text-teal-700 hover:underline dark:text-slate-100 dark:hover:text-teal-300">
                        {m.name}
                      </Link>
                      <span className="block text-[13px] text-slate-500 dark:text-slate-400">
                        {t.common.memberNo} {localizeDigits(m.memberNo, lang)}
                        {m.phone && <> · {localizeDigits(m.phone, lang)}</>}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">{m.area || t.common.dash}</td>
                    <td className="py-2.5 pe-5 ps-3">
                      <DueBadge amount={m.totalDue} text={taka(m.totalDue, lang)} noDueText={t.common.noDue} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {selected.size > 0 && (
            <div className="flex flex-col gap-2 border-t border-slate-100 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/30 sm:flex-row sm:items-center">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300 sm:me-auto">
                {d.reassignTo} ({localizeDigits(selected.size, lang)})
              </span>
              <div className="sm:w-64">
                <SelectField value={target} onChange={setTarget} ariaLabel={d.reassignTo}>
                  <option value="">{o.common.selectCollector}</option>
                  {others.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <button type="button" className={btn.primary} disabled={!target || busy} onClick={() => void reassign()}>
                {busy ? <Spinner light /> : <ArrowRightLeft size={16} aria-hidden="true" />}
                {d.reassign}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
