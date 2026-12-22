import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, ExternalLink, RefreshCw } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorMemberApi } from "../../services/donorMemberApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import type { DonorBookLeaves, DonorLeaf, DonorReceiptBook } from "./donorMember.types";
import { displayDate, taka } from "./donorMemberFormat";
import { btn, EmptyPanel, field, FormField, MetricTile, PageHeading, panel, Spinner, useDonorPerms } from "./components/DonorBits";
import { BookStatusPill, UsageBar } from "./components/DonorOpsBits";

type LeafTone = "USED" | "VOID" | "UNUSED" | "GAP";

const LEAF_TONE: Record<LeafTone, string> = {
  USED: "border-emerald-300 bg-emerald-500 text-white hover:bg-emerald-600 dark:border-emerald-700 dark:bg-emerald-600",
  VOID: "border-rose-300 bg-rose-100 text-rose-700 line-through hover:bg-rose-200 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  UNUSED: "border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:bg-teal-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-teal-950/30",
  GAP: "border-amber-400 bg-amber-100 text-amber-900 ring-1 ring-amber-300 hover:bg-amber-200 dark:border-amber-600 dark:bg-amber-900/50 dark:text-amber-100 dark:ring-amber-700",
};

const LEGEND_DOT: Record<LeafTone, string> = {
  USED: "bg-emerald-500",
  VOID: "bg-rose-300",
  UNUSED: "border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900",
  GAP: "bg-amber-300",
};

