import { useState } from "react";
import { ArrowDown, ArrowUp, Monitor, PanelLeft, PanelRight, RotateCcw, Smartphone } from "lucide-react";
import SectionCard from "../../../components/settings/SectionCard";
import {
  canPlaceSection,
  isDefaultSectionLayout,
  mobileSectionOrder,
  resolveSectionLayout,
  SECTION_AREA_KEYS,
  type SectionArea,
  type SectionLayout,
} from "@madrasha/shared-ui/src/website/sectionLayout";

/**
 * হোমপেজ সেকশনের বিন্যাস: প্রতিটি অংশের ভেতরে ↑ ↓ দিয়ে ক্রম, আর যেসব সেকশন
 * দুই জায়গায় মানায় সেগুলো মূল অংশ ↔ সাইডবারে নেওয়ার বাটন। প্রতিটি ক্লিকেই
 * সংরক্ষণ হয়; ডিফল্ট বিন্যাস null হিসেবে রাখা হয়। "মোবাইল" ট্যাবে ফোন/ট্যাবলেটের
 * জন্য আলাদা এক-কলামের ক্রম (না থাকলে PC-র ক্রমই মোবাইলে চলে)।
 */
export type SectionOrderItem = {
  key: string;
  label: string;
  /** সেকশনটি বন্ধ আছে (দৃশ্যমানতা সুইচ) - বিন্যাসে থাকে, শুধু চিহ্ন দেখায়। */
  hidden?: boolean;
};

