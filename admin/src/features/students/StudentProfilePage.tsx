import { useCallback, useEffect, useRef, useState } from "react";
import { Check, GraduationCap, Info, Pencil, Save, UserRound, X } from "lucide-react";
import { useText, getText, useLang, commonText, localizeDigits, formatDate } from "@madrasha/shared-ui/src/i18n";
import { studentProfilePageText } from "./StudentProfilePage.text";
import { profile360Text } from "./StudentProfile360.text";
import { useNavigate } from "react-router-dom";
import { useUnsavedChangesGuard } from "@madrasha/shared-ui/src/navigation/unsavedChanges";
import { studentPath, useStudentRoute } from "./studentRoute";
import api, { cachedGet } from "../../services/api";

import ImageUploadProfile from "../../components/studentProfile/ImageUploadProfile";
import StudentInfoProfile from "../../components/studentProfile/StudentInfoProfile";
import ParentInfoProfile from "../../components/studentProfile/ParentInfoProfile";
import AlternateGuardianInfoProfile from "../../components/studentProfile/AlternateGuardianInfoProfile";
import AddressInfoProfile from "../../components/studentProfile/AddressInfoProfile";
import StudentQuickNav from "./StudentQuickNav";
import "../../components/studentProfile/studentEdit.css";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import StudentProfileSkeleton from "../../components/studentProfile/StudentProfileSkeleton";
import { studentProfilePageClass } from "../../components/studentProfile/profileStyles";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { STUDENT_STATUS_BADGE_CLASS, studentStatus, studentStatusLabel } from "../../utils/studentStatus";

const deepCopy = (data: any) => JSON.parse(JSON.stringify(data));
const saveButtonClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500";

// StudentInfoProfile-এর ভেতরে dob থেকে age এবং division/class ফিল্ড
// অটো-নরমালাইজ করার useEffect আছে — সেগুলো user edit না, কিন্তু student
// state-কে original থেকে আলাদা করে দেয় বলে Update বাটন সবসময় active
// দেখাত। fetch করার সময়েই একই নরমালাইজেশন করে student ও original দুটোকেই
// সমান রাখা হচ্ছে, যাতে শুধু আসল edit হলেই isChanged() true হয়।
const computeAge = (dob: any) => {
  if (!dob) return undefined;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return undefined;
  const today = new Date();
  let age = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) age--;
  return age;
};

const normalizeStudent = (raw: any) => {
  if (!raw) return raw;
  return {
    ...raw,
    division_id: raw.division_id || raw.academicDivision,
    class_id: raw.class_id || raw.currentClass,
    previous_class_id: raw.previous_class_id || raw.previousClass,
    age: raw.dob ? computeAge(raw.dob) : raw.age,
  };
};

