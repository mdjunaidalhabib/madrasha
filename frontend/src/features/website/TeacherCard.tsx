import { useId, useLayoutEffect, useRef, useState } from "react";
import { BookOpen, Award } from "lucide-react";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { withAlpha } from "./colorUtils";
import type { ThemeTokens } from "./themes";
import { websiteText } from "./website.text";

export type PublicTeacher = {
  id?: number | string;
  name?: string | null;
  teacher_name?: string | null;
  designation?: string | null;
  subject?: string | null;
  qualification?: string | null;
  bio?: string | null;
  photo_url?: string | null;
  is_demo?: boolean;
};

/**
 * Teacher profile card. Works for both sources: FULL sites send only
 * name/designation/subject from the teacher register, website-only sites send
 * the richer manual fields (qualification, short bio). Empty fields simply
 * collapse, so a card with just a name + designation still looks complete.
 */
export default function TeacherCard({
  teacher,
  fallbackRole,
  accentSolid,
  accentLabel,
  theme,
  delay = 0,
}: {
  teacher: PublicTeacher;
  fallbackRole: string;
  accentSolid: string;
  accentLabel: string;
  theme: ThemeTokens;
  delay?: number;
}) {
  const t = useText(websiteText);
  const bioId = useId();
  const bioRef = useRef<HTMLParagraphElement | null>(null);
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  const name = (teacher.name || teacher.teacher_name || "").trim();
  const designation = teacher.designation?.trim() || "";
  const subject = teacher.subject?.trim() || "";
  const qualification = teacher.qualification?.trim() || "";
  const bio = teacher.bio?.trim() || "";
  const photo = teacher.photo_url || null;
  const avatarSrc = photo && photo !== failedPhoto ? photo : "/images/teacher-avatar.svg";
  // Without a dedicated designation keep the old "designation · subject" pill.
  const role = designation || (!qualification && !bio ? subject : "") || fallbackRole;
  const showSubjectRow = Boolean(subject) && role !== subject;

  // Only offer "read more" when the clamped bio actually hides text.
  useLayoutEffect(() => {
    const el = bioRef.current;
    if (!el || expanded) return;
    const measure = () => setOverflowing(el.scrollHeight - el.clientHeight > 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [bio, expanded]);

  const metaRows = [
    showSubjectRow && { key: "subject", Icon: BookOpen, label: t.teacherSubject, value: subject },
    qualification && { key: "qualification", Icon: Award, label: t.teacherQualification, value: qualification },
  ].filter(Boolean) as Array<{ key: string; Icon: typeof BookOpen; label: string; value: string }>;

  return (
    <article
      className={`public-teacher-card group relative flex h-full flex-col overflow-hidden ${theme.card} ${theme.person}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      <div
        className="public-teacher-card__band h-20"
        aria-hidden="true"
        style={{
          background: `linear-gradient(135deg, ${withAlpha(accentSolid, 0.22)}, ${withAlpha(accentSolid, 0.05)})`,
        }}
      />
      <div className="relative -mt-12 flex flex-1 flex-col items-center px-5 pb-6 text-center">
        <img
          src={avatarSrc}
          alt={name}
          loading="lazy"
          decoding="async"
          onError={() => { if (photo) setFailedPhoto(photo); }}
          // No hover scale / tinted halo: both made the photo look hazy. Portrait
          // uploads keep faces near the top, so crop from there.
          className={`h-28 w-28 ${theme.round} bg-white object-cover object-[center_20%] ring-4 ring-white`}
          style={{ boxShadow: `0 8px 20px -10px rgba(15, 23, 42, 0.4)` }}
        />
        <h3 className="mt-4 break-words text-base font-bold leading-snug text-slate-900">{name}</h3>
        <p
          className={`mt-2 inline-block max-w-full ${theme.round} px-3 py-1 text-xs font-semibold`}
          style={{ backgroundColor: withAlpha(accentSolid, 0.1), color: accentLabel }}
        >
          {role}
        </p>

        {metaRows.length > 0 && (
          <dl className="mt-4 w-full space-y-2 border-t border-slate-100 pt-4 text-start">
            {metaRows.map(({ key, Icon, label, value }) => (
              <div key={key} className="flex items-start gap-2.5">
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center ${theme.tile}`}
                  style={{ backgroundColor: withAlpha(accentSolid, 0.08), color: accentLabel }}
                  aria-hidden="true"
                >
                  <Icon size={14} strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <dt className="text-[11px] font-semibold text-slate-400">{label}</dt>
                  <dd className="break-words text-sm font-medium leading-6 text-slate-700">{value}</dd>
                </div>
              </div>
            ))}
          </dl>
        )}

        {bio && (
          <div className={`w-full text-start ${metaRows.length ? "mt-3" : "mt-4 border-t border-slate-100 pt-4"}`}>
            <p
              ref={bioRef}
              id={bioId}
              className={`whitespace-pre-line text-sm leading-6 text-slate-600 ${expanded ? "" : "line-clamp-3"}`}
            >
              {bio}
            </p>
            {(overflowing || expanded) && (
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                aria-expanded={expanded}
                aria-controls={bioId}
                className="mt-1 text-xs font-bold underline-offset-4 hover:underline focus-visible:underline"
                style={{ color: accentLabel }}
              >
                {expanded ? t.readLess : t.readMore}
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