export default function SectionOrderCard({
  order,
  items,
  text,
  onSave,
}: {
  order: unknown;
  /** Sections this institution can use (unavailable ones are left out). */
  items: Record<string, SectionOrderItem>;
  text: {
    title: string;
    hint: string;
    areas: Record<SectionArea, [string, string]>;
    moveUp: string;
    moveDown: string;
    toSidebar: string;
    toMain: string;
    empty: string;
    pc: string;
    mobile: string;
    mobileHint: string;
    mobileFollowsPc: string;
    mobileCustom: string;
    sameAsPc: string;
    bottomSame: string;
    reset: string;
    hidden: string;
    saving: string;
  };
  onSave: (next: SectionLayout | null) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"pc" | "mobile">("pc");
  const layout = resolveSectionLayout(order);
  const isCustom = !isDefaultSectionLayout(layout);

  const save = async (next: SectionLayout) => {
    if (busy) return;
    setBusy(true);
    try {
      await onSave(isDefaultSectionLayout(next) ? null : next);
    } catch {
      // Parent shows the error toast and keeps the previous layout.
    } finally {
      setBusy(false);
    }
  };

  // Swaps with the neighbouring *available* section; unavailable keys keep
  // their stored slot so turning a feature back on restores its old place.
  const move = (area: SectionArea, key: string, dir: -1 | 1) => {
    const list = [...layout[area]];
    const visible = list.filter((k) => items[k]);
    const target = visible[visible.indexOf(key) + dir];
    if (!target) return;
    const a = list.indexOf(key);
    const b = list.indexOf(target);
    [list[a], list[b]] = [list[b], list[a]];
    save({ ...layout, [area]: list });
  };

  // Main ↔ sidebar: the section lands at the end of the other area.
  const switchArea = (from: SectionArea, key: string) => {
    const to: SectionArea = from === "main" ? "sidebar" : "main";
    if (!canPlaceSection(key, to)) return;
    save({ ...layout, [from]: layout[from].filter((k) => k !== key), [to]: [...layout[to], key] });
  };

  // Phone order: one list of main + sidebar sections.
  const mobileList = mobileSectionOrder(layout);
  const moveMobile = (key: string, dir: -1 | 1) => {
    const list = [...mobileList];
    const visible = list.filter((k) => items[k]);
    const target = visible[visible.indexOf(key) + dir];
    if (!target) return;
    const a = list.indexOf(key);
    const b = list.indexOf(target);
    [list[a], list[b]] = [list[b], list[a]];
    save({ ...layout, mobile: list });
  };
  const followPc = () => {
    const { mobile: _mobile, ...rest } = layout;
    save(rest);
  };

  const iconButton =
    "flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800";

  return (
    <SectionCard
      title={text.title}
      hint={text.hint}
      actions={
        isCustom ? (
          <button
            type="button"
            onClick={() => save(resolveSectionLayout(null))}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw size={14} />
            {text.reset}
          </button>
        ) : undefined
      }
    >
      <div className="mb-4 inline-flex rounded-xl border border-gray-200 bg-gray-50 p-1 dark:border-slate-700 dark:bg-slate-800/60" role="tablist">
        {([
          ["pc", text.pc, Monitor],
          ["mobile", text.mobile, Smartphone],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={view === key}
            onClick={() => setView(key)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
              view === key
                ? "bg-white text-gray-900 shadow-sm dark:bg-slate-900 dark:text-slate-100"
                : "text-gray-500 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>

      {view === "mobile" ? (
        <div className="max-w-xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-gray-500 dark:text-slate-400">
              {text.mobileHint}{" "}
              <span className="font-semibold text-gray-700 dark:text-slate-200">
                {layout.mobile ? text.mobileCustom : text.mobileFollowsPc}
              </span>
            </p>
            {layout.mobile && (
              <button
                type="button"
                onClick={followPc}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Monitor size={14} />
                {text.sameAsPc}
              </button>
            )}
          </div>
          <ol className="space-y-2">
            {mobileList.filter((key) => items[key]).map((key, index, visible) => {
              const item = items[key];
              return (
                <li key={key} className="flex items-center gap-2 rounded-lg bg-gray-50 px-2.5 py-2 dark:bg-slate-800/60">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-gray-600 shadow-sm dark:bg-slate-900 dark:text-slate-300">
                    {index + 1}
                  </span>
                  <span
                    className={`min-w-0 flex-1 truncate text-sm font-medium ${item.hidden ? "text-gray-400 dark:text-slate-500" : "text-gray-800 dark:text-slate-100"}`}
                    title={item.label}
                  >
                    {item.label}
                  </span>
                  {item.hidden && (
                    <span className="shrink-0 rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-bold text-gray-600 dark:bg-slate-700 dark:text-slate-300">
                      {text.hidden}
                    </span>
                  )}
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      className={iconButton}
                      disabled={busy || index === 0}
                      onClick={() => moveMobile(key, -1)}
                      aria-label={`${item.label} - ${text.moveUp}`}
                      title={text.moveUp}
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      disabled={busy || index === visible.length - 1}
                      onClick={() => moveMobile(key, 1)}
                      aria-label={`${item.label} - ${text.moveDown}`}
                      title={text.moveDown}
                    >
                      <ArrowDown size={15} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-xs text-gray-400 dark:text-slate-500">{text.bottomSame}</p>
        </div>
      ) : (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {SECTION_AREA_KEYS.map((area) => {
          const visible = layout[area].filter((key) => items[key]);
          if (area === "bottom" && !visible.length) return null;
          const [areaTitle, areaHint] = text.areas[area];
          return (
            <div key={area} className={`min-w-0 rounded-xl border border-gray-200 p-3 dark:border-slate-700 ${area === "bottom" ? "md:col-span-2" : ""}`}>
              <p className="text-sm font-semibold text-gray-900 dark:text-slate-100">{areaTitle}</p>
              <p className="mb-3 text-xs text-gray-500 dark:text-slate-400">{areaHint}</p>
              {visible.length === 0 ? (
                <p className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-xs text-gray-400 dark:border-slate-700 dark:text-slate-500">
                  {text.empty}
                </p>
              ) : (
                <ol className="space-y-2">
                  {visible.map((key, index) => {
                    const item = items[key];
                    const other: SectionArea | null =
                      area === "main" ? "sidebar" : area === "sidebar" ? "main" : null;
                    const canSwitch = other !== null && canPlaceSection(key, other);
                    const switchLabel = area === "main" ? text.toSidebar : text.toMain;
                    return (
                      <li
                        key={key}
                        className="flex items-center gap-2 rounded-lg bg-gray-50 px-2.5 py-2 dark:bg-slate-800/60"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-gray-600 shadow-sm dark:bg-slate-900 dark:text-slate-300">
                          {index + 1}
                        </span>
                        <span
                          className={`min-w-0 flex-1 truncate text-sm font-medium ${item.hidden ? "text-gray-400 dark:text-slate-500" : "text-gray-800 dark:text-slate-100"}`}
                          title={item.label}
                        >
                          {item.label}
                        </span>
                        {item.hidden && (
                          <span className="shrink-0 rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-bold text-gray-600 dark:bg-slate-700 dark:text-slate-300">
                            {text.hidden}
                          </span>
                        )}
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            className={iconButton}
                            disabled={busy || index === 0}
                            onClick={() => move(area, key, -1)}
                            aria-label={`${item.label} - ${text.moveUp}`}
                            title={text.moveUp}
                          >
                            <ArrowUp size={15} />
                          </button>
                          <button
                            type="button"
                            className={iconButton}
                            disabled={busy || index === visible.length - 1}
                            onClick={() => move(area, key, 1)}
                            aria-label={`${item.label} - ${text.moveDown}`}
                            title={text.moveDown}
                          >
                            <ArrowDown size={15} />
                          </button>
                          {canSwitch && (
                            <button
                              type="button"
                              className={iconButton}
                              disabled={busy}
                              onClick={() => switchArea(area, key)}
                              aria-label={`${item.label} - ${switchLabel}`}
                              title={switchLabel}
                            >
                              {area === "main" ? <PanelRight size={15} /> : <PanelLeft size={15} />}
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          );
        })}
      </div>
      )}
      {busy && <p className="mt-3 text-xs text-gray-400 dark:text-slate-500">{text.saving}</p>}
    </SectionCard>
  );
}