export default function DonorReceiptBookDetailPage() {
  const t = useText(donorMemberText);
  const o = useText(donorOpsText);
  const bd = o.bookDetail;
  const b = o.books;
  const lang = useLang();
  const { canManage } = useDonorPerms();
  const id = Number(useParams().id) || 0;
  const [data, setData] = useState<DonorBookLeaves | null>(null);
  const [book, setBook] = useState<DonorReceiptBook | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [voidLeaf, setVoidLeaf] = useState<number | null>(null);
  const [info, setInfo] = useState<DonorLeaf | null>(null);
  const num = (value: number) => localizeDigits(value, lang);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await donorMemberApi.bookLeaves(id);
      setData(res);
      const meta = res.book ?? (await donorMemberApi.receiptBooks().catch(() => [] as DonorReceiptBook[])).find((x) => x.id === id) ?? null;
      setBook(meta);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const gapSet = useMemo(() => new Set(data?.gaps ?? []), [data]);
  const leaves = useMemo(() => {
    if (data?.leaves.length) return [...data.leaves].sort((x, y) => x.leafNo - y.leafNo);
    // No leaf list but the range is known - render every leaf as blank.
    if (!book) return [];
    return Array.from({ length: Math.max(0, book.endNo - book.startNo + 1) }, (_, i) => ({ leafNo: book.startNo + i, state: "UNUSED" as const }));
  }, [data, book]);

  const toneOf = (leaf: DonorLeaf): LeafTone => (leaf.state === "UNUSED" && gapSet.has(leaf.leafNo) ? "GAP" : leaf.state);

  const counts = useMemo(
    () => ({
      used: leaves.filter((l) => l.state === "USED").length,
      voided: leaves.filter((l) => l.state === "VOID").length,
      blank: leaves.filter((l) => l.state === "UNUSED").length,
    }),
    [leaves],
  );

  const clickLeaf = (leaf: DonorLeaf) => {
    if (leaf.state === "USED") {
      setInfo(leaf);
      return;
    }
    if (!canManage) return;
    if (leaf.state === "UNUSED") {
      setVoidLeaf(leaf.leafNo);
      return;
    }
    if (leaf.state === "VOID" && leaf.void?.id) {
      const voidId = leaf.void.id;
      useConfirmStore.getState().show({
        title: bd.unvoidTitle,
        message: `${bd.unvoidMessage(num(leaf.leafNo))}${leaf.void.reason ? `\n${bd.voidReason(leaf.void.reason)}` : ""}`,
        confirmText: t.detail.confirmRemove,
        onConfirm: async () => {
          try {
            await donorMemberApi.removeVoid(voidId);
            useToastStore.getState().show(bd.unvoided, "success");
            await load();
          } catch {
            // interceptor toasts
          }
        },
      });
    }
  };

  const title = book ? bd.title(localizeDigits(book.bookNo, lang)) : b.title;

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
      <PageHeading
        title={title}
        subtitle={
          book ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="tabular-nums">{b.range(num(book.startNo), num(book.endNo))}</span>
              <span>·</span>
              <span>{book.collector?.name || b.noCollector}</span>
              <BookStatusPill status={book.status} />
            </span>
          ) : undefined
        }
        backTo="/donor-members/receipt-books"
        backLabel={bd.back}
      />

      {loading && !data ? (
        <div className="h-96 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
      ) : error || !data ? (
        <section className={panel}>
          <EmptyPanel
            icon={RefreshCw}
            title={error ? t.common.loadFailed : bd.notFound}
            action={
              <button type="button" className={btn.secondary} onClick={() => void load()}>
                <RefreshCw size={15} aria-hidden="true" />
                {t.common.retry}
              </button>
            }
          />
        </section>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricTile label={bd.legend.USED} value={num(counts.used)} tone="emerald" />
            <MetricTile label={bd.legend.VOID} value={num(counts.voided)} tone="rose" />
            <MetricTile label={bd.legend.UNUSED} value={num(counts.blank)} tone="slate" />
            <MetricTile label={bd.legend.GAP} value={num(data.gaps.length)} tone={data.gaps.length ? "amber" : "slate"} />
          </div>

          {data.gaps.length > 0 && (
            <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  {bd.gapsTitle}: {data.gaps.map((g) => num(g)).join(", ")}
                </p>
                <p className="mt-0.5 leading-relaxed">{bd.gapsHint}</p>
              </div>
            </div>
          )}

          <section className={`${panel} p-4 sm:p-5`}>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-3 text-sm text-slate-600 dark:text-slate-400">
                {(["USED", "VOID", "UNUSED", "GAP"] as LeafTone[]).map((tone) => (
                  <span key={tone} className="inline-flex items-center gap-1.5">
                    <span className={`h-3.5 w-3.5 rounded ${LEGEND_DOT[tone]}`} aria-hidden="true" />
                    {bd.legend[tone]}
                  </span>
                ))}
              </div>
              {book && (
                <div className="w-full sm:w-64">
                  <UsageBar used={counts.used} voided={counts.voided} total={leaves.length} />
                </div>
              )}
            </div>
            {canManage && <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">{bd.gridHint}</p>}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-2">
              {leaves.map((leaf) => {
                const tone = toneOf(leaf);
                const clickable = leaf.state === "USED" || canManage;
                const tip =
                  leaf.state === "USED" && leaf.payment
                    ? bd.usedBy(leaf.payment.member.name, localizeDigits(leaf.payment.receiptNo, lang), taka(leaf.payment.amount, lang))
                    : leaf.state === "VOID" && leaf.void
                      ? bd.voidReason(leaf.void.reason)
                      : bd.legend[tone];
                return (
                  <button
                    key={leaf.leafNo}
                    type="button"
                    title={`${bd.leafInfo(num(leaf.leafNo))} — ${tip}`}
                    disabled={!clickable}
                    onClick={() => clickLeaf(leaf)}
                    className={`h-11 rounded-lg border text-sm font-semibold tabular-nums transition disabled:cursor-default ${LEAF_TONE[tone]}`}
                  >
                    {num(leaf.leafNo)}
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}

      <VoidDialog bookId={id} leafNo={voidLeaf} onClose={() => setVoidLeaf(null)} onDone={() => void load()} />

      {info?.payment && (
        <Modal open title={bd.leafInfo(num(info.leafNo))} onClose={() => setInfo(null)} maxWidthClassName="max-w-sm">
          <div className="space-y-3 text-[15px] text-slate-700 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              {info.payment.member.name} <span className="font-normal text-slate-500">({t.common.memberNo} {num(info.payment.member.memberNo)})</span>
            </p>
            <p>
              {o.common.receiptNo}: {localizeDigits(info.payment.receiptNo, lang)} · {displayDate(info.payment.paidOn, lang)}
            </p>
            <p className="text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">{taka(info.payment.amount, lang)}</p>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className={btn.secondary} onClick={() => setInfo(null)}>
                {t.common.close}
              </button>
              <Link to={`/donor-members/${info.payment.member.memberNo}`} className={btn.primary}>
                <ExternalLink size={15} aria-hidden="true" />
                {bd.openMember}
              </Link>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function VoidDialog({ bookId, leafNo, onClose, onDone }: { bookId: number; leafNo: number | null; onClose: () => void; onDone: () => void }) {
  const t = useText(donorMemberText);
  const bd = useText(donorOpsText).bookDetail;
  const lang = useLang();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setReason("");
    setError("");
    setBusy(false);
  }, [leafNo]);

  if (leafNo === null) return null;

  const submit = async () => {
    if (!reason.trim()) {
      setError(t.form.required);
      return;
    }
    setBusy(true);
    try {
      await donorMemberApi.voidLeaf(bookId, { leafNo, reason: reason.trim() });
      useToastStore.getState().show(bd.voided, "success");
      onDone();
      onClose();
    } catch {
      // interceptor toasts
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={bd.voidTitle} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-md">
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">{bd.voidMessage(localizeDigits(leafNo, lang))}</p>
        <FormField label={bd.reason} required error={error}>
          <input
            className={`${field.input} ${error ? field.invalid : ""}`}
            autoFocus
            maxLength={255}
            value={reason}
            placeholder={bd.reasonPlaceholder}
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
          <button type="button" className={btn.danger} onClick={submit} disabled={busy}>
            {busy && <Spinner light />}
            {bd.voidSubmit}
          </button>
        </div>
      </div>
    </Modal>
  );
}
