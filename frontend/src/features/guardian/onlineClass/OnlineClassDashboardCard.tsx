import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Clock3, Video } from "lucide-react";
import { useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { guardianText } from "../guardian.text";
import { fetchGuardianClasses } from "./onlineClassApi";
import {
  bucketClasses,
  classHeading,
  countdown,
  dhakaDay,
  featuredClass,
  formatClockRange,
  isJoinOpen,
  startsSoon,
  useNow,
} from "./onlineClassTime";
import { useClassJoin } from "./useClassJoin";
import { JoinButton } from "./OnlineClassParts";
import type { GuardianClassesResponse } from "./onlineClass.types";

/**
 * Compact "অনলাইন ক্লাস" strip on the guardian dashboard: the live (or next)
 * class with a join button / countdown. Renders nothing when the feature is
 * not in the plan (403/404), on any load error, or with no class in 7 days.
 */
export default function OnlineClassDashboardCard({
  studentId,
  base,
}: {
  studentId: number;
  base: string;
}) {
  const t = useText(guardianText).oc;
  const lang = useLang();
  const now = useNow(30_000);
  const [data, setData] = useState<GuardianClassesResponse | null>(null);

  const load = useCallback(
    (fresh: boolean) =>
      fetchGuardianClasses(studentId, { fresh })
        .then(setData)
        .catch(() => setData(null)),
    [studentId],
  );
  useEffect(() => {
    setData(null);
    void load(false);
  }, [load]);

  const { join, joiningId, dialogs } = useClassJoin(
    studentId,
    useCallback(() => void load(true), [load]),
  );
  const item = useMemo(() => featuredClass(bucketClasses(data, now)), [data, now]);
  if (!item) return null;

  const open = isJoinOpen(item, now);
  const started = now >= new Date(item.starts_at).getTime();
  const { name, topic } = classHeading(item);
  const dayGap = dhakaDay(new Date(item.starts_at).getTime()) - dhakaDay(now);
  const when = formatClockRange(item.starts_at, item.ends_at, lang, t.periods);
  const dayLabel = dayGap === 0 ? t.today : dayGap === 1 ? t.tomorrow : null;

  return (
    <section className={`goc-dash ${open ? "is-live" : ""}`} aria-label={t.title}>
      <span className="goc-dash-icon" aria-hidden="true">
        <Video size={23} strokeWidth={1.7} />
      </span>
      <div className="goc-dash-copy">
        <span className="goc-dash-label">
          {t.title}
          {open ? (
            <span className={`goc-live-pill ${started ? "" : "is-opening"}`}>
              <i className="goc-pulse" aria-hidden="true" />
              {started ? t.liveNow : t.opensSoon}
            </span>
          ) : (
            <span>· {t.nextClass}</span>
          )}
        </span>
        <strong>
          {name}
          {topic ? ` — ${topic}` : ""}
        </strong>
        <p>
          {[dayLabel && !open ? dayLabel : null, when, item.teacher_name].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="goc-dash-actions">
        {open ? (
          <JoinButton item={item} joining={joiningId === item.id} onJoin={join} compact />
        ) : (
          <span className={`goc-chip ${startsSoon(item, now) ? "is-soon" : ""}`}>
            <Clock3 size={13} aria-hidden="true" />
            {countdown(new Date(item.starts_at).getTime(), now, lang, t)}
          </span>
        )}
        <Link to={`${base}/online-classes`}>
          {t.allClasses}
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
      {dialogs}
    </section>
  );
}
