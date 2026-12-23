import { useCallback, useEffect, useState } from "react";
import { MessageSquareText, RefreshCw, UserRound } from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import { formatDateTime, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useRegisterRefresher } from "@madrasha/shared-ui/src/navigation/refreshStore";
import { useGuardianAuthStore } from "../../store/guardianAuthStore";
import {
  fetchGuardianMessages,
  guardianMessagesText,
  markGuardianMessageRead,
  useGuardianUnread,
  type GuardianMessage,
} from "./messages/guardianMessages";

const DT: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Dhaka",
};

export default function GuardianMessagesPage() {
  const t = useText(guardianMessagesText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const selectedStudentId = useGuardianAuthStore((s) => s.selectedStudentId);
  const children = useGuardianAuthStore((s) => s.children);
  const unread = useGuardianUnread((s) => s.unread);
  const setUnread = useGuardianUnread((s) => s.set);
  const [scope, setScope] = useState<"child" | "all">("child");
  const [items, setItems] = useState<GuardianMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const multi = children.length > 1;
  const studentId = multi && scope === "child" ? selectedStudentId : null;

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const list = await fetchGuardianMessages(studentId);
      setItems(list.items);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [studentId]);
  useEffect(() => {
    void load();
  }, [load]);
  useRegisterRefresher(load);

  const open = (item: GuardianMessage) => {
    setOpenId((id) => (id === item.id ? null : item.id));
    if (item.readAt) return;
    const now = new Date().toISOString();
    setItems((list) => list.map((m) => (m.id === item.id ? { ...m, readAt: now } : m)));
    if (unread != null) setUnread(unread - 1);
    void markGuardianMessageRead(item.id).catch(() => {});
  };

  return (
    <div className="space-y-5">
      <PageHeader title={t.title} subtitle={t.subtitle} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        {multi ? (
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-sm font-semibold" role="tablist">
            {(["child", "all"] as const).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={scope === key}
                onClick={() => setScope(key)}
                className={`rounded-lg px-4 py-2 transition ${scope === key ? "bg-white text-emerald-800 shadow-sm" : "text-slate-600"}`}
              >
                {key === "child" ? t.thisChild : t.allChildren}
              </button>
            ))}
          </div>
        ) : (
          <span />
        )}
        {unread != null && (
          <span className="text-sm text-slate-600">{unread > 0 ? t.unreadCount(n(unread)) : t.noUnread}</span>
        )}
      </div>
      {error && (
        <div className="guardian-error" role="alert">
          <span>{t.loadError}</span>
          <button onClick={() => void load()}>
            <RefreshCw size={15} />
            {t.retry}
          </button>
        </div>
      )}
      {loading && items.length === 0 ? (
        <div className="guardian-loading" role="status">
          <span />
        </div>
      ) : !error && items.length === 0 ? (
        <EmptyState title={t.empty} hint={t.emptyHint} />
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const isOpen = openId === item.id;
            const isUnread = !item.readAt;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => open(item)}
                  className={`flex w-full items-start gap-3 rounded-2xl border p-4 text-start shadow-sm transition hover:shadow-md ${
                    isUnread ? "border-emerald-200 bg-emerald-50/50" : "bg-white"
                  }`}
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-slate-100 text-slate-500">
                    {item.teacherPhoto ? (
                      <img src={item.teacherPhoto} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <UserRound size={20} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <strong className="text-slate-900">{item.teacherName || t.teacher}</strong>
                      {item.className && <span className="text-xs text-slate-500">{item.className}</span>}
                      {isUnread && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                          <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
                          {t.unread}
                        </span>
                      )}
                    </span>
                    {item.title && <span className="mt-1 block font-semibold text-slate-800">{item.title}</span>}
                    <span className={`mt-1 block whitespace-pre-wrap text-sm text-slate-700 ${isOpen ? "" : "line-clamp-2"}`}>
                      {item.body}
                    </span>
                    <span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <MessageSquareText size={13} aria-hidden="true" />
                      {formatDateTime(item.createdAt, lang, DT)}
                      {multi && item.studentName && <span>· {item.studentName}</span>}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
