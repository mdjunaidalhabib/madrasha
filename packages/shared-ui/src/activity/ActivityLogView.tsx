import { useEffect, useRef, useState, type ReactNode } from "react";
import { Cpu, Headset, RefreshCw, RotateCcw, UserRound, Users } from "lucide-react";
import TableSkeleton from "../components/ui/TableSkeleton";
import EmptyState from "../components/ui/EmptyState";
import Button from "../components/ui/Button";
import DateRangePicker from "./DateRangePicker";
import { formatDateTime, formatNumber, resolveText, useInstitutionType, useLang, type InstitutionType } from "../i18n";
import {
  type ActivityKind,
  type ActivityLogText,
  activityKind,
  activityText,
  activityDetailLines,
  QUICK_DAY_OPTIONS,
  resolveActivityAction,
  translateActivityAction,
  translateEntityName,
} from "./activity.text";
import SearchInput from "../components/ui/SearchInput";

const RETENTION_DAYS = 90;
const DEFAULT_DAYS = 3;
const SEARCH_DEBOUNCE_MS = 400;
const MODULES = [
  "students",
  "teachers",
  "staff",
  "users",
  "accounts",
  "exams",
  "results",
  "madrasa-divisions",
  "madrasa-classes",
  "madrasa-books",
  "grades",
  "sessions",
  "attendance",
  "attendance-sessions",
  "attendance-devices",
  "attendance-leaves",
  "class-routine",
  "exam-routine",
  "exam-rooms",
  "exam-invigilators",
  "exam-seats",
  "exam-attendance",
  "fee-structures",
  "fee-categories",
  "invoices",
  "payment-methods",
  "payroll",
  "promotion",
  "library",
  "online-classes",
  "donor-members",
  "donor-portal",
  "roles",
  "teacher-assignments",
  "talimat",
  "notifications",
  "teacher-portal",
  "teacher-messages",
  "teacher-portal-settings",
  "billing",
  "notices",
  "document-templates",
  "question-papers",
  "question-paper-submissions",
  "reports",
  "settings",
  "uploads",
  "trash",
  "auth",
  "guardian",
  "subscriptions",
  "madrasa",
];

