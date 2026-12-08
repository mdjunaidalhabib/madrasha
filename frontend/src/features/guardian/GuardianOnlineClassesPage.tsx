import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, CalendarDays, MonitorPlay, Radio, RefreshCw, Sunrise, VideoOff } from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useGuardianAuthStore } from "../../store/guardianAuthStore";
import { guardianText } from "./guardian.text";
import {
  fetchGuardianClasses,
  fetchGuardianRecordings,
  isFeatureUnavailable,
} from "./onlineClass/onlineClassApi";
import { bucketClasses, dhakaDay, formatDayDate, useNow } from "./onlineClass/onlineClassTime";
import { useClassJoin } from "./onlineClass/useClassJoin";
import { ClassRow, LiveClassCard, RecordingItem } from "./onlineClass/OnlineClassParts";
import type { GuardianClassDTO, GuardianClassesResponse } from "./onlineClass/onlineClass.types";
import "./onlineClass/onlineClass.css";

type Status = "loading" | "ready" | "error" | "unavailable";
const BACKGROUND_REFRESH_MS = 5 * 60_000;

function useRecordings(studentId: number | null, onUnavailable: () => void) {
  const [items, setItems] = useState<GuardianClassDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  const load = useCallback(
    (nextPage: number) => {
      if (!studentId) return;
      const id = ++request.current;
      setLoading(true);
      setFailed(false);
      fetchGuardianRecordings(studentId, nextPage)
        .then((res) => {
          if (id !== request.current) return;
          setItems((prev) => {
            const merged = nextPage === 1 ? res.items : [...prev, ...res.items];
            const seen = new Set<number>();
            return merged.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
          });
          setTotal(res.total);
          setPage(nextPage);
        })
        .catch((error) => {
          if (id !== request.current) return;
          if (isFeatureUnavailable(error)) onUnavailable();
          else setFailed(true);
        })
        .finally(() => {
          if (id === request.current) setLoading(false);
        });
    },
    [studentId, onUnavailable],
  );

  useEffect(() => {
    load(1);
  }, [load]);

  return { items, total, page, loading, failed, load };
}

