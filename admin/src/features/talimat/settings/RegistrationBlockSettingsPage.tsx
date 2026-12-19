import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Eraser, Layers, Pencil, Plus, Save, X } from "lucide-react";
import api from "../../../services/api";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import SectionCard from "../../../components/settings/SectionCard";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import { Skeleton } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { commonText, getText, LOCALE_MAP, useLang, useText, type Lang } from "@madrasha/shared-ui/src/i18n";
import { talimatSettingsText } from "./talimatSettings.text";
import {
  changedBlocks,
  computeLayout,
  draftFromSource,
  parsePositiveInt,
  type BlockDraft,
  type Obstacle,
  type RowIssue,
  type RowLayout,
} from "./registrationBlockLayout";

/** মূল ব্লক পূর্ণ হলে একই শ্রেণির জন্য যোগ করা বাড়তি রেঞ্জ (যেমন ৯০১–৯২০)। */
type ExtraBlock = {
  id: number;
  reg_no_start: number;
  reg_no_end: number;
  used_count: number;
  next_reg_no: number | null;
};

type BlockClass = {
  class_id: number;
  class_name_bn: string;
  reg_no_start: number | null;
  reg_no_end: number | null;
  used_count: number;
  next_reg_no: number | null;
  min_used_no: number | null;
  max_used_no: number | null;
  /** পুরনো ব্যাকএন্ডে না-ও থাকতে পারে, তাই ঐচ্ছিক। */
  extra_blocks?: ExtraBlock[];
  suggested_extra_start?: number;
};

type BlockDivision = {
  division_id: number;
  division_name_bn: string;
  plan_block_size: number | null;
  classes: BlockClass[];
};

const fmtNo = (n: number, lang: Lang) => n.toLocaleString(LOCALE_MAP[lang], { useGrouping: false });

const extrasOf = (c: BlockClass): ExtraBlock[] => c.extra_blocks ?? [];
const mainSizeOf = (c: BlockClass): number | null =>
  c.reg_no_start != null && c.reg_no_end != null ? c.reg_no_end - c.reg_no_start + 1 : null;

const smallBtn =
  "inline-flex h-9 shrink-0 touch-manipulation items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50";
const secondaryBtn = `${smallBtn} border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700`;
const primaryBtn = `${smallBtn} border-transparent bg-blue-600 text-white hover:bg-blue-700`;

/** ব্লকের ব্যবহার - পাতলা প্রগ্রেস বার (৯০%+ হলুদ, পূর্ণ হলে লাল)। */
function UsageBar({ used, size, full, label, text }: { used: number; size: number; full: boolean; label: string; text: string }) {
  const pct = size > 0 ? Math.min(100, (used / size) * 100) : 0;
  const tone = full ? "bg-red-500" : pct >= 90 ? "bg-amber-500" : "bg-blue-500";
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={size}
        aria-valuenow={Math.min(used, size)}
        className="h-1.5 w-full max-w-[12rem] overflow-hidden rounded-full bg-gray-100 dark:bg-slate-800"
      >
        <div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="shrink-0 text-xs tabular-nums text-gray-500 dark:text-slate-400">{text}</span>
    </div>
  );
}

/** প্রতিটি শ্রেণির জন্য ছাত্রদের রেজিস্ট্রেশন নম্বরের আলাদা ব্লক (যেমন ১-৫০,
 * ৫১-১০০)। নম্বর পুরো মাদ্রাসায় ইউনিক - নতুন ভর্তি/প্রমোশনে ছাত্র তার
 * শ্রেণির ব্লকের পরের ফাঁকা নম্বর পায়। এডিট মোডে পুরো পেজ একসাথে: সাইজ
 * বদলালে পরের ব্লকগুলো দরকার হলে নিজে নিচে সরে (registrationBlockLayout.ts),
 * আর সব বদল একটি রিকোয়েস্টে সেভ হয়। */
