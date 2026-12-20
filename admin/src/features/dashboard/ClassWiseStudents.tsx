import { Link } from "react-router-dom";
import { CalendarDays, Layers } from "lucide-react";
import Card, { CardHeader } from "@madrasha/shared-ui/src/components/ui/Card";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { dashboardText } from "./dashboard.text";

export type ClassStudentCount = {
  classId: number;
  divisionId: number | null;
  sessionId: number;
  sessionName: string | null;
  className: string | null;
  divisionName: string | null;
  total: number;
  male: number;
  female: number;
};

/**
 * ড্যাশবোর্ডের "শ্রেণিভিত্তিক শিক্ষার্থী" - নির্বাচিত সেশনে প্রতিটি শ্রেণিতে কতজন।
 * ব্যাকএন্ড ক্রম দেয় (বিভাগ সিরিয়াল → সেশন নতুন আগে → শ্রেণি সিরিয়াল); এখানে
 * বিভাগ + সেশন অনুযায়ী ভাগ করে দেখানো হয়, শিরোনামে দুটোই থাকে। চিপে ক্লিক করলে
 * সেই সেশনের সেই শ্রেণির শিক্ষার্থী তালিকা খোলে।
 */
export default function ClassWiseStudents({ rows }: { rows: ClassStudentCount[] }) {
  const t = useText(dashboardText);
  const lang = useLang();
  const n = (value: number) => localizeDigits(value, lang);

  type Group = {
    key: string;
    name: string;
    sessionName: string;
    total: number;
    rows: ClassStudentCount[];
  };
  const groups: Group[] = [];
  for (const row of rows) {
    const key = `${row.divisionId ?? "none"}:${row.sessionId}`;
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = {
        key,
        name: row.divisionName || t.otherDivision,
        sessionName: row.sessionName ? localizeDigits(row.sessionName, lang) : "",
        total: 0,
        rows: [],
      };
      groups.push(group);
    }
    group.total += row.total;
    group.rows.push(row);
  }
  const classCount = new Set(rows.map((r) => r.classId)).size;

  // তালিকা পেজ ডিফল্টে সব সেশন দেখায় - তাই সারির নিজের সেশনটাই লিংকে পাঠানো হয়,
  // যাতে খোলা তালিকার সংখ্যা চিপের সংখ্যার সাথে মেলে।
  const listUrl = (row: ClassStudentCount) => {
    const params = new URLSearchParams();
    params.set("session", String(row.sessionId));
    if (row.divisionId != null) params.set("division", String(row.divisionId));
    params.set("class", String(row.classId));
    return `/students?${params.toString()}`;
  };

  return (
    <Card>
      <CardHeader
        title={t.classWise}
        actions={
          rows.length > 0 ? (
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {t.classCount(n(classCount))}
            </span>
          ) : undefined
        }
      />
      {rows.length === 0 ? (
        <p className="py-2 text-center text-xs text-slate-400 dark:text-slate-500">
          {t.noClassStudents}
        </p>
      ) : (
        <div className="space-y-3">
          {groups.map((group) => (
            <div key={group.key} className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <Layers className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="min-w-0 truncate">{group.name}</span>
                {group.sessionName && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <CalendarDays className="h-3 w-3" strokeWidth={1.75} />
                    {t.sessionPrefix} {group.sessionName}
                  </span>
                )}
                <span className="h-px min-w-0 flex-1 bg-slate-200/70 dark:bg-slate-800" />
                <span className="shrink-0 tabular-nums">{t.personCount(n(group.total))}</span>
              </div>
              {/* চিপ স্ট্রিপ: নাম + সংখ্যা পাশাপাশি, লাইন ভরলে পরের লাইনে যায়।
                  ছেলে/মেয়ে ভাগ টুলটিপে - জায়গা কম লাগে, ফন্ট স্বাভাবিক থাকে। */}
              <div className="flex flex-wrap gap-2">
                {group.rows.map((row) => {
                  const name = row.className || "-";
                  const tip =
                    row.male > 0 && row.female > 0
                      ? `${name} · ${t.boys} ${n(row.male)} · ${t.girls} ${n(row.female)}`
                      : name;
                  return (
                    <Link
                      key={row.classId}
                      to={listUrl(row)}
                      title={tip}
                      className="group inline-flex max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-white py-1 pe-1 ps-3 transition hover:border-indigo-300 hover:bg-indigo-50/60 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30"
                    >
                      <span className="min-w-0 truncate text-sm text-slate-700 group-hover:text-indigo-700 dark:text-slate-300 dark:group-hover:text-indigo-300">
                        {name}
                      </span>
                      <span className="shrink-0 rounded-md bg-indigo-50 px-2 py-0.5 text-sm font-semibold tabular-nums text-indigo-700 group-hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-300">
                        {n(row.total)}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
