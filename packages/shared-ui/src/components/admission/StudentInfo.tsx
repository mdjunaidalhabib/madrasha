import type { AdmissionFormData, AdmissionFormErrors } from "./types";
import { useEffect, useState } from "react";
import CustomDatePicker from "@madrasha/shared-ui/src/components/ui/CustomDatePicker";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { useText, useIsMadrasa, commonText, useLang, LOCALE_MAP } from "@madrasha/shared-ui/src/i18n";
import { admissionText } from "./admission.text";
import ScriptInput from "@madrasha/shared-ui/src/components/ui/ScriptInput";
import NumericInput from "@madrasha/shared-ui/src/components/ui/NumericInput";
import { useAllClassGroups, usePreviousDivision } from "./useAllClassGroups";
import { pickSessionForDivision } from "../../utils/sessionScope";

export interface StudentInfoProps {
  loadData: (path: string, options?: { signal: AbortSignal }) => Promise<any>;
  formData: AdmissionFormData;
  setFormData: React.Dispatch<React.SetStateAction<AdmissionFormData>>;
  errors: AdmissionFormErrors;
  setErrors: React.Dispatch<React.SetStateAction<AdmissionFormErrors>>;
  /** true once the NID lookup has matched an existing student - see AdmissionPage's
   * previousStudent state. Purely a read-only indicator, never manually set. */
  isReturning?: boolean;
  /** Staff-side forms may pick between the current session and an upcoming
   * admission-open one (e.g. a late admission into 2026 while 2027
   * admissions are open). The public website never offers the choice -
   * applicants always go into the admission session. */
  allowSessionChoice?: boolean;
}

interface Division {
  division_id: number;
  division_name_bn: string;
}

interface ClassItem {
  class_id: number;
  class_name_bn: string;
}

interface SessionItem {
  id: number;
  name: string;
  isActive: boolean;
  isAdmissionOpen?: boolean;
  /** বিভাগ the session covers; empty = সকল বিভাগ. */
  divisionIds?: number[];
}

