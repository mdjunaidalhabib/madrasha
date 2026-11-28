import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import api, { cachedGet } from "../../services/api";
import DataExportPrintActions from "../../components/common/DataExportPrintActions";
import ColumnVisibilityMenu from "../../components/common/ColumnVisibilityMenu";
import { useAuthStore } from "../../store/authStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { SkeletonTable } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { useColumnVisibility, type ColumnOption } from "../../hooks/useColumnVisibility";
import { commonText, getText, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { orNoneText, teacherStaffColumn, teacherStaffColumnLabel, teacherStaffText } from "../teachers/teacherStaff.text";
import { filterPeopleBySearch } from "../../utils/personSearch";
import { UserRound } from "lucide-react";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";

type StaffColumnKey =
  | "registration"
  | "phone"
  | "gender"
  | "designation"
  | "department"
  | "qualification"
  | "nameAr"
  | "nid"
  | "dob"
  | "age"
  | "email"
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

const DEFAULT_VISIBLE_STAFF_COLUMNS: StaffColumnKey[] = [
  "registration",
  "phone",
  "gender",
  "designation",
  "department",
  "addressDivision",
  "qualification",
];

const STAFF_COLUMNS: ColumnOption<StaffColumnKey>[] = [
  teacherStaffColumn("registration"),
  teacherStaffColumn("phone"),
  teacherStaffColumn("gender"),
  teacherStaffColumn("designation"),
  teacherStaffColumn("department"),
  teacherStaffColumn("qualification"),
  teacherStaffColumn("nameAr"),
  teacherStaffColumn("nid"),
  teacherStaffColumn("dob"),
  teacherStaffColumn("age"),
  teacherStaffColumn("email"),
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
const STAFF_COLUMN_KEYS = STAFF_COLUMNS.map((c) => c.key);

const orNone = orNoneText;

type Staff = {
  id: number | string;
  image?: string | null;
  registration_no?: number | string;
  name_bn?: string;
  name?: string;
  phone?: string;
  gender?: number | string;
  designation?: string;
  department?: string;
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

const StaffListPage = () => {
  const navigate = useNavigate();
  const t = useText(teacherStaffText);
  const c = useText(commonText);
  const lang = useLang();
  const madrasaSlug = useAuthStore((s) => s.madrasaSlug) || "";

  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkTrashBusy, setBulkTrashBusy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [selectedGender, setSelectedGender] = useState("");

  const {
    visible: visibleColumns,
    order: columnOrder,
    toggle: toggleColumn,
    reset: resetColumns,
    move: moveColumn,
  } = useColumnVisibility<StaffColumnKey>(
    `staff-list-columns:${madrasaSlug}`,
    STAFF_COLUMN_KEYS,
    DEFAULT_VISIBLE_STAFF_COLUMNS,
    { version: 1, hiddenKeys: [], shownKeys: ["addressDivision"] },
  );

  const normalizeArray = (payload: any) => {
    const data = payload?.data?.data || payload?.data?.result || payload?.data || [];
    return Array.isArray(data) ? data : [];
  };

  const loadStaff = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const res = await cachedGet("/staff");
      setStaffList(normalizeArray(res));
    } catch (err) {
      logger.error("LOAD STAFF ERROR:", err);
      setStaffList([]);
      setError(getText(teacherStaffText).loadStaffFailed);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const getGenderName = (gender?: number | string) => {
    if (Number(gender) === 1 || gender === "male") return t.male;
    if (Number(gender) === 2 || gender === "female") return t.female;
    return t.none;
  };

  const columnValueGetters: Record<StaffColumnKey, (s: Staff) => string> = {
    registration: (s) => orNone(s.registration_no),
    phone: (s) => orNone(s.phone),
    gender: (s) => getGenderName(s.gender),
    designation: (s) => orNone(s.designation),
    department: (s) => orNone(s.department),
    qualification: (s) => orNone(s.qualification),
    nameAr: (s) => orNone(s.name_ar),
    nid: (s) => orNone(s.nid),
    dob: (s) => orNone(s.dob),
    age: (s) => orNone(s.age),
    email: (s) => orNone(s.email),
    experienceYear: (s) => orNone(s.experience_year),
    experienceMonth: (s) => orNone(s.experience_month),
    joiningDate: (s) => orNone(s.joining_date),
    salary: (s) => orNone(s.salary),
    fatherName: (s) => orNone(s.father_name),
    fatherNameAr: (s) => orNone(s.father_name_ar),
    fatherNid: (s) => orNone(s.father_nid),
    fatherOccupation: (s) => orNone(s.father_occupation),
    motherName: (s) => orNone(s.mother_name),
    motherNid: (s) => orNone(s.mother_nid),
    motherOccupation: (s) => orNone(s.mother_occupation),
    parentPhone: (s) => orNone(s.parent_phone),
    addressDivision: (s) => orNone(s.division),
    district: (s) => orNone(s.district),
    thana: (s) => orNone(s.thana),
    village: (s) => orNone(s.village),
  };

  const orderedVisibleColumns = columnOrder.filter((key) => visibleColumns.has(key));
  const tableColumnWidth = (key: StaffColumnKey) => {
    if (key === "registration") return "w-24 min-w-24 whitespace-nowrap";
    if (key === "phone" || key === "parentPhone") return "w-44 min-w-40 whitespace-nowrap";
    if (key === "gender") return "w-20 min-w-20 whitespace-nowrap";
    if (key === "designation" || key === "department") return "min-w-32";
    if (key === "addressDivision" || key === "qualification") return "min-w-36";
    return "";
  };

  const filteredStaff = useMemo(() => {
    const searched = filterPeopleBySearch(staffList, search, (s) => ({
      text: [s.name_bn, s.name, s.designation],
      registrationNo: s.registration_no,
      phones: [s.phone, s.parent_phone],
    }));

    return searched.filter((s) => !selectedGender || String(s.gender) === String(selectedGender));
  }, [staffList, search, selectedGender]);
  const allFilteredSelected = filteredStaff.length > 0 && filteredStaff.every((staff) => selectedIds.has(String(staff.id)));
  const toggleSelectOne = (id: number | string) => setSelectedIds((current) => {
    const next = new Set(current);
    const key = String(id);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const toggleSelectAll = () => setSelectedIds(
    allFilteredSelected ? new Set() : new Set(filteredStaff.map((staff) => String(staff.id))),
  );
  const selectedStaff = staffList.filter((staff) => selectedIds.has(String(staff.id)));
  const handleBulkTrash = () => {
    if (!selectedStaff.length || bulkTrashBusy) return;
    const targets = [...selectedStaff];
    const count = localizeDigits(targets.length, lang);
    useConfirmStore.getState().show({
      title: t.bulkTrashStaffTitle(count),
      message: t.bulkTrashMessage,
      confirmText: t.moveToTrash,
      danger: true,
      onConfirm: async () => {
        setBulkTrashBusy(true);
        const outcomes = await Promise.allSettled(targets.map((staff) => api.delete(`/staff/${staff.id}`)));
        const succeeded = new Set(targets.filter((_, index) => outcomes[index].status === "fulfilled").map((staff) => String(staff.id)));
        const successCount = succeeded.size;
        const failedCount = targets.length - successCount;
        setSelectedIds((current) => new Set([...current].filter((id) => !succeeded.has(id))));
        if (successCount) await loadStaff();
        useToastStore.getState().show(
          failedCount ? t.bulkTrashPartial(localizeDigits(successCount, lang), localizeDigits(failedCount, lang)) : t.bulkTrashDone(localizeDigits(successCount, lang)),
          failedCount ? "error" : "success",
        );
        setBulkTrashBusy(false);
      },
    });
  };

  const exportStaff = useMemo(() => {
    return filteredStaff.map((s) => ({
      id: s.registration_no || "",
      name: s.name_bn || s.name || t.none,
      phone: s.phone || t.none,
      gender: getGenderName(s.gender),
      designation: s.designation || t.none,
      department: s.department || t.none,
      qualification: s.qualification || t.none,
      salary: s.salary || t.none,
    }));
  }, [filteredStaff, t]);

  const exportColumns = [
    { header: t.fields.registration_no, key: "id" },
    { header: c.name, key: "name" },
    { header: t.fields.mobile, key: "phone" },
    { header: t.fields.gender, key: "gender" },
    { header: t.fields.designation, key: "designation" },
    { header: t.fields.department, key: "department" },
    { header: t.fields.qualification, key: "qualification" },
    { header: t.fields.salary, key: "salary" },
  ];

  return (
    <div className="flex min-h-full flex-col bg-gray-50 p-3 dark:bg-slate-950 sm:p-4 md:p-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">{t.staffList}</h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">{t.totalStaff(localizeDigits(filteredStaff.length, lang))}</p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => navigate(`/teacher_staff/staff_admission`)}
              className="h-10 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
            >
              {t.addStaff}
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
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-start gap-2 lg:justify-end">
              <ColumnVisibilityMenu
                columns={STAFF_COLUMNS}
                visible={visibleColumns}
                onToggle={toggleColumn}
                onReset={resetColumns}
                order={columnOrder}
                onMove={moveColumn}
              />

              <DataExportPrintActions
                hidePageSetupOptions
                title={t.staffList}
                fileName="staff-list"
                columns={exportColumns}
                data={exportStaff}
              />
            </div>
          </div>
        </div>

        {selectedStaff.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-900/50 dark:bg-red-950/20">
            <p className="text-sm font-medium text-red-700 dark:text-red-400">{t.selectedCount(localizeDigits(selectedStaff.length, lang))}</p>
            <button type="button" onClick={handleBulkTrash} disabled={bulkTrashBusy} className="h-9 rounded-md bg-red-600 px-4 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-60">
              {bulkTrashBusy ? t.moveToTrash : t.bulkTrashStaffButton(localizeDigits(selectedStaff.length, lang))}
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
                {filteredStaff.length === 0 ? (
                  <div className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">{t.noStaffFound}</div>
                ) : filteredStaff.map((s) => (
                  <article key={s.id} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                    <div className="mb-3 flex items-start gap-2 border-b border-gray-100 pb-3 dark:border-slate-800">
                      <input type="checkbox" checked={selectedIds.has(String(s.id))} onChange={() => toggleSelectOne(s.id)} aria-label={`${s.name_bn || s.name || t.none} নির্বাচন`} className="mt-1 h-4 w-4 rounded border-gray-300" />
                      {s.image ? <img src={s.image} alt={s.name_bn || s.name || t.none} className="h-11 w-11 shrink-0 rounded-full border border-gray-200 object-cover dark:border-slate-700" loading="lazy" /> : <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"><UserRound size={21} strokeWidth={1.6} aria-hidden="true" /></div>}
                      <div className="min-w-0">
                        <p className="truncate text-base font-semibold text-gray-800 dark:text-slate-100">{s.name_bn || s.name || t.none}</p>
                        <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">{t.fields.registration_no}: {columnValueGetters.registration(s)}</p>
                      </div>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                      <div><dt className="text-xs text-gray-400 dark:text-slate-500">{t.fields.designation}</dt><dd className="text-gray-700 dark:text-slate-300">{columnValueGetters.designation(s)}</dd></div>
                      <div><dt className="text-xs text-gray-400 dark:text-slate-500">{t.fields.mobile}</dt><dd className="text-gray-700 dark:text-slate-300">{s.phone ? <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className="font-medium text-blue-700 underline underline-offset-2 dark:text-blue-300">{s.phone}</a> : t.none}</dd></div>
                      <div><dt className="text-xs text-gray-400 dark:text-slate-500">{t.fields.department}</dt><dd className="text-gray-700 dark:text-slate-300">{columnValueGetters.department(s)}</dd></div>
                      <div><dt className="text-xs text-gray-400 dark:text-slate-500">{t.fields.division}</dt><dd className="text-gray-700 dark:text-slate-300">{columnValueGetters.addressDivision(s)}</dd></div>
                    </dl>
                    <button type="button" onClick={() => navigate(`/teacher_staff/staff/${s.id}`)} className="mt-4 w-full rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-700">{c.view}</button>
                  </article>
                ))}
              </div>
              <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1150px] border-collapse text-center">
                <thead className="bg-blue-800 text-sm text-white">
                  <tr>
                    <th className="w-9 border px-2 py-1.5 dark:border-slate-700">
                      <input type="checkbox" checked={allFilteredSelected} onChange={toggleSelectAll} aria-label="সব স্টাফ নির্বাচন" className="h-4 w-4 rounded border-gray-300" />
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
                  {filteredStaff.length === 0 ? (
                    <tr>
                      <td colSpan={4 + visibleColumns.size} className="p-6 text-center text-gray-500 dark:text-slate-400">
                        {t.noStaffFound}
                      </td>
                    </tr>
                  ) : (
                    filteredStaff.map((s) => (
                      <tr key={s.id} className="border-t leading-5 transition hover:bg-blue-50/60 dark:border-slate-700 dark:hover:bg-slate-800">
                        <td className="w-9 border px-2 py-1 dark:border-slate-700">
                          <input type="checkbox" checked={selectedIds.has(String(s.id))} onChange={() => toggleSelectOne(s.id)} aria-label={`${s.name_bn || s.name || t.none} নির্বাচন`} className="h-4 w-4 rounded border-gray-300" />
                        </td>
                        <td className="w-14 min-w-14 border px-2 py-1 dark:border-slate-700">
                          {s.image ? (
                            <img src={s.image} alt={s.name_bn || s.name || t.none} className="mx-auto h-8 w-8 rounded-full border border-gray-200 object-cover dark:border-slate-700" loading="lazy" />
                          ) : (
                            <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                              <UserRound size={16} strokeWidth={1.6} aria-hidden="true" />
                            </div>
                          )}
                        </td>
                        <td className="min-w-40 border px-2 py-1 text-left font-medium text-gray-800 dark:border-slate-700 dark:text-slate-100">{s.name_bn || s.name || t.none}</td>

                        {orderedVisibleColumns.map((key) => (
                          <td key={key} className={`border px-2 py-1 dark:border-slate-700 ${tableColumnWidth(key)}`}>
                            {key === "phone" && s.phone ? <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className="font-medium text-blue-700 underline underline-offset-2 dark:text-blue-300">{columnValueGetters[key](s)}</a> : columnValueGetters[key](s)}
                          </td>
                        ))}

                        <td className="border px-2 py-1 dark:border-slate-700">
                          <button
                            type="button"
                            onClick={() => navigate(`/teacher_staff/staff/${s.id}`)}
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
    </div>
  );
};

export default StaffListPage;
