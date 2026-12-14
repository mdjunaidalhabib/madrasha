import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { AlertCircle, Loader2, Printer, Search, SearchX } from "lucide-react";
import { formatDate, localizeDigits, useIsMadrasa, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { getSubjectResult } from "@madrasha/shared-ui/src/utils/subjectResult";
import {
  getPublicResultClasses,
  searchPublicResult,
  type PublicResult,
  type PublicResultDivision,
} from "../../services/publicWebsiteApi";
import { accentStrong, accentText, pickTextOn, withAlpha } from "./colorUtils";
import { resolveTheme } from "./themes";
import { resultsText } from "./results.text";
import "./ResultLookupPage.css";

/**
 * Public website ফলাফল: বিভাগ + শ্রেণি dropdowns and a registration number;
 * submit shows the student's marksheet, or a clear "not found" message.
 */
export default function ResultLookupPage({ data, slug }: { data: any; slug: string }) {
  const t = useText(resultsText);
  const lang = useLang();
  const isMadrasa = useIsMadrasa();
  const n = (value: unknown) => localizeDigits(String(value), lang);
  const num = (value: number | null | undefined) =>
    value == null || !Number.isFinite(Number(value))
      ? "—"
      : n(Number.isInteger(Number(value)) ? Number(value) : Number(value).toFixed(2).replace(/\.?0+$/, ""));

  const settings = data?.settings || {};
  const madrasa = data?.madrasa || {};
  const theme = resolveTheme(settings.theme_key);
  const themeColor = settings.theme_color || "#2563eb";
  const accent = useMemo(() => accentStrong(themeColor), [themeColor]);
  const accentLabel = useMemo(() => accentText(themeColor), [themeColor]);
  const onAccent = useMemo(() => pickTextOn(accent), [accent]);

  const [divisions, setDivisions] = useState<PublicResultDivision[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [divisionId, setDivisionId] = useState("");
  const [classId, setClassId] = useState("");
  const [regNo, setRegNo] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<{ title?: string; body: string } | null>(null);
  const [result, setResult] = useState<PublicResult | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    getPublicResultClasses(slug)
      .then((list) => {
        setDivisions(list);
        // Only one বিভাগ: select it so the visitor goes straight to শ্রেণি.
        if (list.length === 1) setDivisionId(String(list[0].id));
      })
      .catch((err) => setLoadError(err?.response?.data?.message || t.loadFailed));
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const classes = divisions?.find((d) => String(d.id) === divisionId)?.classes ?? [];

  const search = async (resultMasterId?: number) => {
    if (!classId || !regNo.trim()) {
      setError({ body: t.required });
      return;
    }
    setSearching(true);
    setError(null);
    try {
      const found = await searchPublicResult(slug, {
        class_id: Number(classId),
        registration_no: regNo.trim(),
        result_master_id: resultMasterId,
      });
      setResult(found);
      requestAnimationFrame(() => sheetRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (err: any) {
      setResult(null);
      const status = err?.response?.status;
      setError(
        status === 404
          ? { title: t.notFoundTitle, body: t.notFound }
          : { body: err?.response?.data?.message || t.loadFailed },
      );
    } finally {
      setSearching(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void search();
  };

  const vars = {
    "--rs-accent": accent,
    "--rs-accent-label": accentLabel,
    "--rs-on-accent": onAccent,
    "--rs-tint": withAlpha(accent, 0.08),
  } as CSSProperties;

  return (
    <section className="rs-page px-4 py-10 md:py-14" style={vars}>
      <div className="mx-auto max-w-3xl">
        {/* ---------- Search form ---------- */}
        <form onSubmit={submit} noValidate className={`rs-form ${theme.card}`}>
          <h1 className="text-2xl font-extrabold text-slate-900 md:text-3xl">{t.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{t.subtitle}</p>

          {loadError ? (
            <p className="rs-message rs-message--error mt-6"><AlertCircle size={20} /> {loadError}</p>
          ) : divisions && divisions.length === 0 ? (
            <p className="rs-message mt-6"><AlertCircle size={20} /> {t.noResults}</p>
          ) : (
            <>
              <div className="mt-6 grid gap-4 md:grid-cols-3">
                <label className="rs-field">
                  <span>{t.division}</span>
                  <select
                    value={divisionId}
                    disabled={!divisions}
                    onChange={(e) => {
                      setDivisionId(e.target.value);
                      setClassId("");
                      setError(null);
                    }}
                    className={theme.button}
                  >
                    <option value="">{divisions ? t.choose : "..."}</option>
                    {divisions?.map((d) => (
                      <option key={d.id} value={d.id}>{d.name || t.otherDivision}</option>
                    ))}
                  </select>
                </label>
                <label className="rs-field">
                  <span>{t.class}</span>
                  <select
                    value={classId}
                    disabled={!divisionId}
                    onChange={(e) => {
                      setClassId(e.target.value);
                      setError(null);
                    }}
                    className={theme.button}
                  >
                    <option value="">{divisionId ? t.choose : t.chooseDivisionFirst}</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </label>
                <label className="rs-field">
                  <span>{t.regNo}</span>
                  <input
                    value={regNo}
                    onChange={(e) => {
                      setRegNo(e.target.value.replace(/[^0-9০-৯]/g, "").slice(0, 9));
                      setError(null);
                    }}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={t.regPlaceholder}
                    className={theme.button}
                  />
                </label>
              </div>

              <button type="submit" disabled={searching || !divisions} className={`rs-submit ${theme.button}`}>
                {searching ? <Loader2 size={18} className="animate-spin" /> : <Search size={18} />}
                {searching ? t.searching : t.submit}
              </button>

              {error && (
                <div role="alert" className={`rs-message ${error.title ? "rs-message--notfound" : "rs-message--error"} mt-5`}>
                  {error.title ? <SearchX size={22} /> : <AlertCircle size={20} />}
                  <div>
                    {error.title && <p className="font-bold">{error.title}</p>}
                    <p>{error.body}</p>
                  </div>
                </div>
              )}
            </>
          )}
        </form>

        {/* ---------- Marksheet ---------- */}
        {result && (
          <div ref={sheetRef} className="mt-8 scroll-mt-28">
            <div className="rs-toolbar">
              {result.exams.length > 1 ? (
                <label className="flex items-center gap-2 text-sm font-semibold text-slate-600">
                  {t.exam}:
                  <select
                    value={result.resultMasterId}
                    onChange={(e) => void search(Number(e.target.value))}
                    className={`rs-exam-select ${theme.button}`}
                  >
                    {result.exams.map((exam) => (
                      <option key={exam.resultMasterId} value={exam.resultMasterId}>
                        {exam.examName} - {n(exam.examYear)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : <span />}
              <button type="button" onClick={() => window.print()} className={`rs-print ${theme.button}`}>
                <Printer size={16} /> {t.print}
              </button>
            </div>
            <Marksheet result={result} madrasa={madrasa} isMadrasa={isMadrasa} n={n} num={num} />
          </div>
        )}
      </div>
    </section>
  );
}

function Marksheet({
  result,
  madrasa,
  isMadrasa,
  n,
  num,
}: {
  result: PublicResult;
  madrasa: { name?: string; address?: string; logo_url?: string | null };
  isMadrasa: boolean;
  n: (value: unknown) => string;
  num: (value: number | null | undefined) => string;
}) {
  const t = useText(resultsText);
  const lang = useLang();
  const status = result.status || "PASS";
  const absentAll = status === "ABSENT";
  const fullTotal = result.subjects.every((s) => s.fullMarks != null)
    ? result.subjects.reduce((sum, s) => sum + Number(s.fullMarks || 0), 0)
    : 0;

  const summary: Array<[string, string]> = [
    [t.total, absentAll ? "—" : `${num(result.total)}${fullTotal ? ` / ${n(fullTotal)}` : ""}`],
    [t.average, absentAll ? "—" : num(result.average)],
  ];
  if (isMadrasa) summary.push([t.resultDivision, result.madrasaGrade || "—"]);
  if (result.gpa != null) summary.push([t.gpa, num(result.gpa)]);
  summary.push([t.grade, result.generalGrade || "—"]);
  if ((result.placeNo ?? result.rankNo) != null) summary.push([t.place, n(result.placeNo ?? result.rankNo)]);

  return (
    <article className="rs-sheet" lang={lang}>
      <header className="rs-sheet__head">
        {madrasa.logo_url && <img src={madrasa.logo_url} alt="" className="rs-sheet__logo" />}
        <h2>{madrasa.name}</h2>
        {madrasa.address && <p className="rs-sheet__address">{madrasa.address}</p>}
        <p className="rs-sheet__badge">{t.marksheet}</p>
        <p className="rs-sheet__exam">{result.examName} - {n(result.examYear)}</p>
      </header>

      <dl className="rs-info">
        <div><dt>{t.studentName}</dt><dd>{result.studentName}</dd></div>
        <div><dt>{t.fatherName}</dt><dd>{result.fatherName || "—"}</dd></div>
        <div><dt>{t.class}</dt><dd>{result.className}</dd></div>
        <div><dt>{t.regNo}</dt><dd>{result.registrationNo != null ? n(result.registrationNo) : "—"}</dd></div>
        <div><dt>{t.roll}</dt><dd>{result.roll != null ? n(result.roll) : "—"}</dd></div>
        {result.publishedAt && (
          <div><dt>{t.published}</dt><dd>{formatDate(result.publishedAt, lang, { day: "numeric", month: "long", year: "numeric" })}</dd></div>
        )}
      </dl>

      <div className="overflow-x-auto">
        <table className="rs-table">
          <thead>
            <tr>
              <th className="w-14">{t.serial}</th>
              <th className="text-start">{t.subject}</th>
              <th>{t.fullMarks}</th>
              <th>{t.obtained}</th>
              <th>{t.remark}</th>
            </tr>
          </thead>
          <tbody>
            {result.subjects.map((subject, index) => {
              const outcome = getSubjectResult({ mark: subject.mark, is_absent: subject.isAbsent, pass_mark: subject.passMark });
              return (
                <tr key={subject.bookId ?? index} className={outcome === "fail" ? "is-fail" : outcome === "absent" ? "is-absent" : ""}>
                  <td>{n(index + 1)}</td>
                  <td className="text-start">{subject.subjectName}</td>
                  <td>{subject.fullMarks != null ? n(subject.fullMarks) : "—"}</td>
                  <td className="font-bold">{subject.isAbsent ? "—" : num(subject.mark)}</td>
                  <td>{outcome === "fail" ? t.fail : outcome === "absent" ? t.absent : outcome === "pass" ? t.pass : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="rs-summary">
        {summary.map(([label, value]) => (
          <div key={label}><span>{label}</span><b>{value}</b></div>
        ))}
        <div className={`rs-summary__status is-${status.toLowerCase()}`}>
          <span>{t.result}</span>
          <b>{t[`status${status}` as "statusPASS"]}</b>
        </div>
      </div>
    </article>
  );
}
