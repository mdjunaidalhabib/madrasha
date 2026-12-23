import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, CheckCheck, ChevronRight, Clock3, MessageSquareText, Send, UsersRound } from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { formatDateTime, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useRegisterRefresher } from "@madrasha/shared-ui/src/navigation/refreshStore";
import teacherPortalApi, { unwrap } from "../../services/teacherPortalApi";
import { teacherOnlineMsgText } from "./teacherOnlineMsg.text";
import type { MessageOptions, TeacherMessageDetail, TeacherMessageItem, TeacherMessageList } from "./teacherOnlineMsg.types";
import { LoadError, LoadingBlock } from "./TeacherUi";
import TeacherMessageCompose from "./TeacherMessageCompose";

const DT: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Dhaka",
};

function SmsChips({ item }: { item: TeacherMessageItem }) {
  const t = useText(teacherOnlineMsgText).msg;
  const lang = useLang();
  const n = (v: number) => localizeDigits(v, lang);
  if (!item.sendSms) return null;
  return (
    <>
      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">{t.smsSent(n(item.smsSent || 0))}</span>
      {item.smsFailed > 0 && (
        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
          {t.smsFailed(n(item.smsFailed))}
        </span>
      )}
    </>
  );
}

function MessageDetailModal({ id, onClose }: { id: number | null; onClose: () => void }) {
  const t = useText(teacherOnlineMsgText).msg;
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const [detail, setDetail] = useState<TeacherMessageDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (id == null) return;
    setDetail(null);
    setFailed(false);
    teacherPortalApi
      .get(`/teacher-portal/messages/${id}`, { silent: true })
      .then((res) => setDetail(unwrap<TeacherMessageDetail>(res)))
      .catch(() => setFailed(true));
  }, [id, reload]);
  const recipients = detail?.recipients || [];
  return (
    <Modal open={id != null} onClose={onClose} title={t.detailTitle} maxWidthClassName="max-w-2xl">
      {failed ? (
        <LoadError onRetry={() => setReload((k) => k + 1)} />
      ) : !detail ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="font-semibold text-slate-900">{detail.title || t.noTitle}</p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{detail.body}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{detail.className}</span>
              <span>· {formatDateTime(detail.createdAt, lang, DT)}</span>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                {t.readOf(n(detail.readCount || 0), n(detail.recipientCount || 0))}
              </span>
              <SmsChips item={detail} />
            </div>
          </div>
          <ul className="max-h-[50vh] divide-y overflow-y-auto rounded-xl border">
            {recipients.map((r) => (
              <li key={r.studentId} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium text-slate-900">
                  {r.roll != null && r.roll !== "" && <span className="me-1.5 text-slate-500">{n(r.roll)}.</span>}
                  {r.nameBn}
                </span>
                {r.readAt ? (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                    <CheckCheck size={14} />
                    {t.readAt} · {formatDateTime(r.readAt, lang, DT)}
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">{t.unread}</span>
                )}
                {r.smsStatus && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      r.smsStatus === "SENT"
                        ? "bg-blue-50 text-blue-700"
                        : r.smsStatus === "FAILED"
                          ? "bg-rose-50 text-rose-700"
                          : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {t.smsStatus[r.smsStatus] || r.smsStatus}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}

export default function TeacherMessagesPage() {
  const t = useText(teacherOnlineMsgText).msg;
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<TeacherMessageItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [options, setOptions] = useState<MessageOptions | null>(null);
  const [composeOpen, setComposeOpen] = useState(params.get("compose") === "1");
  const [openId, setOpenId] = useState<number | null>(null);
  const initialClassId = Number(params.get("class")) || null;

  const loadOptions = useCallback(() => {
    void teacherPortalApi
      .get("/teacher-portal/messages/options", { silent: true })
      .then((res) => setOptions(unwrap<MessageOptions>(res)))
      .catch(() => setOptions({ enabled: false, smsEnabled: false, smsDailyLimit: 0, smsUsedToday: 0, classes: [] }));
  }, []);

  const load = useCallback(async (nextPage = 1) => {
    setLoading(true);
    setError(false);
    try {
      const res = await teacherPortalApi.get("/teacher-portal/messages", { params: { page: nextPage }, silent: true });
      const data = unwrap<TeacherMessageList>(res);
      setItems((prev) => (nextPage === 1 ? data?.items || [] : [...prev, ...(data?.items || [])]));
      setTotal(Number(data?.total || 0));
      setPage(nextPage);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    loadOptions();
    await load(1);
  }, [load, loadOptions]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useRegisterRefresher(refresh);

  const closeCompose = () => {
    setComposeOpen(false);
    if (params.has("compose") || params.has("class")) setParams({}, { replace: true });
  };
  const enabled = options?.enabled !== false;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        actions={
          enabled ? (
            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <Send size={17} aria-hidden="true" />
              {t.compose}
            </button>
          ) : undefined
        }
      />
      {options && !options.enabled && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          {t.disabled}
        </p>
      )}
      {error && <LoadError onRetry={() => void load(1)} />}
      {loading && items.length === 0 ? (
        <LoadingBlock />
      ) : !error && items.length === 0 ? (
        <EmptyState title={t.empty} hint={enabled ? t.emptyHint : undefined} />
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setOpenId(item.id)}
                className="flex w-full items-start gap-3 rounded-2xl border bg-white p-4 text-start shadow-sm transition hover:shadow-md"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                  <MessageSquareText size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-slate-900">{item.title || t.noTitle}</span>
                  <span className="mt-0.5 line-clamp-2 block text-sm text-slate-600">{item.body}</span>
                  <span className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                    {item.className && <span className="font-medium text-slate-700">{item.className}</span>}
                    <span className="inline-flex items-center gap-1">
                      <UsersRound size={13} />
                      {item.audience === "CLASS" ? t.wholeClass : t.recipients(n(item.recipientCount || 0))}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                      {t.readOf(n(item.readCount || 0), n(item.recipientCount || 0))}
                    </span>
                    <SmsChips item={item} />
                    <span className="inline-flex items-center gap-1">
                      <Clock3 size={13} />
                      {formatDateTime(item.createdAt, lang, DT)}
                    </span>
                  </span>
                </span>
                <ChevronRight size={18} className="mt-2 shrink-0 text-slate-400 rtl:rotate-180" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.length < total && (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => void load(page + 1)}
            className="rounded-xl border bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {t.loadMore}
          </button>
        </div>
      )}
      <TeacherMessageCompose
        open={composeOpen}
        options={options}
        initialClassId={initialClassId}
        onClose={closeCompose}
        onSent={() => void refresh()}
      />
      <MessageDetailModal id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