export default function RegistrationBlockSettingsPage() {
  const t = useText(talimatSettingsText);
  const cm = useText(commonText);
  const lang = useLang();
  const bn = (n: number) => fmtNo(n, lang);
  const [divisions, setDivisions] = useState<BlockDivision[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, BlockDraft>>({});
  const [allSize, setAllSize] = useState("");
  const [divSize, setDivSize] = useState<Record<number, string>>({});
  // অতিরিক্ত ব্লক যোগের ইনলাইন ফর্ম (এক সময়ে একটি শ্রেণিতে)
  const [addFor, setAddFor] = useState<number | null>(null);
  const [addSize, setAddSize] = useState("");
  const [addStart, setAddStart] = useState("");
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get("/madrasa-classes/registration-blocks");
      setDivisions(res.data || []);
    } catch (err: any) {
      useToastStore.getState().push("error", err?.response?.data?.message || getText(talimatSettingsText).regLoadFailed);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** বিভাগ ক্রমে, তার ভেতরে শ্রেণি ক্রমে - ক্যাসকেডের জন্য একটি ফ্ল্যাট লিস্ট। */
  const flat = useMemo(() => divisions.flatMap((d) => d.classes), [divisions]);

  /** সব শ্রেণির অতিরিক্ত ব্লক - এডিটে মূল ব্লক এগুলোর ভেতরে বসতে পারে না। */
  const obstacles = useMemo<Obstacle[]>(
    () => flat.flatMap((c) => extrasOf(c).map((e) => [e.reg_no_start, e.reg_no_end] as const)),
    [flat],
  );

  const layout = useMemo(
    () => (editing ? computeLayout(flat, drafts, obstacles) : []),
    [editing, flat, drafts, obstacles],
  );
  const layoutById = useMemo(() => new Map(layout.map((r) => [r.class_id, r])), [layout]);
  const changedCount = layout.filter((r) => r.changed).length;
  const issueCount = layout.filter((r) => r.issue).length;
  const hasPlanSizes = divisions.some((d) => d.plan_block_size != null && d.classes.length > 0);

  const startEdit = () => {
    const next: Record<number, BlockDraft> = {};
    flat.forEach((c) => (next[c.class_id] = draftFromSource(c)));
    setDrafts(next);
    setAllSize("");
    setDivSize({});
    setAddFor(null);
    setEditing(true);
  };

  const openAdd = (c: BlockClass) => {
    setAddFor(c.class_id);
    const size = mainSizeOf(c);
    setAddSize(size != null ? String(size) : "");
    setAddStart("");
  };

  const closeAdd = () => setAddFor(null);

  const submitAdd = async (c: BlockClass) => {
    const size = parsePositiveInt(addSize);
    const start = parsePositiveInt(addStart);
    if (typeof size !== "number" || start === "invalid" || adding) return;
    const body = start == null ? { size } : { reg_no_start: start, reg_no_end: start + size - 1 };
    setAdding(true);
    try {
      const res = await api.post(`/madrasa-classes/${c.class_id}/registration-blocks/extra`, body);
      useToastStore.getState().push("success", res.data?.message || getText(talimatSettingsText).extraAdded);
      setAddFor(null);
      await load();
    } catch (err: any) {
      useToastStore.getState().push("error", err?.response?.data?.message || getText(talimatSettingsText).extraAddFailed);
    } finally {
      setAdding(false);
    }
  };

  const confirmDeleteExtra = (c: BlockClass, e: ExtraBlock) => {
    const range = `${bn(e.reg_no_start)}–${bn(e.reg_no_end)}`;
    useConfirmStore.getState().show({
      title: t.deleteExtraTitle,
      message: t.deleteExtraMessage(c.class_name_bn, range),
      confirmText: t.deleteAction,
      danger: true,
      onConfirm: async () => {
        try {
          const res = await api.delete(`/madrasa-classes/registration-blocks/extra/${e.id}`);
          useToastStore.getState().push("success", res.data?.message || getText(talimatSettingsText).extraDeleted);
          await load();
        } catch (err: any) {
          useToastStore.getState().push("error", err?.response?.data?.message || getText(talimatSettingsText).extraDeleteFailed);
        }
      },
    });
  };

  const cancelEdit = () => {
    setEditing(false);
    setDrafts({});
  };

  const setDraft = (classId: number, patch: Partial<BlockDraft>) =>
    setDrafts((prev) => {
      const c = flat.find((x) => x.class_id === classId);
      const base = prev[classId] ?? (c ? draftFromSource(c) : { start: "", size: "" });
      return { ...prev, [classId]: { ...base, ...patch } };
    });

  /** একসাথে সাইজ বসালে ব্লকগুলো ক্রম অনুযায়ী গায়ে গায়ে নতুন করে সাজে (প্রথমটি ১ থেকে):
   * যে শ্রেণি থেকে এখনো কোনো নম্বর দেওয়া হয়নি তার পুরোনো শুরু মুছে auto-start দেওয়া হয়,
   * নইলে পুরোনো বড় ব্লকের শুরু থেকে যেত আর মাঝে ফাঁকা নম্বর পড়ে থাকত।
   * নম্বর দেওয়া হয়ে গেছে এমন শ্রেণির শুরু যেমন আছে থাকে। */
  const withSize = (c: BlockClass | undefined, base: BlockDraft, size: number): BlockDraft => ({
    start: c && c.min_used_no == null ? "" : base.start,
    size: String(size),
  });

  const applySize = (classIds: number[], size: number) =>
    setDrafts((prev) => {
      const next = { ...prev };
      classIds.forEach((id) => {
        const c = flat.find((x) => x.class_id === id);
        const base = next[id] ?? (c ? draftFromSource(c) : { start: "", size: "" });
        next[id] = withSize(c, base, size);
      });
      return next;
    });

  const applyPlanSizes = () =>
    setDrafts((prev) => {
      const next = { ...prev };
      divisions.forEach((d) => {
        if (d.plan_block_size == null) return;
        d.classes.forEach((c) => {
          const base = next[c.class_id] ?? draftFromSource(c);
          next[c.class_id] = withSize(c, base, d.plan_block_size!);
        });
      });
      return next;
    });

  const saveAll = async () => {
    const blocks = changedBlocks(layout);
    if (blocks.length === 0 || issueCount > 0) return;
    setSaving(true);
    try {
      const res = await api.put("/madrasa-classes/registration-blocks", { blocks });
      useToastStore.getState().push("success", res.data?.message || getText(commonText).saved);
      await load();
      setEditing(false);
      setDrafts({});
    } catch (err: any) {
      useToastStore.getState().push("error", err?.response?.data?.message || getText(commonText).saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const issueText = (issue: RowIssue) =>
    issue.kind === "start"
      ? t.issueStart
      : issue.kind === "size"
        ? t.issueSize
        : issue.kind === "extra"
          ? t.issueExtra(rangeText(issue.start, issue.end))
          : t.issueUsed(bn(issue.min), bn(issue.max));

  const rangeText = (start: number | null, end: number | null) =>
    start != null && end != null ? `${bn(start)}–${bn(end)}` : "—";

  const allSizeNo = parsePositiveInt(allSize);
  const visibleDivisions = divisions.filter((d) => d.classes.length > 0);

  /** মূল + অতিরিক্ত মিলিয়ে ব্যবহৃত নম্বর। */
  const totalUsedOf = (c: BlockClass) => c.used_count + extrasOf(c).reduce((sum, e) => sum + e.used_count, 0);

  /** ভিউ মোডের "ব্যবহৃত · পরের নম্বর" লাইন। next_reg_no null মানে মূল ও
   * সব অতিরিক্ত ব্লক পূর্ণ; মূল পূর্ণ হলেও অতিরিক্তে জায়গা থাকলে পরের নম্বর দেখায়। */
  const statusLine = (c: BlockClass) => {
    const hasBlock = c.reg_no_start != null && c.reg_no_end != null;
    if (!hasBlock) return t.noBlock;
    if (c.next_reg_no == null)
      return <span className="font-semibold text-red-600 dark:text-red-400">{t.blockFull(bn(totalUsedOf(c)))}</span>;
    return (
      <>
        {t.usedNext(bn(totalUsedOf(c)))}
        <span className="font-semibold text-emerald-700 dark:text-emerald-400">{bn(c.next_reg_no)}</span>
      </>
    );
  };

  const renderUsage = (c: BlockClass, size: number | null, changed: boolean) => {
    if (size == null) return null;
    const origFull = c.reg_no_start != null && c.reg_no_end != null && c.next_reg_no == null;
    const extraRoom = extrasOf(c).some((e) => e.next_reg_no != null);
    const full = changed ? c.used_count >= size && !extraRoom : origFull;
    return (
      <UsageBar
        used={c.used_count}
        size={size}
        full={full}
        label={t.usageLabel(c.class_name_bn)}
        text={t.usageOf(bn(c.used_count), bn(size))}
      />
    );
  };

  /** অতিরিক্ত ব্লকের চিপ ("অতিরিক্ত: ৯০১–৯২০ · ৫/২০") + মোট ব্যবহারের লাইন।
   * readOnly (এডিট মোড) হলে মুছার বাটন থাকে না। */
  const renderExtras = (c: BlockClass, readOnly: boolean) => {
    const extras = extrasOf(c);
    if (extras.length === 0) return null;
    const mainSize = mainSizeOf(c) ?? 0;
    const totalSize = mainSize + extras.reduce((sum, e) => sum + (e.reg_no_end - e.reg_no_start + 1), 0);
    return (
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <ul aria-label={t.extraBlocksOf(c.class_name_bn)} className="flex flex-wrap items-center gap-1.5">
          {extras.map((e) => {
            const size = e.reg_no_end - e.reg_no_start + 1;
            const range = rangeText(e.reg_no_start, e.reg_no_end);
            const full = e.next_reg_no == null;
            const tone = full
              ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
              : "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900/60 dark:bg-violet-950/30 dark:text-violet-200";
            return (
              <li
                key={e.id}
                className={`inline-flex items-center gap-1 rounded-md border py-0.5 pl-2 text-xs tabular-nums ${tone} ${!readOnly && e.used_count === 0 ? "pr-0.5" : "pr-2"}`}
              >
                <span aria-label={t.extraChipLabel(range, bn(e.used_count), bn(size))}>
                  <span className="font-medium">{t.extraShort}:</span> {range} · {bn(e.used_count)}/{bn(size)}
                </span>
                {!readOnly && e.used_count === 0 && (
                  <button
                    type="button"
                    onClick={() => confirmDeleteExtra(c, e)}
                    aria-label={t.deleteExtraOf(c.class_name_bn, range)}
                    title={t.deleteExtraTitle}
                    className="touch-manipulation rounded p-1 opacity-70 hover:bg-red-100 hover:text-red-700 hover:opacity-100 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <span className="text-xs tabular-nums text-gray-500 dark:text-slate-400">
          {t.totalUsage(bn(totalUsedOf(c)), bn(totalSize))}
        </span>
      </div>
    );
  };

  /** "+ অতিরিক্ত ব্লক" বাটন - মূল ব্লক ৯০%+ বা পূর্ণ হলে হলুদ (চোখে পড়ার মতো)। */
  const renderAddButton = (c: BlockClass) => {
    const size = mainSizeOf(c);
    if (size == null || addFor === c.class_id) return null;
    const urgent = c.next_reg_no == null || c.used_count / size >= 0.9;
    const cls = urgent
      ? "border-amber-300 bg-amber-50 px-2.5 font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/40"
      : "border-transparent px-1.5 font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40";
    return (
      <button
        type="button"
        onClick={() => openAdd(c)}
        aria-label={t.addExtraOf(c.class_name_bn)}
        title={t.addExtraHint}
        className={`mt-2 inline-flex h-8 touch-manipulation items-center gap-1 rounded-lg border text-xs transition ${cls}`}
      >
        <Plus size={14} aria-hidden="true" />
        {t.addExtra}
      </button>
    );
  };

  /** সারির ভেতরের ছোট ফর্ম: সাইজ + ঐচ্ছিক শুরু; শুরু ফাঁকা = সাজেস্টেড জায়গায়। */
  const renderAddForm = (c: BlockClass) => {
    if (addFor !== c.class_id) return null;
    const size = parsePositiveInt(addSize);
    const start = parsePositiveInt(addStart);
    const autoStart = c.suggested_extra_start ?? null;
    const effStart = typeof start === "number" ? start : start == null ? autoStart : null;
    const end = typeof size === "number" && effStart != null ? effStart + size - 1 : null;
    const canSubmit = typeof size === "number" && start !== "invalid" && !adding;
    const hintId = `reg-extra-hint-${c.class_id}`;
    return (
      <form
        className="mt-3 rounded-lg border border-dashed border-amber-300 bg-amber-50/50 p-3 dark:border-amber-800/60 dark:bg-amber-950/20"
        aria-label={t.addExtraOf(c.class_name_bn)}
        onSubmit={(ev) => {
          ev.preventDefault();
          if (canSubmit) submitAdd(c);
        }}
        onKeyDown={(ev) => {
          if (ev.key === "Escape" && !adding) closeAdd();
        }}
      >
        <p id={hintId} className="mb-2 text-xs text-amber-900 dark:text-amber-200">{t.addExtraHint}</p>
        <div className="flex flex-wrap items-end gap-2 sm:gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-gray-500 dark:text-slate-400">{t.blockSize}</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              autoFocus
              value={addSize}
              disabled={adding}
              invalid={size === "invalid"}
              onChange={(ev) => setAddSize(ev.target.value)}
              placeholder={t.sizePlaceholder}
              aria-label={t.extraSizeOf(c.class_name_bn)}
              aria-describedby={hintId}
              className="h-9 w-24 min-w-0"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-gray-500 dark:text-slate-400">{t.extraStartOptional}</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={addStart}
              disabled={adding}
              invalid={start === "invalid"}
              onChange={(ev) => setAddStart(ev.target.value)}
              placeholder={autoStart != null ? bn(autoStart) : ""}
              title={autoStart != null ? t.autoStartHint(bn(autoStart)) : undefined}
              aria-label={t.extraStartOf(c.class_name_bn)}
              className="h-9 w-28 min-w-0"
            />
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-gray-500 dark:text-slate-400">{t.end}</span>
            <div
              aria-label={t.extraEndOf(c.class_name_bn)}
              className="flex h-9 min-w-[5rem] items-center rounded-xl border border-dashed border-gray-200 px-3 text-sm tabular-nums text-gray-900 dark:border-slate-700 dark:text-slate-100"
            >
              {end != null ? bn(end) : "—"}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="submit" disabled={!canSubmit} className={primaryBtn}>
              <Plus size={15} aria-hidden="true" />
              {adding ? t.addingAction : t.addAction}
            </button>
            <button type="button" onClick={closeAdd} disabled={adding} className={secondaryBtn}>
              {cm.cancel}
            </button>
          </div>
        </div>
      </form>
    );
  };

  /** পুরনো → নতুন রেঞ্জ, নিচে সরানোর নোট আর সমস্যার লাইন। */
  const renderChangeLines = (c: BlockClass, row: RowLayout) => {
    if (!row.changed && !row.moved && !row.issue) return null;
    const origHas = c.reg_no_start != null && c.reg_no_end != null;
    const issueId = `reg-issue-${c.class_id}`;
    return (
      <div className="mt-2 space-y-1 text-xs">
        {row.changed && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-gray-500 line-through decoration-gray-400 dark:text-slate-500">
              {origHas ? rangeText(c.reg_no_start, c.reg_no_end) : t.noBlockShort}
            </span>
            <ArrowRight size={12} className="text-gray-400" aria-hidden="true" />
            {row.start != null ? (
              <span className="rounded-md bg-blue-100 px-1.5 py-0.5 font-semibold tabular-nums text-blue-800 dark:bg-blue-900/50 dark:text-blue-200">
                {rangeText(row.start, row.end)}
              </span>
            ) : (
              <span className="font-semibold text-red-600 dark:text-red-400">{t.willClear}</span>
            )}
            <span className="sr-only">
              {t.oldRange}: {rangeText(c.reg_no_start, c.reg_no_end)}, {t.newRange}: {rangeText(row.start, row.end)}
            </span>
          </div>
        )}
        {row.moved && row.start != null && (
          <div className="text-amber-700 dark:text-amber-400">
            {row.movedPastExtra ? t.movedPastExtra(bn(row.start)) : t.movedTo(bn(row.start))}
          </div>
        )}
        {row.issue && (
          <div id={issueId} role="alert" className="flex items-start gap-1 font-medium text-red-600 dark:text-red-400">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            {issueText(row.issue)}
          </div>
        )}
      </div>
    );
  };

  /** ভিউ সারি। `row` দেওয়া থাকলে (একটি শ্রেণি এডিটের সময়) এই সারিতে
   * ক্যাসকেডের প্রভাব প্রিভিউ হিসেবে দেখায়। */
  const renderViewRow = (c: BlockClass, row?: RowLayout) => {
    const hasBlock = c.reg_no_start != null && c.reg_no_end != null;
    const size = hasBlock ? c.reg_no_end! - c.reg_no_start! + 1 : null;
    const tone = row?.issue
      ? "border-red-300 bg-red-50/60 dark:border-red-900/60 dark:bg-red-950/20"
      : row?.changed
        ? "border-blue-300 bg-blue-50/60 dark:border-blue-800/60 dark:bg-blue-950/25"
        : "border-gray-100 hover:border-gray-200 hover:bg-gray-50/60 dark:border-slate-800 dark:hover:border-slate-700 dark:hover:bg-slate-800/60";
    return (
      <div key={c.class_id} className={`group rounded-xl border px-4 py-3 transition ${tone}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <div className="break-words text-sm font-medium leading-snug text-gray-800 dark:text-slate-200">{c.class_name_bn}</div>
          <div className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">{statusLine(c)}</div>
          {renderUsage(c, size, false)}
          {renderExtras(c, false)}
          {renderAddButton(c)}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-900 dark:text-slate-100">
          <span aria-label={t.startNoOf(c.class_name_bn)}>
            <span className="mr-1 text-xs text-gray-500 dark:text-slate-400">{t.start}</span>
            {c.reg_no_start != null ? bn(c.reg_no_start) : "—"}
          </span>
          <span aria-label={t.endNoOf(c.class_name_bn)}>
            <span className="mr-1 text-xs text-gray-500 dark:text-slate-400">{t.end}</span>
            {c.reg_no_end != null ? bn(c.reg_no_end) : "—"}
          </span>
          <span aria-label={t.blockSizeOf(c.class_name_bn)}>
            <span className="mr-1 text-xs text-gray-500 dark:text-slate-400">{t.blockSize}</span>
            {size != null ? bn(size) : "—"}
          </span>
        </div>
      </div>
      {renderAddForm(c)}
      {row && renderChangeLines(c, row)}
      </div>
    );
  };

  const renderEditRow = (c: BlockClass, row: RowLayout) => {
    const draft = drafts[c.class_id] ?? draftFromSource(c);
    const sizeEmpty = draft.size.trim() === "";
    const tone = row.issue
      ? "border-red-300 bg-red-50/60 dark:border-red-900/60 dark:bg-red-950/20"
      : row.changed
        ? "border-blue-300 bg-blue-50/60 dark:border-blue-800/60 dark:bg-blue-950/25"
        : "border-gray-100 dark:border-slate-800";
    const startInvalid = row.issue?.kind === "start";
    const sizeInvalid = row.issue?.kind === "size";
    const usedInvalid = row.issue?.kind === "used";
    const issueId = `reg-issue-${c.class_id}`;

    return (
      <div key={c.class_id} className={`rounded-xl border px-4 py-3 transition ${tone}`}>
        <div className="flex flex-col gap-3 md:flex-row md:items-start">
          <div className="min-w-0 flex-1">
            <div className="break-words text-sm font-medium leading-snug text-gray-800 dark:text-slate-200">{c.class_name_bn}</div>
            <div className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">{statusLine(c)}</div>
            {renderUsage(c, row.size, row.changed)}
            {renderExtras(c, true)}
          </div>

          <div className="flex flex-wrap items-end gap-2 sm:gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-gray-500 dark:text-slate-400">{t.start}</span>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={draft.start}
                disabled={saving || sizeEmpty}
                invalid={startInvalid || usedInvalid}
                onChange={(e) => setDraft(c.class_id, { start: e.target.value })}
                placeholder={bn(row.autoStart)}
                title={t.autoStartHint(bn(row.autoStart))}
                aria-label={t.startNoOf(c.class_name_bn)}
                aria-describedby={row.issue ? issueId : undefined}
                className="h-9 min-w-0"
                style={{ width: "5rem" }}
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-gray-500 dark:text-slate-400">{t.end}</span>
              <div
                aria-label={t.endNoOf(c.class_name_bn)}
                className="flex h-9 w-20 items-center justify-center rounded-xl border border-dashed border-gray-200 px-2 text-sm tabular-nums text-gray-900 dark:border-slate-700 dark:text-slate-100"
              >
                {row.end != null ? bn(row.end) : "—"}
              </div>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-gray-500 dark:text-slate-400">{t.blockSize}</span>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={draft.size}
                disabled={saving}
                invalid={sizeInvalid || usedInvalid}
                onChange={(e) => setDraft(c.class_id, { size: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && changedCount > 0 && issueCount === 0 && !saving) saveAll();
                }}
                placeholder={t.sizePlaceholder}
                aria-label={t.blockSizeOf(c.class_name_bn)}
                aria-describedby={row.issue ? issueId : undefined}
                className="h-9 min-w-0"
                style={{ width: "5rem" }}
              />
            </label>
            <button
              type="button"
              onClick={() => setDraft(c.class_id, { size: "" })}
              disabled={saving || sizeEmpty}
              aria-label={`${c.class_name_bn} — ${t.clearBlock}`}
              title={t.clearBlock}
              className="mb-0.5 shrink-0 touch-manipulation rounded-md p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-500 dark:hover:bg-red-950/40 dark:hover:text-red-400"
            >
              <Eraser size={15} />
            </button>
          </div>
        </div>

        {renderChangeLines(c, row)}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.regTitle}
        subtitle={t.regSubtitle}
        actions={
          !loading && flat.length > 0 && !editing ? (
            <button type="button" onClick={() => startEdit()} className={primaryBtn}>
              <Pencil size={15} />
              {t.editAll}
            </button>
          ) : undefined
        }
      />

      {loading && (
        <div role="status" aria-label={t.loadingList} className="space-y-5">
          {[0, 1].map((section) => (
            <div key={section} aria-hidden="true" className="rounded-xl border border-gray-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
              <div className="mb-4 flex items-center gap-3">
                <Skeleton className="h-5 w-36" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <div className="space-y-2">
                {[0, 1, 2].map((row) => (
                  <div key={row} className="flex flex-col gap-3 rounded-xl border border-gray-100 px-4 py-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-2">
                      <Skeleton className="h-4 w-28" />
                      <Skeleton className="h-3 w-48" />
                    </div>
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-4 w-16" />
                      <Skeleton className="h-4 w-16" />
                      <Skeleton className="h-4 w-16" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && visibleDivisions.length === 0 && <EmptyState title={t.noClasses} />}

      {!loading && editing && visibleDivisions.length > 0 && (
        <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/90 to-white p-4 shadow-sm dark:border-blue-900/50 dark:from-blue-950/35 dark:to-slate-900 sm:p-5">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-blue-950 dark:text-blue-100">{t.sameSizeAll}</h2>
              <button
                type="button"
                onClick={applyPlanSizes}
                disabled={saving || !hasPlanSizes}
                title={hasPlanSizes ? t.planSizesHint : t.noPlanSizes}
                className={`${secondaryBtn} h-8 shrink-0 rounded-lg px-2.5 text-xs`}
              >
                <Layers size={13} />
                {t.planSizes}
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] sm:items-center">
              <p className="text-sm leading-6 text-blue-950/80 dark:text-blue-100/80">{t.editAllHint}</p>
              <form
                className="flex min-w-0 flex-nowrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (typeof allSizeNo === "number") applySize(flat.map((c) => c.class_id), allSizeNo);
                }}
              >
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  value={allSize}
                  disabled={saving}
                  invalid={allSizeNo === "invalid"}
                  onChange={(e) => setAllSize(e.target.value)}
                  placeholder={t.sizePlaceholder}
                  aria-label={t.sameSizeAllLabel}
                  className="h-10 min-w-0 flex-1 rounded-xl"
                />
                <button
                  type="submit"
                  disabled={saving || typeof allSizeNo !== "number"}
                  className={`${saving || typeof allSizeNo !== "number" ? secondaryBtn : primaryBtn} h-10 shrink-0 rounded-xl px-4`}
                >
                  {t.apply}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {!loading &&
        visibleDivisions.map((division) => {
          const raw = divSize[division.division_id] ?? "";
          const n = parsePositiveInt(raw);
          return (
            <SectionCard
              key={division.division_id}
              title={division.division_name_bn}
              hint={division.plan_block_size != null ? t.planSizeN(bn(division.plan_block_size)) : undefined}
              badge={editing ? undefined : t.classCount(bn(division.classes.length))}
              actions={
                editing ? (
                  <form
                    className="flex flex-nowrap items-center justify-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (typeof n === "number") applySize(division.classes.map((c) => c.class_id), n);
                    }}
                  >
                    <span className="hidden text-xs text-gray-500 dark:text-slate-400 sm:inline">{t.applyToDivision}</span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      value={raw}
                      disabled={saving}
                      invalid={n === "invalid"}
                      onChange={(e) => setDivSize((prev) => ({ ...prev, [division.division_id]: e.target.value }))}
                      placeholder={division.plan_block_size != null ? bn(division.plan_block_size) : t.sizePlaceholder}
                      aria-label={t.divisionSizeLabel(division.division_name_bn)}
                      className="h-9 min-w-0"
                      style={{ width: "5rem" }}
                    />
                    <button
                      type="submit"
                      disabled={saving || typeof n !== "number"}
                      className={`${saving || typeof n !== "number" ? secondaryBtn : primaryBtn} shrink-0 whitespace-nowrap`}
                    >
                      {t.apply}
                    </button>
                  </form>
                ) : undefined
              }
            >
              <div className="flex flex-col gap-2">
                {division.classes.map((c) => {
                  const row = editing ? layoutById.get(c.class_id) : undefined;
                  return row ? renderEditRow(c, row) : renderViewRow(c);
                })}
              </div>
            </SectionCard>
          );
        })}

      {!loading && editing && (
        <div className="sticky bottom-0 z-20 flex flex-col gap-3 rounded-xl border border-gray-200 bg-white/95 p-3 shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-sm" aria-live="polite">
            <div className={changedCount > 0 ? "font-semibold text-blue-700 dark:text-blue-300" : "text-gray-500 dark:text-slate-400"}>
              {changedCount > 0 ? t.changesCount(bn(changedCount)) : t.noChanges}
            </div>
            {issueCount > 0 && (
              <div className="mt-0.5 flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400">
                <AlertTriangle size={13} aria-hidden="true" />
                {t.issuesCount(bn(issueCount))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 sm:shrink-0">
            <button type="button" onClick={cancelEdit} disabled={saving} className={`${secondaryBtn} flex-1 justify-center sm:flex-none`}>
              <X size={15} />
              {cm.cancel}
            </button>
            <button
              type="button"
              onClick={saveAll}
              disabled={saving || changedCount === 0 || issueCount > 0}
              className={`${primaryBtn} flex-1 justify-center sm:flex-none`}
            >
              <Save size={15} />
              {saving ? t.savingAll : t.saveAll}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
