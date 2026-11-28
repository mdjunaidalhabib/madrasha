import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import api, { cachedGet } from "../../services/api";
import DataExportPrintActions from "../../components/common/DataExportPrintActions";
import ColumnVisibilityMenu from "../../components/common/ColumnVisibilityMenu";
import BulkUpdateModal from "../../components/teachers/BulkUpdateModal";
import { useAuthStore } from "../../store/authStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { SkeletonTable } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { TeacherFullRecord } from "../../types/teacher";
import { filterPeopleBySearch } from "../../utils/personSearch";
import { useColumnVisibility, type ColumnOption } from "../../hooks/useColumnVisibility";
import { commonText, getText, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { orNoneText, teacherStaffColumn, teacherStaffColumnLabel, teacherStaffText } from "./teacherStaff.text";
import { UserRound } from "lucide-react";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";

type TeacherColumnKey =
  | "registration"
  | "phone"
  | "gender"
  | "designation"
  | "academicDivision"
  | "qualification"
  | "nameAr"
  | "nid"
  | "dob"
  | "age"
  | "email"
  | "department"
  | "experienceYear"
  | "experienceMonth"
  | "joiningDate"
  | "salary"
  | "fatherName"
  | "fatherNameAr"
  | "fatherNid"
  | "fatherOccupation"
  | "motherName"
  | "motherNid"
  | "motherOccupation"
  | "parentPhone"
  | "addressDivision"
  | "district"
  | "thana"
  | "village";

// এই কয়টা কলাম ডিফল্টে দেখানো হয় (আগের আচরণ অপরিবর্তিত রাখতে) — বাকি সব
// কলাম "কলাম" মেনু থেকে ব্যবহারকারী নিজের প্রয়োজন মতো চালু করে নিতে পারবে।
const DEFAULT_VISIBLE_TEACHER_COLUMNS: TeacherColumnKey[] = [
  "registration",
  "phone",
  "gender",
  "designation",
  "academicDivision",
  "addressDivision",
  "qualification",
];

const TEACHER_COLUMNS: ColumnOption<TeacherColumnKey>[] = [
  teacherStaffColumn("registration"),
  teacherStaffColumn("phone"),
  teacherStaffColumn("gender"),
  teacherStaffColumn("designation"),
  teacherStaffColumn("academicDivision"),
  teacherStaffColumn("qualification"),
  teacherStaffColumn("nameAr"),
  teacherStaffColumn("nid"),
  teacherStaffColumn("dob"),
  teacherStaffColumn("age"),
  teacherStaffColumn("email"),
  teacherStaffColumn("department"),
  teacherStaffColumn("experienceYear"),
  teacherStaffColumn("experienceMonth"),
  teacherStaffColumn("joiningDate"),
  teacherStaffColumn("salary"),
  teacherStaffColumn("fatherName"),
  teacherStaffColumn("fatherNameAr"),
  teacherStaffColumn("fatherNid"),
  teacherStaffColumn("fatherOccupation"),
  teacherStaffColumn("motherName"),
  teacherStaffColumn("motherNid"),
  teacherStaffColumn("motherOccupation"),
  teacherStaffColumn("parentPhone"),
  teacherStaffColumn("addressDivision"),
  teacherStaffColumn("district"),
  teacherStaffColumn("thana"),
  teacherStaffColumn("village"),
];
const TEACHER_COLUMN_KEYS = TEACHER_COLUMNS.map((c) => c.key);

const orNone = orNoneText;

type Division = {
  division_id: number | string;
  division_name_bn: string;
};

type Teacher = {
  id: number | string;
  image?: string | null;
  registration_no?: number | string;
  name_bn?: string;
  name?: string;
  phone?: string;
  gender?: number | string;
  designation?: string;
  academic_division?: number | string;
  division_id?: number | string;
  department?: number | string;
  qualification?: string;
  salary?: number | string;
  name_ar?: string | null;
  nid?: string | null;
  dob?: string | null;
  age?: number | string | null;
  email?: string | null;
  experience_year?: number | string | null;
  experience_month?: number | string | null;
  joining_date?: string | null;
  father_name?: string | null;
  father_name_ar?: string | null;
  father_nid?: string | null;
  father_occupation?: string | null;
  mother_name?: string | null;
  mother_nid?: string | null;
  mother_occupation?: string | null;
  parent_phone?: string | null;
  division?: string | null;
  district?: string | null;
  thana?: string | null;
  village?: string | null;
};

const TeacherListPage = () => {
  const navigate = useNavigate();
  const t = useText(teacherStaffText);
  const c = useText(commonText);
  const lang = useLang();
  const madrasaSlug = useAuthStore((s) => s.madrasaSlug) || "";

  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bulkUpdateOpen, setBulkUpdateOpen] = useState(false);
  const [bulkTrashBusy, setBulkTrashBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [search, setSearch] = useState("");
  const [selectedGender, setSelectedGender] = useState("");
  const [selectedAcademicDivision, setSelectedAcademicDivision] = useState("");

  const {
    visible: visibleColumns,
    order: columnOrder,
    toggle: toggleColumn,
    reset: resetColumns,
    move: moveColumn,
  } = useColumnVisibility<TeacherColumnKey>(
    `teacher-list-columns:${madrasaSlug}`,
    TEACHER_COLUMN_KEYS,
    DEFAULT_VISIBLE_TEACHER_COLUMNS,
    { version: 1, hiddenKeys: [], shownKeys: ["addressDivision"] },
  );

  const normalizeArray = (payload: any) => {
    const data =
      payload?.data?.data ||
      payload?.data?.teachers ||
      payload?.data?.result ||
      payload?.data ||
      [];

    return Array.isArray(data) ? data : [];
  };

  const loadTeachers = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const res = await cachedGet("/teachers");
      setTeachers(normalizeArray(res));
    } catch (err) {
      logger.error("LOAD TEACHERS ERROR:", err);
      setTeachers([]);
      setError(getText(teacherStaffText).loadTeachersFailed);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDivisions = useCallback(async () => {
    try {
      const res = await cachedGet("/madrasa-divisions");
      setDivisions(normalizeArray(res));
    } catch (err) {
      logger.error("DIVISION LOAD ERROR:", err);
      setDivisions([]);
    }
  }, []);

  useEffect(() => {
    loadTeachers();
    loadDivisions();
  }, [loadTeachers, loadDivisions]);

  const getGenderName = (gender?: number | string) => {
    if (Number(gender) === 1 || gender === "male") return t.male;
    if (Number(gender) === 2 || gender === "female") return t.female;
    return t.none;
  };

  const getAcademicDivisionId = (teacher: Teacher) =>
    teacher.academic_division || teacher.division_id || teacher.department || "";

  const getDivisionName = useCallback(
    (divisionId?: number | string) => {
      const division = divisions.find((item) => String(item.division_id) === String(divisionId));

      return division?.division_name_bn || divisionId || t.none;
    },
    [divisions, t],
  );

  // প্রতিটা টগল-করা কলামের প্লেইন টেক্সট মান বের করার ফাংশন — টেবিলের সেলে
  // ব্যবহার হয়, রিঅর্ডার করা ক্রম অনুযায়ী।
  const columnValueGetters: Record<TeacherColumnKey, (t: Teacher) => string> = {
    registration: (t) => orNone(t.registration_no),
    phone: (t) => orNone(t.phone),
    gender: (t) => getGenderName(t.gender),
    designation: (t) => orNone(t.designation),
    academicDivision: (t) => String(getDivisionName(getAcademicDivisionId(t))),
    qualification: (t) => orNone(t.qualification),
    nameAr: (t) => orNone(t.name_ar),
    nid: (t) => orNone(t.nid),
    dob: (t) => orNone(t.dob),
    age: (t) => orNone(t.age),
    email: (t) => orNone(t.email),
    department: (t) => orNone(t.department),
    experienceYear: (t) => orNone(t.experience_year),
    experienceMonth: (t) => orNone(t.experience_month),
    joiningDate: (t) => orNone(t.joining_date),
    salary: (t) => orNone(t.salary),
    fatherName: (t) => orNone(t.father_name),
    fatherNameAr: (t) => orNone(t.father_name_ar),
    fatherNid: (t) => orNone(t.father_nid),
    fatherOccupation: (t) => orNone(t.father_occupation),
    motherName: (t) => orNone(t.mother_name),
    motherNid: (t) => orNone(t.mother_nid),
    motherOccupation: (t) => orNone(t.mother_occupation),
    parentPhone: (t) => orNone(t.parent_phone),
    addressDivision: (t) => orNone(t.division),
    district: (t) => orNone(t.district),
    thana: (t) => orNone(t.thana),
    village: (t) => orNone(t.village),
  };

  // দৃশ্যমান কলামগুলো ব্যবহারকারীর ঠিক করা ক্রমে — টেবিলের হেডার/সেল এই ক্রমেই বসে।
  const orderedVisibleColumns = columnOrder.filter((key) => visibleColumns.has(key));
  const tableColumnWidth = (key: TeacherColumnKey) => {
    if (key === "registration") return "w-24 min-w-24 whitespace-nowrap";
    if (key === "phone" || key === "parentPhone") return "w-44 min-w-40 whitespace-nowrap";
    if (key === "gender") return "w-20 min-w-20 whitespace-nowrap";
    if (key === "designation") return "min-w-32";
    if (key === "academicDivision" || key === "addressDivision" || key === "qualification") return "min-w-36";
    return "";
  };

  const filteredTeachers = useMemo(() => {
    const searched = filterPeopleBySearch(teachers, search, (teacher) => ({
      text: [teacher.name_bn, teacher.name, teacher.designation],
      registrationNo: teacher.registration_no,
      phones: [teacher.phone, teacher.parent_phone],
    }));

    return searched.filter((teacher) => {
      const matchGender = !selectedGender || String(teacher.gender) === String(selectedGender);
      const matchAcademicDivision =
        !selectedAcademicDivision ||
        String(getAcademicDivisionId(teacher)) === String(selectedAcademicDivision);
      return matchGender && matchAcademicDivision;
    });
  }, [teachers, search, selectedGender, selectedAcademicDivision]);
  const allFilteredSelected = filteredTeachers.length > 0 && filteredTeachers.every((teacher) => selectedIds.has(String(teacher.id)));
  const toggleSelectOne = (id: number | string) => setSelectedIds((current) => {
    const next = new Set(current);
    const key = String(id);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const toggleSelectAll = () => setSelectedIds(
    allFilteredSelected ? new Set() : new Set(filteredTeachers.map((teacher) => String(teacher.id))),
  );
  const selectedTeachers = teachers.filter((teacher) => selectedIds.has(String(teacher.id)));
  const handleBulkTrash = () => {
    if (!selectedTeachers.length || bulkTrashBusy) return;
    const targets = [...selectedTeachers];
    const count = localizeDigits(targets.length, lang);
    useConfirmStore.getState().show({
      title: t.bulkTrashTeacherTitle(count),
      message: t.bulkTrashMessage,
      confirmText: t.moveToTrash,
      danger: true,
      onConfirm: async () => {
        setBulkTrashBusy(true);
        const outcomes = await Promise.allSettled(targets.map((teacher) => api.delete(`/teachers/${teacher.id}`)));
        const succeeded = new Set(targets.filter((_, index) => outcomes[index].status === "fulfilled").map((teacher) => String(teacher.id)));
        const successCount = succeeded.size;
        const failedCount = targets.length - successCount;
        setSelectedIds((current) => new Set([...current].filter((id) => !succeeded.has(id))));
        if (successCount) await loadTeachers();
        useToastStore.getState().show(
          failedCount ? t.bulkTrashPartial(localizeDigits(successCount, lang), localizeDigits(failedCount, lang)) : t.bulkTrashDone(localizeDigits(successCount, lang)),
          failedCount ? "error" : "success",
        );
        setBulkTrashBusy(false);
      },
    });
  };

  const exportTeachers = useMemo(() => {
    return filteredTeachers.map((teacher) => ({
      id: teacher.registration_no || "",
      name: teacher.name_bn || teacher.name || t.none,
      phone: teacher.phone || t.none,
      gender: getGenderName(teacher.gender),
      designation: teacher.designation || t.none,
      academicDivision: getDivisionName(getAcademicDivisionId(teacher)),
      qualification: teacher.qualification || t.none,
      salary: teacher.salary || t.none,
    }));
  }, [filteredTeachers, getDivisionName, t]);

  const exportColumns = [
    { header: t.fields.registration_no, key: "id" },
    { header: c.name, key: "name" },
    { header: t.fields.mobile, key: "phone" },
    { header: t.fields.gender, key: "gender" },
    { header: t.fields.designation, key: "designation" },
    { header: t.fields.academic_division, key: "academicDivision" },
    { header: t.fields.qualification, key: "qualification" },
    { header: t.fields.salary, key: "salary" },
  ];

  return (
    <div className="flex min-h-full flex-col bg-gray-50 p-3 dark:bg-slate-950 sm:p-4 md:p-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">{t.teacherList}</h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">{t.totalTeachers(localizeDigits(filteredTeachers.length, lang))}</p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => navigate(`/teacher_staff/teacher_admission`)}
              className="h-10 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
            >
              {t.addTeacher}
            </button>
          </div>
        </div>

        <div className="mb-4 rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:p-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <input
                type="text"
                placeholder={t.listSearchPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="col-span-full h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-[190px]"
              />

              <select
                value={selectedGender}
                onChange={(event) => setSelectedGender(event.target.value)}
                className="h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-auto"
              >
                <option value="">{t.allGenders}</option>
                <option value="1">{t.male}</option>
                <option value="2">{t.female}</option>
              </select>

              <select
                value={selectedAcademicDivision}
                onChange={(event) => setSelectedAcademicDivision(event.target.value)}
                className="h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-[125px]"
              >
                <option value="">{t.allAcademicDivisions}</option>

                {divisions.map((division) => (
                  <option key={division.division_id} value={division.division_id}>
                    {division.division_name_bn}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-start gap-2 lg:justify-end">
              <button
                type="button"
                onClick={() => setBulkUpdateOpen(true)}
                className="h-9 rounded-md border border-blue-200 bg-blue-50 px-3 text-sm font-medium text-blue-700 transition hover:bg-blue-100 dark:border-blue-900/40 dark:bg-blue-950/40 dark:text-blue-400 dark:hover:bg-blue-900/40"
              >
                {t.bulkUpdate}
              </button>

              <ColumnVisibilityMenu
                columns={TEACHER_COLUMNS}
                visible={visibleColumns}
                onToggle={toggleColumn}
                onReset={resetColumns}
                order={columnOrder}
                onMove={moveColumn}
              />

              <DataExportPrintActions
                hidePageSetupOptions
                title={t.teacherList}
                fileName="teacher-list"
                columns={exportColumns}
                data={exportTeachers}
              />
            </div>
          </div>
        </div>

        {selectedTeachers.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-900/50 dark:bg-red-950/20">
            <p className="text-sm font-medium text-red-700 dark:text-red-400">{t.selectedCount(localizeDigits(selectedTeachers.length, lang))}</p>
            <button type="button" onClick={handleBulkTrash} disabled={bulkTrashBusy} className="h-9 rounded-md bg-red-600 px-4 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-60">
              {bulkTrashBusy ? t.moveToTrash : t.bulkTrashTeacherButton(localizeDigits(selectedTeachers.length, lang))}
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
          {loading ? (
            <SkeletonTable rows={8} columns={4 + visibleColumns.size} />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:hidden">
                {filteredTeachers.length === 0 ? (
                  <div className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">{t.noTeacherFound}</div>
                ) : filteredTeachers.map((teacher) => (
                  <article key={teacher.id} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                    <div className="mb-3 flex items-start justify-between gap-2 border-b border-gray-100 pb-3 dark:border-slate-800">
                      <div className="flex min-w-0 items-start gap-2">
                        <input type="checkbox" checked={selectedIds.has(String(teacher.id))} onChange={() => toggleSelectOne(teacher.id)} aria-label={`${teacher.name_bn || teacher.name || t.none} নির্বাচন`} className="mt-1 h-4 w-4 rounded border-gray-300" />
                        {teacher.image ? <img src={teacher.image} alt={teacher.name_bn || teacher.name || t.none} className="h-11 w-11 shrink-0 rounded-full border border-gray-200 object-cover dark:border-slate-700" loading="lazy" /> : <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"><UserRound size={21} strokeWidth={1.6} aria-hidden="true" /></div>}
                        <div className="min-w-0">
                          <p className="truncate text-base font-semibold text-gray-800 dark:text-slate-100">{teacher.name_bn || teacher.name || t.none}</p>
                          <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">{t.fields.registration_no}: {columnValueGetters.registration(teacher)}</p>
                        </div>
                      </div>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                      <div><dt className="text-xs text-gray-400 dark:text-slate-500">{t.fields.designation}</dt><dd className="text-gray-700 dark:text-slate-300">{columnValueGetters.designation(teacher)}</dd></div>
                      <div><dt className="text-xs text-gray-400 dark:text-slate-500">{t.fields.mobile}</dt><dd className="text-gray-700 dark:text-slate-300">{teacher.phone ? <a href={`tel:${teacher.phone.replace(/[^\d+]/g, "")}`} className="font-medium text-blue-700 underline underline-offset-2 dark:text-blue-300">{teacher.phone}</a> : t.none}</dd></div>
                      <div><dt className="text-xs text-gray-400 dark:text-slate-500">{t.fields.academic_division}</dt><dd className="text-gray-700 dark:text-slate-300">{columnValueGetters.academicDivision(teacher)}</dd></div>
                      <div><dt className="text-xs text-gray-400 dark:text-slate-500">{t.fields.division}</dt><dd className="text-gray-700 dark:text-slate-300">{columnValueGetters.addressDivision(teacher)}</dd></div>
                    </dl>
                    <button type="button" onClick={() => navigate(`/teacher_staff/teacher/${teacher.id}`)} className="mt-4 w-full rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-700">{c.view}</button>
                  </article>
                ))}
              </div>
              <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1150px] border-collapse text-center">
                <thead className="bg-blue-800 text-sm text-white">
                  <tr>
                    <th className="w-9 border px-2 py-1.5 dark:border-slate-700">
                      <input type="checkbox" checked={allFilteredSelected} onChange={toggleSelectAll} aria-label="সব শিক্ষক নির্বাচন" className="h-4 w-4 rounded border-gray-300" />
                    </th>
                    <th className="w-14 min-w-14 border px-2 py-1.5 dark:border-slate-700">{t.fields.image}</th>
                    <th className="border px-2 py-1.5 dark:border-slate-700">{c.name}</th>
                    {orderedVisibleColumns.map((key) => (
                      <th key={key} className={`border px-2 py-1.5 dark:border-slate-700 ${tableColumnWidth(key)}`}>
                        {teacherStaffColumnLabel(key)}
                      </th>
                    ))}
                    <th className="border px-2 py-1.5 dark:border-slate-700">{c.actions}</th>
                  </tr>
                </thead>

                <tbody className="text-sm">
                  {filteredTeachers.length === 0 ? (
                    <tr>
                      <td colSpan={4 + visibleColumns.size} className="p-6 text-center text-gray-500 dark:text-slate-400">
                        {t.noTeacherFound}
                      </td>
                    </tr>
                  ) : (
                    filteredTeachers.map((teacher) => (
                      <tr key={teacher.id} className="border-t leading-5 transition hover:bg-blue-50/60 dark:border-slate-700 dark:hover:bg-slate-800">
                        <td className="w-9 border px-2 py-1 dark:border-slate-700">
                          <input type="checkbox" checked={selectedIds.has(String(teacher.id))} onChange={() => toggleSelectOne(teacher.id)} aria-label={`${teacher.name_bn || teacher.name || t.none} নির্বাচন`} className="h-4 w-4 rounded border-gray-300" />
                        </td>
                        <td className="w-14 min-w-14 border px-2 py-1 dark:border-slate-700">
                          {teacher.image ? (
                            <img src={teacher.image} alt={teacher.name_bn || teacher.name || t.none} className="mx-auto h-8 w-8 rounded-full border border-gray-200 object-cover dark:border-slate-700" loading="lazy" />
                          ) : (
                            <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                              <UserRound size={16} strokeWidth={1.6} aria-hidden="true" />
                            </div>
                          )}
                        </td>
                    <td className="min-w-40 border px-2 py-1 text-left font-medium text-gray-800 dark:border-slate-700 dark:text-slate-100">{teacher.name_bn || teacher.name || t.none}</td>

                        {orderedVisibleColumns.map((key) => (
                          <td key={key} className={`border px-2 py-1 dark:border-slate-700 ${tableColumnWidth(key)}`}>
                            {key === "phone" && teacher.phone ? <a href={`tel:${teacher.phone.replace(/[^\d+]/g, "")}`} className="font-medium text-blue-700 underline underline-offset-2 dark:text-blue-300">{columnValueGetters[key](teacher)}</a> : columnValueGetters[key](teacher)}
                          </td>
                        ))}

                        <td className="border px-2 py-1 dark:border-slate-700">
                          <button
                            type="button"
                            onClick={() => navigate(`/teacher_staff/teacher/${teacher.id}`)}
                            className="rounded-md bg-green-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-green-700"
                          >
                            {c.view}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              </div>
            </>
          )}
        </div>
      </div>

      <BulkUpdateModal
        open={bulkUpdateOpen}
        teachers={(selectedTeachers.length ? selectedTeachers : filteredTeachers) as unknown as TeacherFullRecord[]}
        divisions={divisions}
        onClose={() => setBulkUpdateOpen(false)}
        onSuccess={loadTeachers}
      />
    </div>
  );
};

export default TeacherListPage;
