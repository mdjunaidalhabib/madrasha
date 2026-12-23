import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCheck, ChevronLeft, ChevronRight, Eye, EyeOff, MessageSquareText, RefreshCw, Settings2, Trash2, Users } from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { formatDateTime, localizeDigits, useLang, useText, type Lang } from "@madrasha/shared-ui/src/i18n";
import { cachedGet } from "../../services/api";
import {
  teacherPortalAdminApi,
  type TeacherMessageDetail,
  type TeacherMessageItem,
} from "../../services/teacherPortalAdminApi";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import { teacherPortalAdminText } from "../teachers/teacherPortalAdmin.text";

const PAGE_SIZE = 20;

type Person = { id: number; name_bn?: string; name?: string };
type Division = { division_id: number; division_name_bn: string };
type ClassItem = { class_id: number; class_name_bn: string };

const CONTROL =
  "h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200";
const BTN =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700";

const normalizeArray = (payload: any) => {
  const data = payload?.data?.data || payload?.data || [];
  return Array.isArray(data) ? data : [];
};

const fmtTime = (iso: string | null | undefined, lang: Lang) =>
  iso ? formatDateTime(iso, lang, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";

export default function TeacherMessagesPage() {
  const t = useText(teacherPortalAdminText).messages;
  const lang = useLang();
  const num = (n: number | string) => localizeDigits(n, lang);
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const canRemove = hasPermission(user, permissions, "notifications.send");
  const canSettings = hasPermission(user, permissions, "teachers.read") || hasPermission(user, permissions, "teachers.update");

  const [params, setParams] = useSearchParams();
  const teacherId = params.get("teacher") || "";
  const divisionId = params.get("division") || "";
  const classId = params.get("class") || "";
  const page = Math.max(1, Number(params.get("page")) || 1);

  const setParam = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
  };

  const [teachers, setTeachers] = useState<Person[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [items, setItems] = useState<TeacherMessageItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);

  useEffect(() => {
    cachedGet("/teachers")
      .then((res) => setTeachers(normalizeArray(res)))
      .catch((err) => logger.error("LOAD TEACHERS ERROR:", err));
    cachedGet("/madrasa-divisions")
      .then((res) => setDivisions(normalizeArray(res)))
      .catch((err) => logger.error("LOAD DIVISIONS ERROR:", err));
  }, []);

  useEffect(() => {
    if (!divisionId) {
      setClasses([]);
      return;
    }
    let cancelled = false;
    cachedGet(`/madrasa-classes?division_id=${divisionId}`)
      .then((res) => !cancelled && setClasses(normalizeArray(res)))
      .catch((err) => logger.error("LOAD CLASSES ERROR:", err));
    return () => {
      cancelled = true;
    };
  }, [divisionId]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    teacherPortalAdminApi
      .messages(
        {
          teacher_id: teacherId ? Number(teacherId) : undefined,
          class_id: classId ? Number(classId) : undefined,
          page,
          limit: PAGE_SIZE,
        },
        controller.signal,
      )
      .then((res) => {
        setItems(res.items);
        setTotal(res.total);
        setFailed(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        logger.error("LOAD TEACHER MESSAGES ERROR:", err);
        setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [teacherId, classId, page, reload]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = !!(teacherId || classId);

  const markRemoved = useCallback((id: number) => {
    const now = new Date().toISOString();
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, deletedAt: now } : item)));
  }, []);

  const remove = useCallback(
    (item: TeacherMessageItem, after?: () => void) => {
      useConfirmStore.getState().show({
        title: t.removeTitle,
        message: t.removeMessage,
        confirmText: t.remove,
        danger: true,
        onConfirm: async () => {
          try {
            await teacherPortalAdminApi.removeMessage(item.id);
            markRemoved(item.id);
            useToastStore.getState().show(t.removed, "success");
            after?.();
          } catch (err) {
            logger.error("REMOVE TEACHER MESSAGE ERROR:", err);
          }
        },
      });
    },
    [markRemoved, t],
  );

  const sortedTeachers = useMemo(
    () => [...teachers].sort((a, b) => (a.name_bn || a.name || "").localeCompare(b.name_bn || b.name || "", "bn")),
    [teachers],
  );

  return (
    <div className="mx-auto max-w-7xl p-3 sm:p-4 md:p-6">
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        actions={
          <>
            {canSettings && (
              <Link to="/teacher_staff/portal_settings" className={BTN}>
                <Settings2 className="h-4 w-4" aria-hidden="true" />
                {t.settingsLink}
              </Link>
            )}
            <button type="button" disabled={loading} onClick={() => setReload((n) => n + 1)} className={BTN}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              {t.refresh}
            </button>
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <label className="flex min-w-[200px] flex-[1_1_220px] flex-col gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
          {t.teacher}
          <select value={teacherId} onChange={(e) => setParam({ teacher: e.target.value })} className={CONTROL}>
            <option value="">{t.allTeachers}</option>
            {sortedTeachers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name_bn || p.name || `#${p.id}`}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-[160px] flex-[1_1_180px] flex-col gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
          {t.division}
          <select value={divisionId} onChange={(e) => setParam({ division: e.target.value, class: "" })} className={CONTROL}>
            <option value="">{t.allDivisions}</option>
            {divisions.map((d) => (
              <option key={d.division_id} value={d.division_id}>
                {d.division_name_bn}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-[160px] flex-[1_1_180px] flex-col gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
          {t.class}
          <select
            value={classId}
            disabled={!divisionId}
            onChange={(e) => setParam({ class: e.target.value })}
            className={CONTROL}
          >
            <option value="">{t.allClasses}</option>
            {classes.map((c) => (
              <option key={c.class_id} value={c.class_id}>
                {c.class_name_bn}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading && items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <SkeletonList items={6} />
        </div>
      ) : failed ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-center text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
          <p>{t.loadFailed}</p>
          <button type="button" className={BTN} onClick={() => setReload((n) => n + 1)}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t.retry}
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          <MessageSquareText className="h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
          {filtered ? t.emptyFiltered : t.empty}
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900 lg:block">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">{t.teacher}</th>
                  <th className="px-4 py-3">{t.class}</th>
                  <th className="px-4 py-3">{t.message}</th>
                  <th className="px-4 py-3 text-center">{t.recipients}</th>
                  <th className="px-4 py-3">{t.sms}</th>
                  <th className="px-4 py-3">{t.time}</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((item) => (
                  <tr key={item.id} className={item.deletedAt ? "bg-slate-50/70 dark:bg-slate-800/30" : "hover:bg-slate-50/60 dark:hover:bg-slate-800/40"}>
                    <td className="px-4 py-3 align-top font-medium text-slate-800 dark:text-slate-100">{item.teacher?.name || "—"}</td>
                    <td className="px-4 py-3 align-top text-slate-700 dark:text-slate-300">
                      <div>{item.className || "—"}</div>
                      <AudienceChip item={item} />
                    </td>
                    <td className="max-w-[360px] px-4 py-3 align-top">
                      <MessagePreview item={item} />
                    </td>
                    <td className="px-4 py-3 text-center align-top">
                      <ReadCount item={item} num={num} />
                    </td>
                    <td className="px-4 py-3 align-top">
                      <SmsCell item={item} num={num} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 align-top text-slate-600 tabular-nums dark:text-slate-400">
                      {fmtTime(item.createdAt, lang)}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <RowActions item={item} canRemove={canRemove} onView={() => setOpenId(item.id)} onRemove={() => remove(item)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 lg:hidden">
            {items.map((item) => (
              <div
                key={item.id}
                className={`rounded-xl border border-slate-200 p-3 shadow-sm dark:border-slate-700 ${
                  item.deletedAt ? "bg-slate-50 dark:bg-slate-800/40" : "bg-white dark:bg-slate-900"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">{item.teacher?.name || "—"}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {item.className || "—"} · {fmtTime(item.createdAt, lang)}
                    </div>
                  </div>
                  <AudienceChip item={item} />
                </div>
                <div className="mt-2">
                  <MessagePreview item={item} />
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <ReadCount item={item} num={num} />
                    <SmsCell item={item} num={num} />
                  </div>
                  <RowActions item={item} canRemove={canRemove} onView={() => setOpenId(item.id)} onRemove={() => remove(item)} />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600 dark:text-slate-400">
            <span>{t.total(num(total))}</span>
            {pages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className={BTN}
                  disabled={page <= 1 || loading}
                  onClick={() => setParam({ page: String(page - 1) })}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  {t.prev}
                </button>
                <span className="tabular-nums">{t.pageOf(num(page), num(pages))}</span>
                <button
                  type="button"
                  className={BTN}
                  disabled={page >= pages || loading}
                  onClick={() => setParam({ page: String(page + 1) })}
                >
                  {t.next}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {openId !== null && (
        <MessageDetailModal
          id={openId}
          canRemove={canRemove}
          onClose={() => setOpenId(null)}
          onRemove={(item) => remove(item, () => setOpenId(null))}
        />
      )}
    </div>
  );
}

function AudienceChip({ item }: { item: TeacherMessageItem }) {
  const t = useText(teacherPortalAdminText).messages;
  return (
    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
      <Users className="h-3 w-3" aria-hidden="true" />
      {item.audience === "STUDENTS" ? t.audienceStudents : t.audienceClass}
    </span>
  );
}

function MessagePreview({ item }: { item: TeacherMessageItem }) {
  const t = useText(teacherPortalAdminText).messages;
  return (
    <div className={item.deletedAt ? "opacity-60" : ""}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`font-semibold text-slate-800 dark:text-slate-100 ${item.deletedAt ? "line-through" : ""}`}>
          {item.title || t.noTitle}
        </span>
        {item.deletedAt && (
          <span
            title={t.hiddenHint}
            className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"
          >
            <EyeOff className="h-3 w-3" aria-hidden="true" />
            {t.hidden}
          </span>
        )}
      </div>
      <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-slate-600 dark:text-slate-400">{item.body}</p>
    </div>
  );
}

function ReadCount({ item, num }: { item: TeacherMessageItem; num: (n: number | string) => string }) {
  const t = useText(teacherPortalAdminText).messages;
  return (
    <span className="inline-flex items-center gap-1 tabular-nums text-slate-700 dark:text-slate-300" title={t.read}>
      <CheckCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      {num(item.readCount)} / {num(item.recipientCount)}
    </span>
  );
}

function SmsCell({ item, num }: { item: TeacherMessageItem; num: (n: number | string) => string }) {
  const t = useText(teacherPortalAdminText).messages;
  if (!item.sendSms) return <span className="text-xs text-slate-400 dark:text-slate-500">{t.smsOff}</span>;
  return (
    <span className="flex flex-col gap-0.5 text-xs">
      <span className="font-medium text-emerald-700 dark:text-emerald-300">{t.smsSent(num(item.smsSent))}</span>
      {item.smsFailed > 0 && <span className="font-medium text-rose-600 dark:text-rose-400">{t.smsFailed(num(item.smsFailed))}</span>}
    </span>
  );
}

function RowActions({
  item,
  canRemove,
  onView,
  onRemove,
}: {
  item: TeacherMessageItem;
  canRemove: boolean;
  onView: () => void;
  onRemove: () => void;
}) {
  const t = useText(teacherPortalAdminText).messages;
  return (
    <div className="flex items-center justify-end gap-1.5">
      <button
        type="button"
        onClick={onView}
        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
        {t.view}
      </button>
      {canRemove && !item.deletedAt && (
        <button
          type="button"
          onClick={onRemove}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 px-2.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          {t.remove}
        </button>
      )}
    </div>
  );
}

const SMS_TONE: Record<string, string> = {
  SENT: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  FAILED: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300",
  SKIPPED: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

function MessageDetailModal({
  id,
  canRemove,
  onClose,
  onRemove,
}: {
  id: number;
  canRemove: boolean;
  onClose: () => void;
  onRemove: (item: TeacherMessageItem) => void;
}) {
  const t = useText(teacherPortalAdminText).messages;
  const lang = useLang();
  const num = (n: number | string) => localizeDigits(n, lang);
  const [detail, setDetail] = useState<TeacherMessageDetail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    teacherPortalAdminApi
      .message(id)
      .then((data) => !cancelled && setDetail(data))
      .catch((err) => {
        logger.error("LOAD TEACHER MESSAGE ERROR:", err);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <Modal open title={t.detailTitle} onClose={onClose} maxWidthClassName="max-w-3xl">
      {failed ? (
        <div className="p-4 text-center text-rose-700 dark:text-rose-300">{t.detailFailed}</div>
      ) : !detail ? (
        <SkeletonList items={4} />
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500 dark:text-slate-400">
              <span>
                {t.sentBy}: <span className="font-semibold text-slate-800 dark:text-slate-100">{detail.teacher?.name || "—"}</span>
              </span>
              <span>·</span>
              <span>{detail.className || "—"}</span>
              <span>·</span>
              <span className="tabular-nums">{fmtTime(detail.createdAt, lang)}</span>
              <AudienceChip item={detail} />
            </div>
            <div className="mt-3">
              <MessagePreview item={{ ...detail, body: "" }} />
              <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-slate-700 dark:text-slate-200">{detail.body}</p>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <ReadCount item={detail} num={num} />
              <SmsCell item={detail} num={num} />
            </div>
          </div>

          {detail.recipients.length === 0 ? (
            <p className="text-center text-sm text-slate-500 dark:text-slate-400">{t.noRecipients}</p>
          ) : (
            <div className="max-h-[45vh] overflow-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 text-left text-xs font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2">{t.roll}</th>
                    <th className="px-3 py-2">{t.student}</th>
                    <th className="px-3 py-2">{t.readAt}</th>
                    {detail.sendSms && <th className="px-3 py-2">{t.smsStatus}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {detail.recipients.map((r) => (
                    <tr key={r.studentId}>
                      <td className="px-3 py-2 tabular-nums text-slate-600 dark:text-slate-400">
                        {r.roll !== null && r.roll !== undefined && r.roll !== "" ? num(r.roll) : "—"}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-100">{r.nameBn || `#${r.studentId}`}</td>
                      <td className="px-3 py-2 tabular-nums">
                        {r.readAt ? (
                          <span className="text-emerald-700 dark:text-emerald-300">{fmtTime(r.readAt, lang)}</span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">{t.notRead}</span>
                        )}
                      </td>
                      {detail.sendSms && (
                        <td className="px-3 py-2">
                          {r.smsStatus ? (
                            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${SMS_TONE[r.smsStatus] ?? SMS_TONE.SKIPPED}`}>
                              {t.smsStatusLabel[r.smsStatus] ?? r.smsStatus}
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end gap-2">
            {canRemove && !detail.deletedAt && (
              <button
                type="button"
                onClick={() => onRemove(detail)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 px-3 text-sm font-medium text-rose-700 transition hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {t.remove}
              </button>
            )}
            <button type="button" onClick={onClose} className={BTN}>
              {t.close}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
