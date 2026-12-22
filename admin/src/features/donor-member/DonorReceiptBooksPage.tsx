import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BookOpenText, Grid3x3, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorMemberApi } from "../../services/donorMemberApi";
import { donorMemberText } from "./donorMember.text";
import { donorOpsText } from "./donorOps.text";
import { DONOR_BOOK_STATUSES, type DonorCollector, type DonorReceiptBook, type DonorReceiptBookStatus } from "./donorMember.types";
import { displayDate, receiptBookPath, todayDhaka } from "./donorMemberFormat";
import { btn, EmptyPanel, field, FormField, PageHeading, panel, RowMenu, SelectField, Spinner, type RowMenuItem } from "./components/DonorBits";
import { BookStatusPill, UsageBar } from "./components/DonorOpsBits";

type Draft = {
  id: number | null;
  bookNo: string;
  startNo: string;
  endNo: string;
  collectorId: string;
  issuedOn: string;
  status: DonorReceiptBookStatus;
  note: string;
  used: number;
};

const blankDraft = (): Draft => ({ id: null, bookNo: "", startNo: "", endNo: "", collectorId: "", issuedOn: todayDhaka(), status: "ACTIVE", note: "", used: 0 });

export default function DonorReceiptBooksPage() {
  const t = useText(donorMemberText);
  const b = useText(donorOpsText).books;
  const lang = useLang();
  const navigate = useNavigate();
  const [books, setBooks] = useState<DonorReceiptBook[]>([]);
  const [collectors, setCollectors] = useState<DonorCollector[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const num = (value: number) => localizeDigits(value, lang);

  const load = async () => {
    setLoading(true);
    try {
      const [bookList, collectorList] = await Promise.all([donorMemberApi.receiptBooks(false), donorMemberApi.collectors().catch(() => [] as DonorCollector[])]);
      setBooks(bookList);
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

  const remove = (book: DonorReceiptBook) => {
    if (book.used > 0) {
      useToastStore.getState().show(b.deleteBlocked, "error");
      return;
    }
    useConfirmStore.getState().show({
      title: b.deleteTitle,
      message: b.deleteMessage(localizeDigits(book.bookNo, lang)),
      confirmText: t.detail.confirmDelete,
      danger: true,
      onConfirm: async () => {
        try {
          await donorMemberApi.removeReceiptBook(book.id);
          useToastStore.getState().show(b.deleted, "success");
          setBooks((prev) => prev.filter((x) => x.id !== book.id));
        } catch {
          // interceptor toasts
        }
      },
    });
  };

  const edit = (book: DonorReceiptBook) =>
    setDraft({
      id: book.id,
      bookNo: book.bookNo,
      startNo: String(book.startNo),
      endNo: String(book.endNo),
      collectorId: book.collector ? String(book.collector.id) : "",
      issuedOn: book.issuedOn || "",
      status: book.status,
      note: book.note || "",
      used: book.used,
    });

  const menuFor = (book: DonorReceiptBook): RowMenuItem[] => [
    { label: b.leaves, icon: Grid3x3, onClick: () => navigate(receiptBookPath(book.id)) },
    { label: t.common.edit, icon: Pencil, onClick: () => edit(book) },
    { label: t.common.delete, icon: Trash2, onClick: () => remove(book), danger: true, hidden: book.used > 0 },
  ];

  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 pb-8">
      <PageHeading
        title={b.title}
        subtitle={b.subtitle}
        backTo="/donor-members"
        backLabel={t.common.backToList}
        actions={
          <button type="button" className={btn.primary} onClick={() => setDraft(blankDraft())}>
            <Plus size={17} aria-hidden="true" />
            {b.add}
          </button>
        }
      />

      <section className={`${panel} overflow-hidden`}>
        {loading ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-4">
                <div className="h-4 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                <div className="h-2.5 w-48 animate-pulse rounded-full bg-slate-100 dark:bg-slate-800" />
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
        ) : books.length === 0 ? (
          <EmptyPanel
            icon={BookOpenText}
            title={b.empty}
            hint={b.emptyHint}
            action={
              <button type="button" className={btn.primary} onClick={() => setDraft(blankDraft())}>
                <Plus size={17} aria-hidden="true" />
                {b.add}
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-[15px]">
              <thead>
                <tr className="bg-slate-50 text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                  <th className="py-3 pe-4 ps-5 text-start font-medium">{b.col.book}</th>
                  <th className="px-4 py-3 text-start font-medium">{b.col.range}</th>
                  <th className="px-4 py-3 text-start font-medium">{b.col.collector}</th>
                  <th className="px-4 py-3 text-start font-medium">{b.col.status}</th>
                  <th className="w-[240px] px-4 py-3 text-start font-medium">{b.col.usage}</th>
                  <th className="px-4 py-3 text-start font-medium">{b.col.next}</th>
                  <th className="py-3 pe-5 ps-4 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody>
                {books.map((book) => {
                  const total = book.endNo - book.startNo + 1;
                  return (
                    <tr key={book.id} className="border-t border-slate-100 transition-colors hover:bg-slate-50/70 dark:border-slate-800 dark:hover:bg-slate-800/30">
                      <td className="py-3 pe-4 ps-5">
                        <Link to={receiptBookPath(book.id)} className="font-semibold text-slate-900 hover:text-teal-700 hover:underline dark:text-slate-100 dark:hover:text-teal-300">
                          {localizeDigits(book.bookNo, lang)}
                        </Link>
                        {book.issuedOn && <span className="block text-[13px] text-slate-500 dark:text-slate-400">{displayDate(book.issuedOn, lang)}</span>}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-700 dark:text-slate-300">{b.range(num(book.startNo), num(book.endNo))}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{book.collector?.name || <span className="text-slate-400">{b.noCollector}</span>}</td>
                      <td className="px-4 py-3">
                        <BookStatusPill status={book.status} />
                      </td>
                      <td className="px-4 py-3">
                        <UsageBar used={book.used} voided={book.voided} total={total} />
                        <span className="mt-1 block text-xs tabular-nums text-slate-500 dark:text-slate-400">{b.usage(num(book.used), num(book.voided), num(book.remaining))}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold tabular-nums text-teal-700 dark:text-teal-300">
                        {book.nextLeaf ? num(book.nextLeaf) : <span className="font-normal text-slate-400">{b.noNextLeaf}</span>}
                      </td>
                      <td className="py-3 pe-4 ps-4">
                        <div className="flex justify-end">
                          <RowMenu items={menuFor(book)} label={t.common.moreActions} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <BookDialog draft={draft} collectors={collectors} onClose={() => setDraft(null)} onSaved={() => void load()} />
    </div>
  );
}

function BookDialog({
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
  const b = useText(donorOpsText).books;
  const lang = useLang();
  const [form, setForm] = useState<Draft>(blankDraft);
  const [errors, setErrors] = useState<{ bookNo?: string; startNo?: string; endNo?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (draft) {
      setForm(draft);
      setErrors({});
      setBusy(false);
    }
  }, [draft]);

  const collectorOptions = useMemo(() => collectors.filter((c) => c.isActive || String(c.id) === form.collectorId), [collectors, form.collectorId]);

  if (!draft) return null;
  const isNew = draft.id === null;
  const setNum = (key: "startNo" | "endNo", raw: string) => {
    setErrors((prev) => ({ ...prev, [key]: undefined }));
    setForm((prev) => ({ ...prev, [key]: localizeDigits(raw, "en").replace(/\D/g, "").slice(0, 9) }));
  };

  const submit = async () => {
    const start = Number(form.startNo);
    const end = Number(form.endNo);
    const next: typeof errors = {};
    if (!form.bookNo.trim()) next.bookNo = t.form.required;
    if (!form.startNo || !Number.isInteger(start) || start <= 0) next.startNo = t.form.required;
    if (!form.endNo || !Number.isInteger(end) || end <= 0) next.endNo = t.form.required;
    else if (start && end < start) next.endNo = b.rangeError;
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    const body = {
      bookNo: form.bookNo.trim(),
      startNo: start,
      endNo: end,
      collectorId: form.collectorId ? Number(form.collectorId) : null,
      issuedOn: form.issuedOn || null,
      status: form.status,
      note: form.note.trim() || null,
    };
    setBusy(true);
    try {
      if (isNew) await donorMemberApi.createReceiptBook(body);
      else await donorMemberApi.updateReceiptBook(draft.id as number, body);
      useToastStore.getState().show(isNew ? b.created : b.updated, "success");
      onSaved();
      onClose();
    } catch {
      // interceptor toasts (overlapping range, duplicate book no.)
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={isNew ? b.addTitle : b.editTitle} onClose={busy ? () => undefined : onClose} maxWidthClassName="max-w-lg">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label={b.bookNo} required error={errors.bookNo}>
            <input
              className={`${field.input} ${errors.bookNo ? field.invalid : ""}`}
              autoFocus
              maxLength={40}
              value={form.bookNo}
              placeholder={b.bookNoPlaceholder}
              onChange={(e) => {
                setErrors((prev) => ({ ...prev, bookNo: undefined }));
                setForm((prev) => ({ ...prev, bookNo: e.target.value }));
              }}
            />
          </FormField>
          <FormField label={b.startNo} required error={errors.startNo}>
            <input
              className={`${field.input} tabular-nums ${errors.startNo ? field.invalid : ""}`}
              inputMode="numeric"
              disabled={draft.used > 0}
              value={localizeDigits(form.startNo, lang)}
              onChange={(e) => setNum("startNo", e.target.value)}
            />
          </FormField>
          <FormField label={b.endNo} required error={errors.endNo}>
            <input
              className={`${field.input} tabular-nums ${errors.endNo ? field.invalid : ""}`}
              inputMode="numeric"
              value={localizeDigits(form.endNo, lang)}
              onChange={(e) => setNum("endNo", e.target.value)}
            />
          </FormField>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>{b.collector}</span>
            <SelectField value={form.collectorId} onChange={(v) => setForm((prev) => ({ ...prev, collectorId: v }))} ariaLabel={b.collector}>
              <option value="">{b.noCollector}</option>
              {collectorOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectField>
          </div>
          <FormField label={b.issuedOn}>
            <input type="date" className={field.input} value={form.issuedOn} onChange={(e) => setForm((prev) => ({ ...prev, issuedOn: e.target.value }))} />
          </FormField>
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>{b.status}</span>
            <SelectField value={form.status} onChange={(v) => setForm((prev) => ({ ...prev, status: v as DonorReceiptBookStatus }))} ariaLabel={b.status}>
              {DONOR_BOOK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {b.statusName[s]}
                </option>
              ))}
            </SelectField>
          </div>
          <FormField label={b.note}>
            <input className={field.input} maxLength={255} value={form.note} onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))} />
          </FormField>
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