// Dot + text colour per kind of change, so a page of logs scans at a glance.
export const KIND_STYLE: Record<ActivityKind, { dot: string; text: string }> = {
  create: { dot: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-400" },
  update: { dot: "bg-sky-500", text: "text-slate-800 dark:text-slate-100" },
  delete: { dot: "bg-rose-500", text: "text-rose-700 dark:text-rose-400" },
  security: { dot: "bg-amber-500", text: "text-amber-800 dark:text-amber-300" },
  danger: { dot: "bg-rose-600 ring-2 ring-rose-200 dark:ring-rose-900", text: "text-rose-700 dark:text-rose-400" },
};

const CONTROL =
  "h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200";

export type ActivityRow = {
  id: number;
  user_id: number | null;
  action: string;
  entity: string;
  entity_id: number | null;
  details: string | null;
  created_at: string;
  name: string | null;
  role_name: string | null;
  photo_url?: string | null;
};

type FilterMode = "days" | "custom";

const COLLAPSED_LINES = 4;

// Super-admin rows carry no acting tenant user (user_id is null) - name the
// actor instead of showing the generic "System".
const isSuperAdminAction = (action: string) =>
  action.startsWith("SUPER_ADMIN_") || action === "MADRASA_CREATED";

// Teacher-portal rows carry no tenant user either (user_id null); the backend
// puts the teacher's id + name in JSON details. Returns that name ("" when
// it's missing), or null when the row isn't a teacher-portal action.
function teacherActorName(row: { user_id: number | null; entity: string; details: string | null }): string | null {
  if (row.user_id) return null;
  let name = "";
  const raw = row.details?.trim();
  if (raw?.startsWith("{")) {
    try {
      const data = JSON.parse(raw) as Record<string, unknown>;
      const value = data.teacherName ?? data.teacher_name;
      if (typeof value === "string") name = value.trim();
    } catch {
      /* plain-text details */
    }
  }
  return name || row.entity.startsWith("teacher-portal/") ? name : null;
}

/**
 * Backend details are multi-line: a headline (whose record it was), then one
 * line per change ("field: old → new") or bulk-update student. Long ones
 * collapse behind a "show more" toggle so one bulk import can't flood the table.
 */
export function ActivityDetails({ text, t }: { text: string; t: ActivityLogText }) {
  const lang = useLang();
  const [expanded, setExpanded] = useState(false);
  // JSON details (super-admin / result workflow) have no headline - just
  // translated "label: value" lines.
  const details = activityDetailLines(text, lang, t);
  const [headline, ...lines] = details.json ? ["", ...details.lines] : details.lines;
  const hidden = lines.length - COLLAPSED_LINES;
  const visible = expanded || hidden <= 0 ? lines : lines.slice(0, COLLAPSED_LINES);

  return (
    <div className="min-w-[260px] max-w-[640px]">
      {headline && <div className="font-medium text-slate-800 dark:text-slate-100">{headline}</div>}
      {visible.length > 0 && (
        <ul className="mt-1 space-y-0.5 first:mt-0 text-[13px] text-slate-600 dark:text-slate-400">
          {visible.map((raw, i) => {
            // Every 4 leading spaces = one nesting level under the line above
            // (bulk logs: class → student → that student's changes).
            const depth = Math.min(2, Math.floor((raw.length - raw.trimStart().length) / 4));
            const line = raw.trim();
            const itemClass = depth === 2 ? "ps-8" : depth === 1 ? "ps-4" : undefined;
            if (line.startsWith("সতর্কতা:")) {
              return (
                <li
                  key={i}
                  className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
                >
                  {line}
                </li>
              );
            }
            const arrow = line.indexOf(" → ");
            if (arrow === -1 || line.indexOf(" → ", arrow + 1) !== -1) {
              return (
                <li key={i} className={itemClass}>
                  {line}
                </li>
              );
            }
            const colon = line.lastIndexOf(": ", arrow);
            return (
              <li key={i} className={itemClass}>
                {colon > -1 && (
                  <span className="text-slate-500 dark:text-slate-400">
                    {line.slice(0, colon + 1)}{" "}
                  </span>
                )}
                <span className="text-rose-600 line-through decoration-rose-300 dark:text-rose-400">
                  {line.slice(colon > -1 ? colon + 2 : 0, arrow)}
                </span>
                <span className="mx-1 text-slate-400">→</span>
                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                  {line.slice(arrow + 3)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
        >
          {expanded ? t.showLess : t.showMore(formatNumber(hidden, lang))}
        </button>
      )}
    </div>
  );
}

type ActorKind = "user" | "support" | "guardian" | "donor" | "teacher" | "system";

const ACTOR_ICON: Record<ActorKind, typeof UserRound> = {
  user: UserRound,
  support: Headset,
  guardian: Users,
  donor: Users,
  teacher: UserRound,
  system: Cpu,
};

/** The user's photo, or - when there is none or it fails to load - an icon
 * for who acted (staff user, support team, guardian, system). */
function ActorAvatar({ photoUrl, kind }: { photoUrl?: string | null; kind: ActorKind }) {
  const [failed, setFailed] = useState(false);
  if (photoUrl && !failed) {
    return (
      <img
        src={photoUrl}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="mt-0.5 h-8 w-8 shrink-0 rounded-full border border-slate-200 object-cover dark:border-slate-700"
      />
    );
  }
  const Icon = ACTOR_ICON[kind];
  return (
    <span
      className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300"
      aria-hidden
    >
      <Icon size={16} />
    </span>
  );
}

export type ActivityLogParams = {
  page: number;
  limit: number;
  entity?: string;
  action?: string;
  search?: string;
  days?: number;
  from?: string;
  to?: string;
};

type Props = {
  /** Fetches one page of logs. Keep it stable (module-level / useCallback) -
   * a new function reloads the list. */
  load: (params: ActivityLogParams, signal: AbortSignal) => Promise<{ rows?: ActivityRow[]; total?: number }>;
  /** Title row; receives the refresh button. */
  header: (refreshButton: ReactNode) => ReactNode;
  /** The endpoint already fixes the module - no module picker. */
  hideModules?: boolean;
  /** Whose vocabulary to use when the viewer isn't that institution (super admin). */
  institutionType?: InstitutionType;
};

/**
 * One institution's activity log: filters, table, paging. The admin panel's
 * log pages and the super-admin institution profile both render this, so the
 * two always read the same.
 */
export default function ActivityLogView({ load, header, hideModules = false, institutionType }: Props) {
  const lang = useLang();
  const ownType = useInstitutionType();
  const t = resolveText(activityText, lang, institutionType ?? ownType);

  const [rows, setRows] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 50;

  const [mode, setMode] = useState<FilterMode>("days");
  const [days, setDays] = useState<number>(DEFAULT_DAYS);
  const [appliedFrom, setAppliedFrom] = useState("");
  const [appliedTo, setAppliedTo] = useState("");
  // A module key, or a cross-module list ("security" = login/logout rows).
  const [module, setModule] = useState("");
  const [action, setAction] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const skipDebounce = useRef(false);
  const searchRef = useRef(search);
  searchRef.current = search;

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const filtered =
    !!module || !!action || !!search || mode === "custom" || days !== DEFAULT_DAYS;

  // Search as you type (debounced); Enter applies at once.
  useEffect(() => {
    if (skipDebounce.current) {
      skipDebounce.current = false;
      return;
    }
    const timer = setTimeout(() => {
      const next = searchInput.trim();
      if (next === searchRef.current) return;
      setSearch(next);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    const run = async () => {
      setLoading(true);
      setError(false);
      try {
        const common = {
          page,
          limit,
          entity: hideModules ? undefined : module || undefined,
          action: action || undefined,
          search: search || undefined,
        };
        const params =
          mode === "custom"
            ? { ...common, from: appliedFrom || undefined, to: appliedTo || undefined }
            : { ...common, days };
        const res = await load(params, controller.signal);
        if (controller.signal.aborted) return;
        setRows(res.rows ?? []);
        setTotal(res.total ?? 0);
      } catch {
        if (!controller.signal.aborted) {
          setError(true);
          setRows([]);
          setTotal(0);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    run();
    return () => controller.abort();
  }, [load, hideModules, mode, days, appliedFrom, appliedTo, page, module, action, search, refreshKey]);

  const applyCustomRange = (from: string, to: string) => {
    setMode("custom");
    setAppliedFrom(from);
    setAppliedTo(to);
    setPage(1);
  };

  const resetFilters = () => {
    skipDebounce.current = true;
    setModule("");
    setAction("");
    setSearch("");
    setSearchInput("");
    setMode("days");
    setDays(DEFAULT_DAYS);
    setAppliedFrom("");
    setAppliedTo("");
    setPage(1);
  };

  const refresh = () => setRefreshKey((value) => value + 1);

  return (
    <div>
      {header(
        <Button
          type="button"
          variant="secondary"
          disabled={loading}
          onClick={refresh}
          className="!px-3 !py-2"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : undefined} />
          {t.refresh}
        </Button>,
      )}

      {/* One compact toolbar: search · module · action · period · dates · reset */}
      <form
        className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm dark:border-slate-700 dark:bg-slate-900"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(searchInput.trim());
          setPage(1);
        }}
      >
        <SearchInput
          aria-label={t.searchLabel}
          maxLength={200}
          value={searchInput}
          onChange={setSearchInput}
          placeholder={t.searchPlaceholder}
          className="min-w-[220px] flex-[1_1_260px]"
        />

        {!hideModules && (
        <select
          aria-label={t.moduleLabel}
          value={module}
          onChange={(event) => {
            setModule(event.target.value);
            setPage(1);
          }}
          className={`${CONTROL} max-w-[200px] ${module ? "border-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/40" : ""}`}
        >
          <option value="">{t.allModules}</option>
          <optgroup label={t.groupSpecial}>
            <option value="security">{t.categorySecurity}</option>
            <option value="website">{t.categoryWebsite}</option>
          </optgroup>
          <optgroup label={t.groupModules}>
            {MODULES.map((value) => (
              <option key={value} value={value}>
                {translateEntityName(value, t)}
              </option>
            ))}
          </optgroup>
        </select>
        )}

        <select
          aria-label={t.actionLabel}
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setPage(1);
          }}
          className={`${CONTROL} max-w-[180px] ${action ? "border-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/40" : ""}`}
        >
          <option value="">{t.allActions}</option>
          <option value="CREATE">{t.actionCreate}</option>
          <option value="UPDATE">{t.actionUpdate}</option>
          <option value="DELETE">{t.actionDelete}</option>
          <option value="LOGIN">{t.special["security|LOGIN"]}</option>
          <option value="LOGIN_FAILED">{t.special["security|LOGIN_FAILED"]}</option>
          <option value="LOGOUT">{t.special["security|LOGOUT"]}</option>
        </select>

        <select
          aria-label={t.quickRangeLabel}
          title={t.retentionNote(formatNumber(RETENTION_DAYS, lang))}
          value={mode === "custom" ? "custom" : String(days)}
          onChange={(event) => {
            if (event.target.value === "custom") return;
            setMode("days");
            setDays(Number(event.target.value));
            setAppliedFrom("");
            setAppliedTo("");
            setPage(1);
          }}
          className={CONTROL}
        >
          {QUICK_DAY_OPTIONS.map((n) => (
            <option key={n} value={n}>
              {t.dayOption(formatNumber(n, lang))}
            </option>
          ))}
          {mode === "custom" && (
            <option value="custom" disabled>
              {t.customRangeOption}
            </option>
          )}
        </select>

        <DateRangePicker
          from={appliedFrom}
          to={appliedTo}
          active={mode === "custom"}
          retentionDays={RETENTION_DAYS}
          onApply={applyCustomRange}
          onClear={resetFilters}
        />

        {filtered && (
          <button
            type="button"
            onClick={resetFilters}
            title={t.resetTitle}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <RotateCcw size={15} />
            {t.clearLabel}
          </button>
        )}
      </form>

      {loading ? (
        <TableSkeleton rows={10} />
      ) : error ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 p-6 text-center text-rose-700 dark:border-rose-900 dark:text-rose-300"
        >
          <p className="mb-3">{t.loadError}</p>
          <Button variant="secondary" onClick={refresh}>
            {t.retry}
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState title={t.empty} />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 text-start">{t.colUser}</th>
                  <th className="px-4 py-2.5 text-start">{t.colAction}</th>
                  <th className="px-4 py-2.5 text-start">{t.colDetails}</th>
                  <th className="px-4 py-2.5 text-end">{t.colTime}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700 dark:divide-slate-800 dark:text-slate-300">
                {rows.map((r) => {
                  const teacherName = r.name ? null : teacherActorName(r);
                  const actorKind: ActorKind = r.name
                    ? "user"
                    : teacherName !== null
                      ? "teacher"
                      : isSuperAdminAction(r.action)
                      ? "support"
                      : r.entity.startsWith("guardian/")
                        ? "guardian"
                        : r.entity.startsWith("donor-portal/")
                          ? "donor"
                          : r.user_id
                          ? "user"
                          : "system";
                  const actor =
                    r.name ||
                    (actorKind === "support"
                      ? t.superAdminUser
                      : actorKind === "guardian"
                        ? t.guardianUser
                        : actorKind === "donor"
                          ? t.donorUser
                          : actorKind === "teacher"
                            ? t.teacherUser(teacherName ?? "")
                          : r.user_id
                        ? `${t.formerUser} #${r.user_id}`
                        : t.systemUser);
                  const action = resolveActivityAction(r.entity, r.action, r.details);
                  const kind = KIND_STYLE[activityKind(r.entity, action)];
                  return (
                    <tr key={r.id} className="align-top transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="flex items-start gap-2.5">
                          <ActorAvatar photoUrl={r.photo_url} kind={actorKind} />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{actor}</div>
                            {r.role_name && (
                              <div className="text-xs text-slate-500 dark:text-slate-400">{r.role_name}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="min-w-[200px] max-w-[280px] px-4 py-3">
                        <div className="flex items-start gap-2">
                          <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${kind.dot}`} aria-hidden />
                          <div className="min-w-0">
                            <div className={`font-medium leading-snug ${kind.text}`}>
                              {translateActivityAction(r.entity, action, t)}
                            </div>
                            <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              {translateEntityName(r.entity, t)}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {r.details ? <ActivityDetails text={r.details} t={t} /> : t.noDetails}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-end text-xs text-slate-500 dark:text-slate-400">
                        {formatDateTime(r.created_at, lang)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-2.5 text-sm dark:border-slate-700">
            <span className="text-slate-500 dark:text-slate-400">
              {t.totalLabel(formatNumber(total, lang))}
              <span className="mx-2 text-slate-300 dark:text-slate-600">·</span>
              <span className="text-xs">{t.retentionNote(formatNumber(RETENTION_DAYS, lang))}</span>
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                className="!px-3 !py-1.5"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t.prevPage}
              </Button>
              <span className="text-slate-500 dark:text-slate-400">
                {t.pageLabel(formatNumber(page, lang), formatNumber(totalPages, lang))}
              </span>
              <Button
                variant="secondary"
                className="!px-3 !py-1.5"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                {t.nextPage}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
