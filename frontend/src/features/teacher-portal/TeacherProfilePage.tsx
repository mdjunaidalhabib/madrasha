import { Link } from "react-router-dom";
import { BookOpen, KeyRound, UserRound } from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import { formatDate, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { getTenantTeacherBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { teacherPortalText } from "./teacherPortal.text";
import { classTeacherList, type TeacherProfile } from "./teacherPortal.types";
import { useTeacherQuery } from "./teacherPortalHooks";
import { LoadError, LoadingBlock } from "./TeacherUi";

export default function TeacherProfilePage() {
  const t = useText(teacherPortalText);
  const lang = useLang();
  const n = (v: number | string) => localizeDigits(v, lang);
  const base = getTenantTeacherBase(useTenantSlug());
  const { data: me, loading, error, reload } = useTeacherQuery<TeacherProfile>("/teacher-portal/me", undefined, true);

  // Group assignments by class so a class with several books reads as one row.
  const groups = new Map<string, { className: string; divisionName?: string | null; books: string[] }>();
  for (const a of me?.assignments || []) {
    const key = String(a.classId);
    const g = groups.get(key) || { className: a.className, divisionName: a.divisionName, books: [] };
    if (a.bookName && !g.books.includes(a.bookName)) g.books.push(a.bookName);
    groups.set(key, g);
  }
  const classTeacherOf = classTeacherList(me?.classTeacherOf).map((c) =>
    c.divisionName ? `${c.className} (${c.divisionName})` : c.className,
  );

  const fields: Array<[string, string | null | undefined]> = [
    [t.name, me?.name || me?.nameBn],
    [t.nameEn, me?.nameEn],
    [t.designation, me?.designation],
    [t.phone, me?.phone ? n(me.phone) : null],
    [t.email, me?.email],
    [t.joiningDate, me?.joiningDate ? formatDate(me.joiningDate, lang) : null],
    [t.teacherId, (me?.localNo ?? me?.serial) != null ? n(String(me?.localNo ?? me?.serial)) : null],
    [t.classTeacher, classTeacherOf.length ? classTeacherOf.join(", ") : null],
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.profile}
        subtitle={t.profileSubtitle}
        actions={
          <Link
            to={`${base}/change-password`}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <KeyRound size={16} />
            {t.changePassword}
          </Link>
        }
      />
      {error && <LoadError onRetry={() => void reload()} />}
      {loading ? (
        <LoadingBlock />
      ) : (
        me && (
          <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
            <section className="rounded-2xl border bg-white p-6 text-center shadow-sm">
              <div className="mx-auto grid h-28 w-28 place-items-center overflow-hidden rounded-full bg-emerald-50 text-emerald-700">
                {me.photo ? <img src={me.photo} alt="" className="h-full w-full object-cover" /> : <UserRound size={56} />}
              </div>
              <h2 className="mt-4 text-xl font-bold text-slate-900">{me.name || me.nameBn}</h2>
              {me.designation && <p className="text-sm text-slate-500">{me.designation}</p>}
              <dl className="mt-5 divide-y text-start text-sm">
                {fields
                  .filter(([, v]) => v)
                  .map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-3 py-2.5">
                      <dt className="text-slate-500">{label}</dt>
                      <dd className="text-end font-medium text-slate-800">{value}</dd>
                    </div>
                  ))}
              </dl>
            </section>
            <section className="rounded-2xl border bg-white p-5 shadow-sm">
              <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
                <BookOpen size={19} className="text-emerald-600" />
                {t.assignments}
              </h2>
              {groups.size === 0 ? (
                <p className="text-sm text-slate-400">{t.noAssignments}</p>
              ) : (
                <ul className="space-y-3">
                  {[...groups.entries()].map(([key, g]) => (
                    <li key={key} className="rounded-xl bg-slate-50 p-4">
                      <p className="font-semibold text-slate-900">
                        {g.className}
                        {g.divisionName && <span className="ms-2 text-xs font-normal text-slate-500">{g.divisionName}</span>}
                      </p>
                      {g.books.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {g.books.map((book) => (
                            <span key={book} className="rounded-full bg-white px-2.5 py-1 text-xs text-slate-700 shadow-sm">
                              {book}
                            </span>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )
      )}
    </div>
  );
}
