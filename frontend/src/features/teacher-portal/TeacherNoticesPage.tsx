import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import { formatDate, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { teacherPortalText } from "./teacherPortal.text";
import type { Notice } from "./teacherPortal.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError, LoadingBlock } from "./TeacherUi";

export default function TeacherNoticesPage() {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const { data, loading, error, reload } = useTeacherQuery<Notice[]>("/teacher-portal/notices", undefined, true);
  const notices = [...(data || [])].sort(
    (a, b) => new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime(),
  );

  return (
    <div className="space-y-6">
      <PageHeader title={t.notices} subtitle={t.noticesSubtitle} />
      {error && <LoadError onRetry={() => void reload()} />}
      {loading && <LoadingBlock />}
      {!loading && !error && notices.length === 0 && <EmptyState title={t.noNotices} />}
      <div className="space-y-3">
        {notices.map((notice) => (
          <article key={notice.id} className="rounded-2xl border bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-bold text-slate-900">{notice.title}</h3>
              {notice.publishedAt && (
                <time className="shrink-0 text-xs text-slate-400" dateTime={notice.publishedAt}>
                  {formatDate(notice.publishedAt, lang)}
                </time>
              )}
            </div>
            {notice.content && <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{notice.content}</p>}
          </article>
        ))}
      </div>
    </div>
  );
}