const StudentProfilePage = () => {
  const t = useText(studentProfilePageText);
  const c = useText(commonText);
  const px = useText(profile360Text);
  const lang = useLang();
  const { id, resolved } = useStudentRoute();
  const navigate = useNavigate();

  const [student, setStudent] = useState<any>(null);
  const [original, setOriginal] = useState<any>(null);

  // এই পেজটা শুধু এডিট পেজ হিসেবেই কাজ করে — টগল করে রিড-মোডে যাওয়ার দরকার নেই।
  const isEditMode = true;
  const [editableField, setEditableField] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadedId, setLoadedId] = useState<string>();
  const fetchSequence = useRef(0);
  const [saving, setSaving] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [student?.image]);
  const fetchStudent = useCallback(async () => {
    const sequence = ++fetchSequence.current;
    if (!id) {
      setLoading(false);
      setStudent(null);
      return;
    }

    try {
      setLoading(true);

      const res = await cachedGet(`/students/${id}`);
      if (sequence !== fetchSequence.current) return;
      const data = normalizeStudent(res.data.data);

      setStudent(deepCopy(data));
      setOriginal(deepCopy(data));
    } catch (err) {
      if (sequence !== fetchSequence.current) return;
      setStudent(null);
      logger.error("FETCH STUDENT ERROR:", err);
      useToastStore.getState().show(getText(studentProfilePageText).loadFailed, "error");
    } finally {
      if (sequence === fetchSequence.current) {
        setLoadedId(id);
        setLoading(false);
      }
    }
  }, [id]);

  useEffect(() => {
    fetchStudent();
    return () => { fetchSequence.current++; };
  }, [fetchStudent]);

  const handleChange = (e: any) => {
    const { name, value } = e.target;

    setStudent((prev: any) => ({
      ...prev,
      [name]: name === "gender" ? (value === "" ? null : Number(value)) : value,
    }));
  };

  const getChangedData = () => {
    const changed: any = {};

    if (!student || !original) return changed;

    for (const key in student) {
      if (JSON.stringify(student[key]) !== JSON.stringify(original[key])) {
        changed[key] = student[key];
      }
    }

    return changed;
  };

  const isChanged = () => Object.keys(getChangedData()).length > 0;
  useUnsavedChangesGuard(Boolean(id && loadedId === id && isChanged()));

  const handleUpdate = async () => {
    if (!isChanged()) return;

    const changed = getChangedData();

    // Registration no and roll are shown read-only in the header card.
    delete changed.registration_no;
    delete changed.roll;

    try {
      setSaving(true);

      await api.put(`/students/${id}`, changed);

      await fetchStudent();

      setEditableField(null);

      useToastStore.getState().show(getText(studentProfilePageText).updated, "success");
    } catch (error) {
      logger.error("UPDATE ERROR:", error);
      useToastStore.getState().show((error as any)?.response?.data?.message || getText(studentProfilePageText).updateFailed, "error");
    } finally {
      setSaving(false);
    }
  };

  // লোডিং অবস্থাতেও কুইক নেভ দেখানো হয় — এক প্রোফাইল থেকে আরেকটায় গেলে
  // সার্চ বক্সটা যেন হঠাৎ উধাও হয়ে না যায়। `student` তখনও আগের রেকর্ড ধরে
  // রাখে, তাই সেশন স্কোপ ঠিক থাকে।
  const quickNav = id ? (
    <StudentQuickNav
      currentId={id}
      sessionId={student ? student.session_id ?? null : undefined}
      pathSuffix="/edit"
    />
  ) : null;

  if (!resolved || loading || (id && loadedId !== id)) return <StudentProfileSkeleton edit />;
  if (!student) return <p className="p-6">{t.notFound}</p>;
  const status = studentStatus(student.is_active);
  const displayName = lang === "en" ? student.name_en || student.name_bn : student.name_bn || student.name_en;

  return (
    <div className={`${studentProfilePageClass} student-edit-page`}>
      {quickNav}

      {/* প্রোফাইল হেডারের মতো কার্ড: রেজিস্ট্রেশন নং, রোল ইত্যাদি এডিট করা যায় না - শুধু দেখানো */}
      <header className="relative mb-6 mt-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="absolute inset-y-0 start-0 w-1 rounded-s-2xl bg-teal-600" />
        <div className="grid items-center gap-5 lg:grid-cols-2 lg:gap-8">
          <div className="flex items-start gap-4">
            <div className="flex h-24 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-teal-50 text-teal-600 dark:border-slate-700 dark:bg-teal-950/40 dark:text-teal-400">
              {student.image && !imageFailed
                ? <img src={student.image} alt={displayName || t.title} onError={() => setImageFailed(true)} className="h-full w-full object-cover" />
                : <UserRound size={32} strokeWidth={1.4} aria-hidden="true" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="mb-1 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                <Pencil size={12} aria-hidden="true" />{t.editTitle}
              </p>
              <h1 className="break-words text-xl font-bold leading-snug text-slate-900 sm:text-2xl dark:text-slate-50">{displayName || t.title}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                {student.current_class && <span className="inline-flex items-center gap-1.5"><GraduationCap size={14} aria-hidden="true" />{student.current_class}</span>}
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STUDENT_STATUS_BADGE_CLASS[status]}`}>
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />{studentStatusLabel(student.is_active)}
                </span>
              </div>
            </div>
          </div>

          <div className="min-w-0 space-y-4 border-t border-slate-100 pt-4 lg:border-s lg:border-t-0 lg:ps-6 lg:pt-0 dark:border-slate-800">
            <dl className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-4 lg:grid-cols-4">
              {[
                { label: px.registration, value: student.registration_no != null && student.registration_no !== "" ? localizeDigits(student.registration_no, lang) : "—" },
                { label: px.roll, value: student.roll != null && student.roll !== "" ? localizeDigits(student.roll, lang) : "—" },
                { label: px.session, value: original?.academic_year || "—" },
                { label: px.admissionDate, value: original?.admission_date ? formatDate(original.admission_date, lang) : "—" },
              ].map((item) => (
                <div key={item.label} className="min-w-0">
                  <dt className="mb-1 text-xs text-slate-500 dark:text-slate-400">{item.label}</dt>
                  <dd className="break-words text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">{item.value}</dd>
                </div>
              ))}
            </dl>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => navigate(studentPath(student))} disabled={saving} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800">
                <X size={16} aria-hidden="true" />{c.cancel}
              </button>
              <button onClick={handleUpdate} disabled={!isChanged() || saving} className={saveButtonClass}>
                <Save size={16} aria-hidden="true" />
                {saving ? c.saving : c.update}
              </button>
            </div>
          </div>
        </div>
        <p className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm font-medium leading-5 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
          <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t.editHint}
        </p>
      </header>

      <ImageUploadProfile student={student} setStudent={setStudent} isEditMode={isEditMode} />

      <StudentInfoProfile
        student={student}
        handleChange={handleChange}
        setStudent={setStudent}
        editableField={editableField}
        setEditableField={setEditableField}
        isEditMode={isEditMode}
      />

      <ParentInfoProfile
        student={student}
        handleChange={handleChange}
        editableField={editableField}
        setEditableField={setEditableField}
        isEditMode={isEditMode}
      />

      <AlternateGuardianInfoProfile
        student={student}
        handleChange={handleChange}
        editableField={editableField}
        setEditableField={setEditableField}
        isEditMode={isEditMode}
      />

      <AddressInfoProfile
        student={student}
        handleChange={handleChange}
        editableField={editableField}
        setEditableField={setEditableField}
        isEditMode={isEditMode}
      />

      <div className={`${isChanged() ? "sticky bottom-3" : ""} z-20 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg shadow-slate-900/5 backdrop-blur sm:p-4 dark:border-slate-700 dark:bg-slate-900/95`}>
        <p className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400" role="status">
          {isChanged() ? <span className="h-2 w-2 rounded-full bg-amber-500" /> : <Check size={16} className="text-teal-600" aria-hidden="true" />}
          {isChanged() ? t.unsavedChanges : t.noChanges}
        </p>
        <div className="flex w-full items-center justify-end gap-3 sm:w-auto">
          {isChanged() && <button disabled={saving} onClick={() => { setStudent(deepCopy(original)); setEditableField(null); }} className="min-h-11 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800">{t.resetChanges}</button>}
          <button onClick={handleUpdate} disabled={!isChanged() || saving} className={saveButtonClass}><Save size={16} aria-hidden="true" />{saving ? c.saving : c.update}</button>
        </div>
      </div>

    </div>
  );
};

export default StudentProfilePage;