const StudentInfo: React.FC<StudentInfoProps> = ({
  formData,
  setFormData,
  errors,
  setErrors,
  isReturning,
  loadData,
  allowSessionChoice = false,
}) => {
  const t = useText(admissionText);
  const c = useText(commonText);
  const lang = useLang();
  const isMadrasa = useIsMadrasa();
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(false);
  // পূর্বের শ্রেণি: সব বিভাগের শ্রেণি (প্রথম শ্রেণিতে ভর্তির আগের শ্রেণি অন্য বিভাগের)।
  const { groups: allClassGroups, loading: loadingAllClasses } = useAllClassGroups(loadData, divisions);
  const prevDivision = usePreviousDivision(allClassGroups, formData.previousClass);
  const [sessions, setSessions] = useState<SessionItem[]>([]);

  const inputClass = (field: keyof AdmissionFormData) =>
    `border rounded-lg px-3 py-2 outline-none focus:ring-2 dark:bg-slate-800 dark:text-slate-100 ${
      errors[field]
        ? "border-red-500 focus:ring-red-500"
        : "border-gray-300 focus:ring-green-500 dark:border-slate-700"
    }`;

  const ErrorText = ({ field }: { field: keyof AdmissionFormData }) =>
    errors[field] ? <p className="text-red-500 text-xs mt-1 dark:text-red-400">{errors[field]}</p> : null;

  const clearError = (field: keyof AdmissionFormData) => {
    setErrors((prev) => {
      const updated = { ...prev };
      delete updated[field];
      return updated;
    });
  };

  const extractData = (res: any) => res?.data?.data || res?.data?.result || res?.data || [];

  const calculateAge = (dob: string) => {
    const birthDate = new Date(dob + "T00:00:00");
    const today = new Date();

    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();

    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }

    return age;
  };

  const isValidDate = (date: string) => {
    const d = new Date(date);
    return !isNaN(d.getTime());
  };

  const formatAdmissionDate = (date: string) => {
    if (!date) return "";
    return new Date(date).toLocaleDateString(lang === "en" ? "en-GB" : LOCALE_MAP[lang], {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    const field = name as keyof AdmissionFormData;

    setFormData((prev) => {
      const updated = {
        ...prev,
        [name]: name === "gender" ? (value === "" ? null : Number(value)) : value,
      };

      if (name === "academicDivision") {
        updated.currentClass = "";
      }

      if (name === "academicDivision" || name === "currentClass" || name === "academicYear") {
        updated.roll = "";
      }

      return updated;
    });

    clearError(field);

    if (name === "academicDivision") {
      setClasses([]);
      clearError("currentClass");
    }
  };

  useEffect(() => {
    const fetchDivisions = async () => {
      try {
        const res = await loadData("/madrasa-divisions");
        const data = extractData(res);
        setDivisions(Array.isArray(data) ? data : []);
      } catch (err) {
        logger.error("Division load error:", err);
        setDivisions([]);
      }
    };

    fetchDivisions();
  }, [loadData]);

  useEffect(() => {
    const fetchSessions = async () => {
      try {
        const res = await loadData("/sessions?for_admission=true");
        const data = extractData(res);
        const list: SessionItem[] = Array.isArray(data) ? data : [];
        setSessions(list);
      } catch (err) {
        logger.error("Session load error:", err);
        setSessions([]);
      }
    };

    fetchSessions();
  }, [loadData]);

  useEffect(() => {
    if (!formData.academicDivision) {
      setClasses([]);
      return;
    }

    const controller = new AbortController();

    const fetchClasses = async () => {
      try {
        setLoadingClasses(true);

        const res = await loadData(`/madrasa-classes?division_id=${formData.academicDivision}`, {
          signal: controller.signal,
        });

        const data = extractData(res);
        setClasses(Array.isArray(data) ? data : []);
      } catch (err: any) {
        if (err?.name !== "CanceledError") {
          logger.error("Class load error:", err);
        }
        setClasses([]);
      } finally {
        setLoadingClasses(false);
      }
    };

    fetchClasses();

    return () => controller.abort();
  }, [formData.academicDivision, loadData]);

  const selectedDivisionId = formData.academicDivision ? Number(formData.academicDivision) : null;
  // বিভাগের নিজস্ব সেশন আগে, না থাকলে সাধারণ (সকল বিভাগ) সেশন —
  // চলতি আর ভর্তি-চালু সেশন দুটোর জন্যই একই fallback নিয়ম।
  const pickForDivision = (match: (s: SessionItem) => boolean) =>
    pickSessionForDivision(sessions, selectedDivisionId, match);
  const currentSession = selectedDivisionId ? pickForDivision((s) => s.isActive) : undefined;
  const admissionSession = selectedDivisionId
    ? pickForDivision((s) => Boolean(s.isAdmissionOpen) && !s.isActive)
    : undefined;
  const sessionChoices =
    allowSessionChoice && currentSession && admissionSession ? [admissionSession, currentSession] : [];

  // শিক্ষাবর্ষ স্বয়ংক্রিয়: আগামী সেশনে ভর্তি চালু থাকলে সেটা, নাহলে চলতি
  // সেশন। বিভাগ বা সেশন তালিকা বদলালে আবার ডিফল্টে ফেরে; অ্যাডমিন চাইলে
  // নিচের টগল দিয়ে চলতি সেশন বেছে নিতে পারেন।
  useEffect(() => {
    if (!selectedDivisionId) {
      if (formData.academicYear) setFormData((prev) => ({ ...prev, academicYear: "" }));
      return;
    }
    if (!sessions.length) return;

    const target = admissionSession || currentSession;
    const nextValue = target ? target.name : "";
    if (formData.academicYear !== nextValue) {
      setFormData((prev) => ({ ...prev, academicYear: nextValue }));
    }
    if (nextValue) {
      setErrors((prev) => {
        if (!prev.academicYear) return prev;
        const updated = { ...prev };
        delete updated.academicYear;
        return updated;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDivisionId, sessions]);

  return (
    <div className="bg-white shadow-lg p-6 rounded-xl border border-gray-200 dark:bg-slate-900 dark:border-slate-700">
      <h2 className="text-xl font-semibold mb-6 text-gray-700 border-b pb-3 dark:text-slate-100 dark:border-slate-700">{t.studentInfo}</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="flex flex-col">
          <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">
            {t.studentNameBn} <span className="text-red-500 dark:text-red-400">*</span>
          </label>
          <ScriptInput
            scriptLang="bn"
            name="name"
            value={formData.name || ""}
            onChange={handleChange}
            className={inputClass("name")}
          />
          <ErrorText field="name" />
        </div>

        {isMadrasa && (
        <div className="flex flex-col">
          <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.studentNameAr}</label>
          <ScriptInput
            scriptLang="ar"
            name="arabicName"
            value={formData.arabicName || ""}
            onChange={handleChange}
            placeholder="اسم الطالب"
            className={inputClass("arabicName")}
          />
        </div>
        )}

        <div className="flex flex-col">
          <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.studentNameEn}</label>
          <ScriptInput
            scriptLang="en"
            name="nameEn"
            value={formData.nameEn || ""}
            onChange={handleChange}
            placeholder="Student's Name"
            className={inputClass("nameEn")}
          />
        </div>

        <div className="flex flex-col">
          <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.nidOrBirthReg}</label>
          <NumericInput
            name="nid"
            value={formData.nid || ""}
            onChange={handleChange}
            className={inputClass("nid")}
          />
        </div>


        <div className="flex flex-col">
          <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.gender}</label>
          <select
            name="gender"
            value={formData.gender ?? ""}
            onChange={handleChange}
            className={inputClass("gender")}
          >
            <option value="">{c.select}</option>
            <option value={1}>{t.male}</option>
            <option value={2}>{t.female}</option>
          </select>
        </div>

        <div className="flex flex-col">
          <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">
            {t.division} <span className="text-red-500 dark:text-red-400">*</span>
          </label>

          <select
            name="academicDivision"
            value={formData.academicDivision || ""}
            onChange={handleChange}
            className={inputClass("academicDivision")}
          >
            <option value="">{c.select}</option>
            {divisions.map((d) => (
              <option key={d.division_id} value={d.division_id}>
                {d.division_name_bn}
              </option>
            ))}
          </select>

          <ErrorText field="academicDivision" />
        </div>

        <div className="flex flex-col">
          <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">
            {t.currentClass} <span className="text-red-500 dark:text-red-400">*</span>
          </label>
          <select
            name="currentClass"
            value={formData.currentClass || ""}
            onChange={handleChange}
            disabled={!classes.length || loadingClasses}
            className={inputClass("currentClass")}
          >
            <option value="">{loadingClasses ? c.loading : c.select}</option>
            {classes.map((c) => (
              <option key={c.class_id} value={c.class_id}>
                {c.class_name_bn}
              </option>
            ))}
          </select>
          <ErrorText field="currentClass" />
        </div>

        <div className="flex flex-col">
          <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.previousDivision}</label>
          <select
            value={prevDivision.divisionId}
            onChange={(e) => {
              prevDivision.setDivisionId(e.target.value);
              setFormData((prev) => ({ ...prev, previousClass: "" }));
            }}
            disabled={!allClassGroups.length || loadingAllClasses}
            className={inputClass("previousClass")}
          >
            <option value="">{loadingAllClasses ? c.loading : c.select}</option>
            {allClassGroups.map((g) => (
              <option key={g.division.division_id} value={g.division.division_id}>
                {g.division.division_name_bn}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col">
          <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.previousClass}</label>
          <select
            name="previousClass"
            value={formData.previousClass || ""}
            onChange={handleChange}
            disabled={!prevDivision.classes.length || loadingAllClasses}
            className={inputClass("previousClass")}
          >
            <option value="">{loadingAllClasses ? c.loading : c.select}</option>
            {prevDivision.classes.map((cls) => (
              <option key={cls.class_id} value={cls.class_id}>
                {cls.class_name_bn}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col">
          <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.previousInstitution}</label>
          <input
            name="previousInstitution"
            value={formData.previousInstitution || ""}
            onChange={handleChange}
            placeholder={t.previousInstitutionPlaceholder}
            className={inputClass("previousInstitution")}
          />
        </div>

        <div className="flex flex-col">
          <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.previousResult}</label>
          <input
            name="previousResult"
            value={formData.previousResult || ""}
            onChange={handleChange}
            placeholder={isMadrasa ? t.previousResultPlaceholder : t.previousResultPlaceholderGeneric}
            className={inputClass("previousResult")}
          />
        </div>

        <div>
          <CustomDatePicker
            label={t.dob}
            value={formData.dob || ""}
            onChange={(date) => {
              setFormData((prev) => ({
                ...prev,
                dob: date,
                age: isValidDate(date) ? calculateAge(date) : null,
              }));

              clearError("dob");
            }}
          />
        </div>

        <div className="flex flex-col">
          <label className="text-sm font-medium text-gray-600 mb-1 dark:text-slate-400">{t.age}</label>
          <input
            name="age"
            value={formData.age || ""}
            readOnly
            className="border rounded-lg px-3 py-2 bg-gray-100 text-gray-500 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"
          />
        </div>

        {/* শিক্ষাবর্ষ — চলতি বা ভর্তি-চালু সেশন থেকে স্বয়ংক্রিয়; দুটোই থাকলে স্টাফ টগলে বাছতে পারেন */}
        <div className="flex flex-col">
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="text-sm font-medium text-gray-600 dark:text-slate-400">{t.session}</label>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
              {t.auto}
            </span>
          </div>
          {sessionChoices.length ? (
            <div
              role="radiogroup"
              aria-label={t.session}
              className={`grid grid-cols-2 gap-1 rounded-lg border p-1 ${
                errors.academicYear ? "border-red-500" : "border-gray-300 dark:border-slate-700"
              } bg-gray-50 dark:bg-slate-800/60`}
            >
              {sessionChoices.map((session) => {
                const selected = formData.academicYear === session.name;
                const upcoming = !session.isActive;
                return (
                  <button
                    key={session.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      if (selected) return;
                      setFormData((prev) => ({ ...prev, academicYear: session.name, roll: "" }));
                      clearError("academicYear");
                    }}
                    className={`flex flex-col items-center justify-center rounded-md px-2 py-1 leading-tight transition ${
                      selected
                        ? upcoming
                          ? "bg-violet-600 text-white shadow-sm"
                          : "bg-emerald-600 text-white shadow-sm"
                        : "text-gray-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-900"
                    }`}
                  >
                    <span className="text-sm font-semibold">{session.name}</span>
                    <span className={`text-[10px] ${selected ? "text-white/85" : "text-gray-400 dark:text-slate-500"}`}>
                      {upcoming ? t.upcomingSession : t.currentSessionShort}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <input
              type="text"
              value={formData.academicYear || ""}
              placeholder={selectedDivisionId ? t.noActiveSession : t.selectDivisionFirst}
              readOnly
              aria-readonly="true"
              className={`${inputClass("academicYear")} cursor-not-allowed bg-gray-100 text-gray-700 dark:bg-slate-800 dark:text-slate-300`}
            />
          )}
          {admissionSession && formData.academicYear === admissionSession.name && (
            <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-violet-700 dark:text-violet-300">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-500" />
              {t.admissionSessionHint(admissionSession.name)}
            </p>
          )}
          <ErrorText field="academicYear" />
        </div>

        <div className="flex flex-col">
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="text-sm font-medium text-gray-600 dark:text-slate-400">{t.admissionType}</label>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
              {t.auto}
            </span>
          </div>
          <input
            type="text"
            value={isReturning ? t.readmission : t.newAdmission}
            readOnly
            aria-readonly="true"
            className="border rounded-lg px-3 py-2 bg-gray-100 text-gray-700 cursor-not-allowed dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
          />
        </div>

        <div className="flex flex-col">
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="text-sm font-medium text-gray-600 dark:text-slate-400">{t.admissionDate}</label>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
              {t.auto}
            </span>
          </div>
          <input
            type="text"
            value={formatAdmissionDate(formData.admissionDate)}
            readOnly
            aria-readonly="true"
            className="border rounded-lg px-3 py-2 bg-gray-100 text-gray-700 cursor-not-allowed dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
          />
        </div>
      </div>
    </div>
  );
};

export default StudentInfo;