export default function GuardianOnlineClassesPage() {
  const t = useText(guardianText);
  const oc = t.oc;
  const lang = useLang();
  const n = (value: number) => localizeDigits(value, lang);
  const studentId = useGuardianAuthStore((s) => s.selectedStudentId);
  const now = useNow(30_000);
  const [data, setData] = useState<GuardianClassesResponse | null>(null);
  const [status, setStatus] = useState<Status>("loading");

  const markUnavailable = useCallback(() => setStatus("unavailable"), []);

  const load = useCallback(
    (fresh: boolean) => {
      if (!studentId) return Promise.resolve();
      return fetchGuardianClasses(studentId, { fresh })
        .then((res) => {
          setData(res);
          setStatus((prev) => (prev === "unavailable" ? prev : "ready"));
        })
        .catch((error) => {
          if (isFeatureUnavailable(error)) setStatus("unavailable");
          // A failed background refresh keeps the list already on screen.
          else setStatus((prev) => (prev === "ready" ? prev : "error"));
        });
    },
    [studentId],
  );

  useEffect(() => {
    setStatus("loading");
    void load(false);
    const id = window.setInterval(() => void load(true), BACKGROUND_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [load]);

  const recordings = useRecordings(studentId, markUnavailable);
  const { join, joiningId, dialogs } = useClassJoin(
    studentId,
    useCallback(() => void load(true), [load]),
  );
  const buckets = useMemo(() => bucketClasses(data, now), [data, now]);

  if (!studentId) {
    return (
      <div className="goc-empty">
        <strong>{t.noChild}</strong>
        <p>{t.noChildHint}</p>
      </div>
    );
  }

  if (status === "unavailable") {
    return (
      <div className="goc-page">
        <PageHeader title={oc.title} />
        <div className="goc-empty">
          <span className="goc-empty-icon" aria-hidden="true">
            <VideoOff size={26} strokeWidth={1.6} />
          </span>
          <strong>{oc.unavailableTitle}</strong>
          <p>{oc.unavailableHint}</p>
        </div>
      </div>
    );
  }

  const today = dhakaDay(now);
  const nothingScheduled = status === "ready" && buckets.live.length + buckets.today.length + buckets.upcoming.length === 0;
  const hasMoreRecordings = recordings.items.length < recordings.total;

  return (
    <div className="goc-page" aria-busy={status === "loading"}>
      <PageHeader title={oc.title} subtitle={oc.subtitle} />

      {status === "error" && (
        <div className="guardian-error" role="alert">
          <span>{oc.loadError}</span>
          <button type="button" onClick={() => void load(true)}>
            <RefreshCw size={15} aria-hidden="true" />
            {t.tryAgain}
          </button>
        </div>
      )}

      <div className="goc-layout">
        <div className="goc-main">
          {status === "loading" ? (
            <>
              <div className="goc-skeleton" style={{ height: 220 }} />
              <div className="goc-skeleton" style={{ height: 150 }} />
            </>
          ) : nothingScheduled ? (
            <div className="goc-empty">
              <span className="goc-empty-icon" aria-hidden="true">
                <CalendarClock size={26} strokeWidth={1.6} />
              </span>
              <strong>{oc.noClasses}</strong>
              <p>{oc.noClassesHint}</p>
            </div>
          ) : status === "ready" ? (
            <>
              {buckets.live.length > 0 && (
                <section aria-labelledby="goc-live-heading">
                  <div className="goc-section-head">
                    <h2 id="goc-live-heading">
                      <Radio size={19} aria-hidden="true" />
                      {oc.liveNow}
                    </h2>
                  </div>
                  <div className="goc-live-list">
                    {buckets.live.map((item) => (
                      <LiveClassCard
                        key={item.id}
                        item={item}
                        now={now}
                        joining={joiningId === item.id}
                        onJoin={join}
                      />
                    ))}
                  </div>
                </section>
              )}

              <section aria-labelledby="goc-today-heading">
                <div className="goc-section-head">
                  <h2 id="goc-today-heading">
                    <Sunrise size={19} aria-hidden="true" />
                    {oc.todayRest}
                  </h2>
                  {buckets.today.length > 0 && (
                    <span className="goc-count">{oc.classCount(n(buckets.today.length))}</span>
                  )}
                </div>
                {buckets.today.length > 0 ? (
                  <div className="goc-card">
                    <ul className="goc-rows">
                      {buckets.today.map((item) => (
                        <ClassRow key={item.id} item={item} now={now} />
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="goc-quiet">
                    <Sunrise size={18} aria-hidden="true" />
                    {oc.noTodayRest}
                  </p>
                )}
              </section>

              {buckets.upcoming.length > 0 && (
                <section aria-labelledby="goc-week-heading">
                  <div className="goc-section-head">
                    <h2 id="goc-week-heading">
                      <CalendarDays size={19} aria-hidden="true" />
                      {oc.next7Days}
                    </h2>
                  </div>
                  <div className="goc-card">
                    {buckets.upcoming.map((group) => (
                      <div key={group.day}>
                        <h3 className="goc-day">
                          {group.day - today === 1 && <strong>{oc.tomorrow}</strong>}
                          <span>{formatDayDate(group.iso, lang)}</span>
                          <small>{oc.classCount(n(group.items.length))}</small>
                        </h3>
                        <ul className="goc-rows">
                          {group.items.map((item) => (
                            <ClassRow key={item.id} item={item} now={now} />
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : null}
        </div>

        <aside className="goc-side" aria-labelledby="goc-rec-heading">
          <section>
            <div className="goc-section-head">
              <h2 id="goc-rec-heading">
                <MonitorPlay size={19} aria-hidden="true" />
                {oc.recordings}
              </h2>
            </div>
            {recordings.page === 0 && recordings.loading ? (
              <div className="goc-skeleton" style={{ height: 260 }} />
            ) : recordings.items.length === 0 && recordings.failed ? (
              <div className="guardian-error" role="alert">
                <span>{oc.recordingsError}</span>
                <button type="button" onClick={() => recordings.load(1)}>
                  <RefreshCw size={15} aria-hidden="true" />
                  {t.tryAgain}
                </button>
              </div>
            ) : recordings.items.length === 0 ? (
              <div className="goc-empty">
                <span className="goc-empty-icon" aria-hidden="true">
                  <MonitorPlay size={26} strokeWidth={1.6} />
                </span>
                <strong>{oc.noRecordings}</strong>
                <p>{oc.noRecordingsHint}</p>
              </div>
            ) : (
              <div className="goc-card">
                <ul className="goc-recs">
                  {recordings.items.map((item) => (
                    <RecordingItem key={item.id} item={item} />
                  ))}
                </ul>
                {(hasMoreRecordings || recordings.failed) && (
                  <div className="goc-more">
                    {recordings.failed && <span role="alert">{oc.recordingsError}</span>}
                    <button
                      type="button"
                      className="goc-link-btn"
                      disabled={recordings.loading}
                      onClick={() => recordings.load(recordings.page + 1)}
                    >
                      {recordings.loading ? oc.loadingMore : recordings.failed ? t.tryAgain : oc.loadMore}
                    </button>
                    <span>{oc.shownOf(n(recordings.items.length), n(recordings.total))}</span>
                  </div>
                )}
              </div>
            )}
          </section>
        </aside>
      </div>
      {dialogs}
    </div>
  );
}
