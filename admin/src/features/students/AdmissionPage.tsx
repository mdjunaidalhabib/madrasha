import { useEffect, useRef, useState } from "react";
import { useUnsavedChangesGuard } from "@madrasha/shared-ui/src/navigation/unsavedChanges";
import { createAdmissionFormData } from "@madrasha/shared-ui/src/components/admission/defaults";
import AdmissionFormFields from "@madrasha/shared-ui/src/components/admission/AdmissionFormFields";
import { validateAdmissionForm } from "@madrasha/shared-ui/src/components/admission/validation";
import { buildAdmissionPayload } from "@madrasha/shared-ui/src/components/admission/payload";
import { uploadPhoto } from "../../components/photo/PhotoPicker";
import PreviousStudentBanner from "../../components/admission/PreviousStudentBanner";
import BulkAdmissionModal, {
  BulkAdmissionResultData,
  ExcelAdmissionRow,
  toOrphanFlag,
  toResidencyType,
} from "../../components/admission/BulkAdmissionModal";
import api, { cachedGet } from "../../services/api";
import { refreshSidebarCounts } from "../../services/sidebarApi";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { useText, getText, useLang, localizeDigits } from "@madrasha/shared-ui/src/i18n";
import { useNavigate } from "react-router-dom";
import { Check, Clock, Info, Plus, UserRound } from "lucide-react";
import { studentPath } from "./studentRoute";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import { admissionPageText } from "./AdmissionPage.text";
import ProgressOverlay from "@madrasha/shared-ui/src/components/ui/ProgressOverlay";
import { useProgressTask } from "@madrasha/shared-ui/src/components/ui/useProgressTask";
import { academicExcelId, appendAcademicExcelIds } from "../../utils/academicExcelIds";

import type { AdmissionFormData, AdmissionFormErrors } from "@madrasha/shared-ui/src/components/admission/types";
import SearchInput from "../../components/common/SearchInput";
import { sessionUsableForDivision } from "@madrasha/shared-ui/src/utils/sessionScope";
export type { AdmissionFormData, AdmissionFormErrors } from "@madrasha/shared-ui/src/components/admission/types";

interface PreviousStudentData {
  id: number;
  registration_no: number | null;
  name_bn: string;
  arabic_name: string | null;
  name_en: string | null;
  nid: string | null;
  gender: number | null;
  dob: string | null;
  age: number | null;
  blood_group: string | null;
  residency_type: number | null;
  is_orphan: number | null;
  roll: number | null;
  division_id: number | null;
  class_id: number | null;
  academic_year: string;
  previous_class_id: number | null;
  previous_institution: string | null;
  previous_result: string | null;
  current_class: string | null;
  father_name: string | null;
  father_arabic_name: string | null;
  father_name_en: string | null;
  father_nid: string | null;
  father_occupation: string | null;
  mother_name: string | null;
  mother_arabic_name: string | null;
  mother_name_en: string | null;
  mother_nid: string | null;
  mother_occupation: string | null;
  guardian_phone: string | null;
  guardian_phone_2: string | null;
  alt_guardian_name: string | null;
  alt_guardian_arabic_name: string | null;
  alt_guardian_name_en: string | null;
  alt_guardian_relation: string | null;
  alt_guardian_nid: string | null;
  alt_guardian_address: string | null;
  alt_guardian_phone: string | null;
  reference_name?: string | null;
  reference_phone?: string | null;
  division: string | null;
  district: string | null;
  thana: string | null;
  village: string | null;
  image: string | null;
}

type DivisionItem = {
  division_id: number;
  local_no?: number | null;
  division_name_bn: string;
};

type ClassItem = {
  class_id: number;
  local_no?: number | null;
  class_name_bn: string;
  division_id?: number;
};

type SessionItem = { name: string; divisionIds?: number[] };

/** "unlisted" = পুরাতন শিক্ষার্থী whose name was never entered: the form
 * fills like a new student, but is_old_student makes the backend save it as
 * পুনঃভর্তি so পুরাতন ভর্তি ফি (not নতুন) bills on approval. */
type AdmissionMode = "new" | "existing" | "unlisted";

interface AdmissionSuccessInfo {
  isReAdmission: boolean;
  /** পুরাতন শিক্ষার্থী - selected from the software or flagged "সফটওয়্যারে নেই". */
  isOldStudent: boolean;
  registrationNo: string;
  roll: string;
  previousAcademicYear: string;
  academicYear: string;
  studentId: number | null;
  /** "PENDING" until the Muhtamim approves; reg/roll are only assigned then. */
  status: string;
  name: string;
  fatherName: string;
  photo: string;
  divisionName: string;
  className: string;
  phone: string;
}

/** Visible text of the chosen option in one of the form's selects (class/division
 * are stored as ids in the form state). Read before any await - the event's
 * form reference is gone afterwards. */
const selectedOptionText = (form: HTMLFormElement | null, name: string) => {
  const el = form?.elements.namedItem(name);
  if (!(el instanceof HTMLSelectElement) || !el.value) return "";
  return el.selectedOptions[0]?.text.trim() || "";
};

function SuccessInfoItem({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-0.5 truncate font-medium text-slate-800 dark:text-slate-100" title={value}>
        {value}
      </dd>
    </div>
  );
}

const initialState = createAdmissionFormData();
const cleanPhone = (phone: string | number) => String(phone || "").replace(/[^0-9]/g, "");

const toGenderNumber = (value: any) => {
  if (value === "" || value === null || value === undefined) return null;
  const num = Number(value);
  return num === 1 || num === 2 ? num : null;
};

const uploadAdmissionPhoto = (dataUrl: string) => uploadPhoto(dataUrl, "students");

const requiredColumns = ["name_bn", "academic_division", "current_class", "academic_year"];

const AdmissionPage = () => {
  const t = useText(admissionPageText);
  const lang = useLang();
  const navigate = useNavigate();
  const authUser = useAuthStore((s) => s.user);
  const authPermissions = useAuthStore((s) => s.permissions);
  const canReviewAdmissions = hasPermission(authUser, authPermissions, "students.approve_admission");
  const progressTask = useProgressTask();
  const [formData, setFormData] = useState<AdmissionFormData>(initialState);
  const [errors, setErrors] = useState<AdmissionFormErrors>({});
  const [excelStudents, setExcelStudents] = useState<ExcelAdmissionRow[]>([]);
  const [bulkUploadError, setBulkUploadError] = useState<string | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkResult, setBulkResult] = useState<BulkAdmissionResultData | null>(null);
  const [loading, setLoading] = useState(false);
  const [successInfo, setSuccessInfo] = useState<AdmissionSuccessInfo | null>(null);
  // Warn before Back / Refresh / navigation discards a half-filled admission form
  // (not after a successful submit - the form is already saved by then).
  useUnsavedChangesGuard(formData !== initialState && !successInfo);
  const newFormButtonRef = useRef<HTMLButtonElement | null>(null);

  const [divisions, setDivisions] = useState<DivisionItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);

  const [previousStudent, setPreviousStudent] = useState<PreviousStudentData | null>(null);
  const [admissionMode, setAdmissionMode] = useState<AdmissionMode>("new");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<PreviousStudentData[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const canSearch = searchQuery.trim().length >= 2 || /^[0-9০-৯]+$/.test(searchQuery.trim());
  const [nidLookupLoading, setNidLookupLoading] = useState(false);
  const lookupAbortRef = useRef<AbortController | null>(null);

  const extractData = (res: any) => res?.data?.data || res?.data?.result || res?.data || [];

  const selectPreviousStudent = (data: PreviousStudentData) => {
    lookupAbortRef.current?.abort();
    setNidLookupLoading(false);
    setAdmissionMode("existing");
    setPreviousStudent(data);
    setErrors({});
    setFormData((prev) => ({
      ...initialState,
      academicYear: String(data.division_id || "") === prev.academicDivision ? prev.academicYear : "",
      nid: data.nid || "",
      name: data.name_bn || initialState.name,
      arabicName: data.arabic_name || initialState.arabicName,
      nameEn: data.name_en || initialState.nameEn,
      gender: data.gender ?? initialState.gender,
      dob: data.dob ? String(data.dob).slice(0, 10) : initialState.dob,
      age: data.age ?? initialState.age,
      academicDivision: data.division_id ? String(data.division_id) : initialState.academicDivision,
      previousClass: data.class_id ? String(data.class_id) : initialState.previousClass,
      bloodGroup: data.blood_group || initialState.bloodGroup,
      residencyType: data.residency_type ?? initialState.residencyType,
      isOrphan: data.is_orphan === 1 ? true : initialState.isOrphan,
      previousInstitution: data.previous_institution || initialState.previousInstitution,
      previousResult: data.previous_result || initialState.previousResult,
      fatherName: data.father_name || initialState.fatherName,
      fatherArabicName: data.father_arabic_name || initialState.fatherArabicName,
      fatherNameEn: data.father_name_en || initialState.fatherNameEn,
      fatherNid: data.father_nid || initialState.fatherNid,
      fatherOccupation: data.father_occupation || initialState.fatherOccupation,
      motherName: data.mother_name || initialState.motherName,
      motherArabicName: data.mother_arabic_name || initialState.motherArabicName,
      motherNameEn: data.mother_name_en || initialState.motherNameEn,
      motherNid: data.mother_nid || initialState.motherNid,
      motherOccupation: data.mother_occupation || initialState.motherOccupation,
      parentPhone: data.guardian_phone || initialState.parentPhone,
      parentPhone2: data.guardian_phone_2 || initialState.parentPhone2,
      hasAltGuardian: Boolean(data.alt_guardian_name) || initialState.hasAltGuardian,
      altGuardianName: data.alt_guardian_name || initialState.altGuardianName,
      altGuardianArabicName: data.alt_guardian_arabic_name || initialState.altGuardianArabicName,
      altGuardianNameEn: data.alt_guardian_name_en || initialState.altGuardianNameEn,
      altGuardianRelation: data.alt_guardian_relation || initialState.altGuardianRelation,
      altGuardianNid: data.alt_guardian_nid || initialState.altGuardianNid,
      altGuardianAddress: data.alt_guardian_address || initialState.altGuardianAddress,
      altGuardianPhone: data.alt_guardian_phone || initialState.altGuardianPhone,
      referenceName: data.reference_name || initialState.referenceName,
      referencePhone: data.reference_phone || initialState.referencePhone,
      division: data.division || initialState.division,
      district: data.district || initialState.district,
      thana: data.thana || initialState.thana,
      village: data.village || initialState.village,
      image: data.image || initialState.image,
    }));
  };

  useEffect(() => {
    if (admissionMode !== "existing" || previousStudent || !canSearch) {
      setSearchResults([]);
      setSearchLoading(false);
      setSearchError(false);
      return;
    }
    const controller = new AbortController();
    setSearchLoading(true);
    setSearchError(false);
    setSearchResults([]);
    const timer = setTimeout(async () => {
      try {
        const res = await api.get("/students/admission/search", {
          params: { q: searchQuery.trim() }, signal: controller.signal,
        });
        if (!controller.signal.aborted) setSearchResults(res.data?.data || []);
      } catch {
        if (!controller.signal.aborted) setSearchError(true);
      } finally {
        if (!controller.signal.aborted) setSearchLoading(false);
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [admissionMode, searchQuery, previousStudent, canSearch]);

  // Look up previous admission data by NID as soon as office staff types it
  // in, so returning students can be detected before submit and re-admitted
  // into the new session instead of being entered as a duplicate.
  useEffect(() => {
    if (previousStudent || admissionMode === "existing") return;
    const nid = formData.nid.trim();

    lookupAbortRef.current?.abort();

    if (nid.length < 4) {
      setPreviousStudent(null);
      setNidLookupLoading(false);
      return;
    }

    const controller = new AbortController();
    lookupAbortRef.current = controller;

    const timer = setTimeout(async () => {
      try {
        setNidLookupLoading(true);

        const res = await cachedGet(`/students/lookup?nid=${encodeURIComponent(nid)}`, {
          signal: controller.signal,
        });

        const found = res?.data?.found;
        const data = res?.data?.data as PreviousStudentData | null;

        if (controller.signal.aborted) return;
        if (found && data) {
          selectPreviousStudent(data);
        } else {
          setPreviousStudent(null);
        }
      } catch (err: any) {
        if (err?.name !== "CanceledError") {
          logger.error("NID lookup error:", err);
        }
      } finally {
        if (!controller.signal.aborted) setNidLookupLoading(false);
      }
    }, 500);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.nid, admissionMode, previousStudent]);

  // ভর্তির সময় কোনো রোল দেখানো/দেওয়া হয় না - মুহতামিম অনুমোদন করলে তবেই
  // সার্ভার রোল বরাদ্দ করে (backend approveAdmission)।

  const handleStartNewAdmission = () => {
    setFormData(initialState);
    setErrors({});
    setPreviousStudent(null);
    setSuccessInfo(null);
    setAdmissionMode("new");
    setSearchQuery("");
    setSearchResults([]);
  };

  // Auto-focus the "নতুন ভর্তি ফর্ম" button as soon as the success modal
  // opens, so pressing Enter immediately starts a fresh form without
  // requiring a mouse click.
  useEffect(() => {
    if (successInfo) newFormButtonRef.current?.focus();
  }, [successInfo]);

  const changeAdmissionMode = (mode: AdmissionMode) => {
    lookupAbortRef.current?.abort();
    setNidLookupLoading(false);
    setFormData(initialState);
    setErrors({});
    setPreviousStudent(null);
    setAdmissionMode(mode);
    setSearchQuery("");
    setSearchResults([]);
    setSearchError(false);
  };

  const handleDismissPreviousStudent = () => changeAdmissionMode("existing");

  useEffect(() => {
    const fetchHelperData = async () => {
      void cachedGet("/sessions")
        .then((res) => setSessions(extractData(res)))
        .catch((err) => {
          logger.error("LOAD ADMISSION SESSIONS ERROR:", err);
          setSessions([]);
        });
      try {
        const divRes = await cachedGet("/madrasa-divisions");
        const divData = extractData(divRes);
        const safeDivisions: DivisionItem[] = Array.isArray(divData) ? divData : [];

        setDivisions(safeDivisions);

        const classResults = await Promise.all(
          safeDivisions.map(async (division) => {
            try {
              const res = await cachedGet(`/madrasa-classes?division_id=${division.division_id}`);
              const data = extractData(res);
              const list = Array.isArray(data) ? data : [];

              return list.map((item: ClassItem) => ({
                ...item,
                division_id: division.division_id,
              }));
            } catch {
              return [];
            }
          }),
        );

        setClasses(classResults.flat());
      } catch (err) {
        logger.error("Helper data load error:", err);
        setDivisions([]);
        setClasses([]);
      }
    };

    fetchHelperData();
  }, []);

  const calculateAge = (dob?: string) => {
    if (!dob) return null;

    const birth = new Date(dob);
    const today = new Date();

    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();

    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;

    return age;
  };

  const handleBulkModalClose = () => {
    setBulkModalOpen(false);
    setExcelStudents([]);
    setBulkResult(null);
    setBulkUploadError(null);
  };

  const handleBulkClear = () => {
    setExcelStudents([]);
    setBulkResult(null);
    setBulkUploadError(null);
  };

  const validateForm = () => {
    const newErrors = validateAdmissionForm(formData, t.fillRequired, {
      name: t.errName, academicYear: t.errSession, academicDivision: t.errDivision, currentClass: t.errClass,
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateExcelRows = (rows: ExcelAdmissionRow[]) => {
    if (!rows.length) return t.uploadExcelFirst;

    for (let i = 0; i < rows.length; i++) {
      const student = rows[i];
      const row = String(i + 2);
      if (!String(student.name_bn || student.name || "").trim()) return t.rowNoName(row);
      if (!String(student.academic_year ?? "").trim()) return `সারি ${row}: শিক্ষাবর্ষ আবশ্যক`;

      const divisionId = Number(student.academic_division);
      const division = divisions.find((item) => item.division_id === divisionId);
      if (!Number.isSafeInteger(divisionId) || !division) return `সারি ${row}: সঠিক বিভাগ নির্বাচন করুন`;

      const academicYear = String(student.academic_year ?? "").trim();
      if (!sessions.some((session) => session.name === academicYear && sessionUsableForDivision(session, divisionId))) {
        return `সারি ${row}: নির্বাচিত বিভাগের জন্য সঠিক শিক্ষাবর্ষ দিন`;
      }

      const classId = Number(student.class_id || student.current_class);
      const cls = classes.find((item) => item.class_id === classId);
      if (!Number.isSafeInteger(classId) || !cls) return `সারি ${row}: সঠিক বর্তমান শ্রেণি নির্বাচন করুন`;
      if (cls.division_id != null && Number(cls.division_id) !== divisionId) {
        return `সারি ${row}: বর্তমান শ্রেণিটি নির্বাচিত বিভাগের সঙ্গে মেলে না`;
      }
    }

    return null;
  };

  const handleExcelDataUpload = (rows: ExcelAdmissionRow[]) => {
    const error = validateExcelRows(rows);
    if (error) {
      setExcelStudents([]);
      setBulkUploadError(error);
      useToastStore.getState().show(error, "error");
      return;
    }
    setBulkUploadError(null);
    setExcelStudents(rows);
  };

  const handleExcelUploadError = (message: string) => {
    setExcelStudents([]);
    setBulkUploadError(message);
  };

  const makeExcelPayload = () =>
    excelStudents.map((student) => ({
      name_bn: student.name_bn || student.name,
      gender: toGenderNumber(student.gender),
      dob: student.dob || null,
      class_id: Number(student.class_id || student.current_class),
      academic_year: String(student.academic_year).trim(),
      previous_class_id: Number(student.previous_class) || null,
      division_id: Number(student.academic_division),
      // Same as the form: with no parent phone, the alternate guardian's is the contact.
      guardian_phone: cleanPhone(student.guardian_phone || student.parent_phone || student.alt_guardian_phone || ""),
      guardian_phone_2: cleanPhone(student.guardian_phone_2 || "") || null,
      alt_guardian_name: student.alt_guardian_name || null,
      alt_guardian_arabic_name: student.alt_guardian_arabic_name || null,
      alt_guardian_name_en: student.alt_guardian_name_en || null,
      alt_guardian_relation: student.alt_guardian_relation || null,
      alt_guardian_nid: student.alt_guardian_nid ? String(student.alt_guardian_nid).trim() : null,
      alt_guardian_phone: cleanPhone(student.alt_guardian_phone || "") || null,
      alt_guardian_address: student.alt_guardian_address || null,
      reference_name: String(student.reference_name ?? "").trim() || null,
      reference_phone: cleanPhone(student.reference_phone || "") || null,
      blood_group: String(student.blood_group ?? "").trim().toUpperCase() || null,
      residency_type: toResidencyType(student.residency_type),
      is_orphan: toOrphanFlag(student.is_orphan),
      is_old_student: student.is_old_student ?? null,
      previous_institution: student.previous_institution || null,
      previous_result: student.previous_result || null,
      // Only a YYYY-MM-DD date is trusted; anything else → server default (today).
      admission_date: /^\d{4}-\d{2}-\d{2}$/.test(String(student.admission_date ?? "").trim())
        ? String(student.admission_date).trim()
        : undefined,
      arabic_name: student.arabic_name || null,
      name_en: student.name_en || null,
      nid: student.nid || null,
      age: calculateAge(student.dob),
      father_name: student.father_name || null,
      father_arabic_name: student.father_arabic_name || null,
      father_name_en: student.father_name_en || null,
      father_nid: student.father_nid || null,
      father_occupation: student.father_occupation || null,
      mother_name: student.mother_name || null,
      mother_arabic_name: student.mother_arabic_name || null,
      mother_name_en: student.mother_name_en || null,
      mother_nid: student.mother_nid || null,
      mother_occupation: student.mother_occupation || null,
      division: student.division || null,
      district: student.district || null,
      thana: student.thana || null,
      village: student.village || null,
      image: student.image || null,
    }));

  const downloadTemplate = async () => {
    const XLSX = await import("xlsx-js-style");
    const columns = [
      { key: "name_bn", required: true },
      { key: "arabic_name", required: false },
      { key: "name_en", required: false },
      { key: "nid", required: false },
      { key: "gender", required: false },
      { key: "dob", required: false },
      { key: "academic_year", required: true },
      { key: "academic_division", required: true },
      { key: "previous_class", required: false },
      { key: "current_class", required: true },
      { key: "guardian_phone", required: false },
      { key: "guardian_phone_2", required: false },
      { key: "father_name", required: false },
      { key: "father_arabic_name", required: false },
      { key: "father_name_en", required: false },
      { key: "father_nid", required: false },
      { key: "father_occupation", required: false },
      { key: "mother_name", required: false },
      { key: "mother_arabic_name", required: false },
      { key: "mother_name_en", required: false },
      { key: "mother_nid", required: false },
      { key: "mother_occupation", required: false },
      { key: "alt_guardian_name", required: false },
      { key: "alt_guardian_arabic_name", required: false },
      { key: "alt_guardian_name_en", required: false },
      { key: "alt_guardian_relation", required: false },
      { key: "alt_guardian_nid", required: false },
      { key: "alt_guardian_phone", required: false },
      { key: "alt_guardian_address", required: false },
      { key: "reference_name", required: false },
      { key: "reference_phone", required: false },
      { key: "blood_group", required: false },
      { key: "residency_type", required: false },
      { key: "is_orphan", required: false },
      { key: "is_old_student", required: false },
      { key: "previous_institution", required: false },
      { key: "previous_result", required: false },
      { key: "admission_date", required: false },
      { key: "division", required: false },
      { key: "district", required: false },
      { key: "thana", required: false },
      { key: "village", required: false },
      { key: "image", required: false },
    ];

    const headerRow = columns.map((col) => (col.required ? `${col.key} *` : col.key));

    const sample: Record<string, string | number> = {
      name_bn: "মোঃ আব্দুল্লাহ", arabic_name: "", name_en: "Abdullah", nid: "1234567890",
      gender: "1", dob: "2015-01-20", academic_year: String(new Date().getFullYear()),
      academic_division: academicExcelId(divisions[0]), previous_class: "",
      current_class: academicExcelId(classes[0]), guardian_phone: "01700000000",
      father_name: "Abdul Karim", father_name_en: "Abdul Karim", father_occupation: "Business",
      mother_name: "Amina", mother_name_en: "Amina", mother_occupation: "Home maker",
      reference_name: "Mawlana Abdur Rahim", reference_phone: "01800000000",
      blood_group: "B+", residency_type: "1", is_orphan: "2", is_old_student: "2",
      division: "Dhaka", district: "Dhaka", thana: "Mirpur", village: "Kazipara",
    };
    const sampleRow = columns.map((column) => sample[column.key] ?? "");

    const ws = XLSX.utils.aoa_to_sheet([
      [t.templateNote],
      [],
      headerRow,
      sampleRow,
    ]);

    ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: columns.length - 1 } }];
    ws["!cols"] = columns.map(() => ({ wch: 24 }));

    if (ws["A1"]) {
      ws["A1"].s = {
        font: { bold: true, color: { rgb: "92400E" }, sz: 13 },
        fill: { patternType: "solid", fgColor: { rgb: "FEF3C7" } },
        alignment: { horizontal: "center", vertical: "center" },
      };
    }

    columns.forEach((col, index) => {
      const cell = XLSX.utils.encode_cell({ r: 2, c: index });
      if (!ws[cell]) return;

      ws[cell].s = {
        font: {
          bold: true,
          color: { rgb: col.required ? "FFFFFF" : "111827" },
        },
        fill: {
          patternType: "solid",
          fgColor: { rgb: col.required ? "DC2626" : "E5E7EB" },
        },
        alignment: { horizontal: "center", vertical: "center" },
        border: {
          top: { style: "thin", color: { rgb: "CBD5E1" } },
          bottom: { style: "thin", color: { rgb: "CBD5E1" } },
          left: { style: "thin", color: { rgb: "CBD5E1" } },
          right: { style: "thin", color: { rgb: "CBD5E1" } },
        },
      };
    });

    const guideRows = [
      [t.genderGuide],
      ["ID", t.guideName],
      [1, t.male],
      [2, t.female],
      [],
      [t.residencyGuide],
      ["ID", t.guideName],
      [1, t.residential],
      [2, t.nonResidential],
      [],
      [t.orphanGuide],
      ["ID", t.guideName],
      [1, t.orphanYes],
      [2, t.orphanNo],
      [],
      [t.oldStudentGuide],
      ["ID", t.guideName],
      [1, t.oldStudentYes],
      [2, t.oldStudentNo],
      [],
      [t.divisionGuide],
      ["ID", t.divisionName],
      ...divisions.map((d) => [academicExcelId(d), d.division_name_bn]),
      [],
      [t.classGuide],
      ["ID", t.className, t.divisionId, t.previousClassCode],
      ...classes.map((c) => {
        const divisionNo = academicExcelId(divisions.find((d) => d.division_id === c.division_id));
        return [academicExcelId(c), c.class_name_bn, divisionNo, `${divisionNo}/${academicExcelId(c)}`];
      }),
      [],
      [t.previousClassHint],
      [t.previousClassExample],
      [t.previousClassOptional],
    ];

    const guideWs = XLSX.utils.aoa_to_sheet(guideRows);
    guideWs["!cols"] = [{ wch: 15 }, { wch: 35 }, { wch: 18 }, { wch: 48 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Admission Template");
    XLSX.utils.book_append_sheet(wb, guideWs, "Guide");
    const divisionRefs = divisions.map((d) => ({ id: d.division_id, local_no: d.local_no }));
    const classRefs = classes.map((c) => ({
      id: c.class_id, local_no: c.local_no, scope_id: c.division_id ?? 0,
      scope_key: String(academicExcelId(divisions.find((d) => d.division_id === c.division_id))),
    }));
    const currentClassRefs = classRefs.map((c) => ({ ...c, parent_fields: ["academic_division", "division_id"] }));
    appendAcademicExcelIds(XLSX, wb, {
      academic_division: divisionRefs, division_id: divisionRefs,
      current_class: currentClassRefs, class_id: currentClassRefs, previous_class: classRefs, previous_class_id: classRefs,
    });
    XLSX.writeFile(wb, "admission-template.xlsx");
  };

  const handleExcelSubmit = async () => {
    const error = validateExcelRows(excelStudents);
    if (error) return useToastStore.getState().show(error, "error");

    try {
      setLoading(true);

      // Every row also gets a guardian + fee invoices after the insert, so a
      // few dozen rows easily outlive the client's default 20s timeout.
      const res = await progressTask.run(
        {
          title: t.progressBulkTitle,
          steps: [t.progressValidate, t.progressSaveStudent, t.progressSaveGuardian, t.progressFinish],
          estimate: true,
        },
        () =>
          api.post("/students/admission/bulk", { students: makeExcelPayload() }, { timeout: 300_000 }),
      );

      setBulkResult({
        inserted: res.data?.inserted || 0,
        updated: res.data?.updated || 0,
        preview: res.data?.preview || [],
      });
      void refreshSidebarCounts();
      setExcelStudents([]);
      setBulkUploadError(null);
    } catch (err: any) {
      useToastStore
        .getState()
        .show(
          err?.response?.data?.message ||
            (err?.code === "ECONNABORTED"
              ? getText(admissionPageText).serverSlow
              : getText(admissionPageText).bulkFailed),
          "error",
        );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const formEl = e.currentTarget instanceof HTMLFormElement ? e.currentTarget : null;
    const chosenDivisionName = selectedOptionText(formEl, "academicDivision");
    const chosenClassName = selectedOptionText(formEl, "currentClass");

    if (admissionMode === "existing" && !previousStudent) {
      useToastStore.getState().show(t.selectExistingFirst, "error");
      return;
    }
    if (nidLookupLoading || loading) return;
    const isValid = validateForm();
    if (!isValid) {
      useToastStore.getState().show(t.fillRequired, "error");
      return;
    }

    const payload = {
      ...buildAdmissionPayload(formData),
      admission_mode: admissionMode === "existing" ? "existing" : "new",
      existing_student_id: previousStudent?.id,
      is_old_student: admissionMode === "unlisted",
      age: calculateAge(formData.dob),
    };

    try {
      setLoading(true);

      const res = await progressTask.run(
        {
          title: t.progressSingleTitle,
          steps: [t.progressValidate, t.progressSaveStudent, t.progressSaveGuardian, t.progressFinish],
          estimate: true,
        },
        () => api.post("/students/admission", payload),
      );

      // Admission fee collection now happens from হিসাব বিভাগ's "ভর্তি ফি
      // পেন্ডিং" page after a Muhtamim reviews the application, not inline
      // here at submission time. The form is left as-is (rather than reset
      // immediately) until the office staff dismisses the success modal
      // below - see handleStartNewAdmission.
      setSuccessInfo({
        isReAdmission: res.data?.action === "re_admitted",
        isOldStudent: res.data?.action === "re_admitted" || admissionMode === "unlisted",
        registrationNo: res.data?.registrationNo ? String(res.data.registrationNo) : "-",
        roll: res.data?.roll ? String(res.data.roll) : "-",
        previousAcademicYear: res.data?.previousAcademicYear || "-",
        academicYear: formData.academicYear,
        studentId: res.data?.studentId ? Number(res.data.studentId) : null,
        status: String(res.data?.admissionStatus || "PENDING"),
        name: formData.name,
        fatherName: formData.fatherName,
        photo: formData.image,
        divisionName: chosenDivisionName,
        className: chosenClassName,
        phone: formData.parentPhone,
      });
      void refreshSidebarCounts();
    } catch (err: any) {
      useToastStore.getState().show(err?.response?.data?.message || getText(admissionPageText).failed, "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-3 sm:p-6">
      <ProgressOverlay {...progressTask.overlayProps} />
      {/* মোবাইলে: শিরোনামের নিচে ডান পাশে ছোট বাটন; বড় স্ক্রিনে: শিরোনামের ডানে */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-center relative gap-1.5 sm:gap-3 sm:mb-6">
        <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-center break-words">
          {t.pageTitle}
        </h1>
        <button
          type="button"
          onClick={() => setBulkModalOpen(true)}
          className="self-end sm:self-auto sm:absolute sm:end-0 sm:top-1/2 sm:-translate-y-1/2 bg-green-600 hover:bg-green-700 text-white px-2.5 py-1 sm:px-4 sm:py-2 rounded-md sm:rounded-lg text-xs sm:text-sm font-normal whitespace-nowrap"
        >
          {t.bulkUpload}
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4 sm:space-y-6">
        <fieldset disabled={loading} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <legend className="px-2 font-semibold">{t.studentType}</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(["new", "existing", "unlisted"] as const).map((mode) => (
              <label key={mode} className={`flex min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-sm font-normal sm:gap-2 sm:px-3 ${admissionMode === mode ? "border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200" : "border-gray-300 dark:border-slate-600"}`}>
                <input className="shrink-0" type="radio" name="studentType" value={mode} checked={admissionMode === mode} onChange={() => changeAdmissionMode(mode)} />
                <span className="min-w-0 leading-snug">{mode === "new" ? t.newStudent : mode === "existing" ? t.existingStudent : t.unlistedStudent}</span>
              </label>
            ))}
          </div>
          {admissionMode === "unlisted" && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{t.unlistedHint}</p>
          )}
          {admissionMode === "existing" && (
            <div className="mt-4">
              {previousStudent ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="font-medium">{previousStudent.name_bn} · {t.registrationNo}: {previousStudent.registration_no || "—"}</p>
                </div>
              ) : (
                <>
                  <label htmlFor="existing-student-search" className="mb-2 block text-sm font-medium">{t.findStudent}</label>
                  <SearchInput id="existing-student-search" size="lg" value={searchQuery} onChange={setSearchQuery} maxLength={100} />
                  <div aria-live="polite" className="mt-2 text-sm">
                    {searchLoading ? t.searching : searchError ? t.searchFailed : !canSearch ? t.searchHint : searchResults.length === 0 ? t.noStudents : t.searchLimit}
                  </div>
                  <ul className="mt-2 max-h-72 overflow-y-auto divide-y divide-gray-200 dark:divide-slate-700">
                    {searchResults.map((student) => (
                      <li key={student.id}>
                        <button type="button" onClick={() => selectPreviousStudent(student)} className="w-full rounded-lg p-3 text-start hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-slate-800">
                          <span className="block font-semibold">{student.name_bn}{student.name_en ? ` (${student.name_en})` : ""}</span>
                          <span className="block text-sm text-gray-600 dark:text-slate-400">{t.registrationNo}: {student.registration_no || "—"} · {student.current_class || "—"} · {student.academic_year || "—"}</span>
                          <span className="block text-sm text-gray-600 dark:text-slate-400">{t.fatherName}: {student.father_name || "—"} · {t.birthRegistration}: {student.nid || "—"}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </fieldset>
        {(nidLookupLoading || previousStudent) && (
          <PreviousStudentBanner
            loading={nidLookupLoading}
            studentName={previousStudent?.name_bn || ""}
            previousAcademicYear={previousStudent?.academic_year || ""}
            previousClassName={previousStudent?.current_class || null}
            onDismiss={handleDismissPreviousStudent}
          />
        )}

        <AdmissionFormFields
          formData={formData}
          setFormData={setFormData}
          errors={errors}
          setErrors={setErrors}
          loadData={cachedGet}
          uploadPhoto={uploadAdmissionPhoto}
          isReturning={Boolean(previousStudent)}
          allowSessionChoice
          loading={loading || nidLookupLoading}
          disabled={admissionMode === "existing" && !previousStudent}
        />
      </form>

      <BulkAdmissionModal
        open={bulkModalOpen}
        loading={loading}
        excelStudents={excelStudents}
        uploadError={bulkUploadError}
        requiredColumns={requiredColumns}
        divisions={divisions}
        classes={classes}
        result={bulkResult}
        onClose={handleBulkModalClose}
        onDataUpload={handleExcelDataUpload}
        onUploadError={handleExcelUploadError}
        onClear={handleBulkClear}
        onSubmit={handleExcelSubmit}
        onDownloadTemplate={downloadTemplate}
      />

      <Modal
        open={Boolean(successInfo)}
        title={successInfo?.isReAdmission ? t.readmissionSuccess : t.admissionSuccess}
        onClose={handleStartNewAdmission}
        maxWidthClassName="max-w-md"
      >
        {successInfo && (() => {
          const pending = successInfo.status === "PENDING";
          const hasNumbers = successInfo.registrationNo !== "-" || successInfo.roll !== "-";
          const secondaryTarget = pending
            ? canReviewAdmissions
              ? "/students/admissions/pending"
              : null
            : successInfo.studentId
              ? studentPath({
                  id: successInfo.studentId,
                  registration_no: successInfo.registrationNo !== "-" ? successInfo.registrationNo : null,
                })
              : null;
          return (
            <div className="space-y-4">
              {/* পরিচয়: ছবি + নাম + পিতা + অবস্থা */}
              <div className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-800/50">
                <div className="relative shrink-0">
                  {successInfo.photo ? (
                    <img
                      src={successInfo.photo}
                      alt=""
                      className="h-16 w-16 rounded-full border-2 border-white object-cover shadow-sm dark:border-slate-700"
                    />
                  ) : (
                    <span className="flex h-16 w-16 items-center justify-center rounded-full bg-blue-100 text-2xl font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                      <UserRound size={30} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                  )}
                  <span className="absolute -bottom-0.5 -end-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-emerald-500 text-white dark:border-slate-900">
                    <Check size={13} strokeWidth={3} aria-hidden="true" />
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-bold leading-snug text-slate-900 dark:text-slate-50" title={successInfo.name}>
                    {successInfo.name}
                  </p>
                  {successInfo.fatherName && (
                    <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                      {t.successFather} {successInfo.fatherName}
                    </p>
                  )}
                  <span
                    className={`mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
                      pending
                        ? "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800"
                        : "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800"
                    }`}
                  >
                    {pending ? <Clock size={12} aria-hidden="true" /> : <Check size={12} aria-hidden="true" />}
                    {pending ? t.awaitingApproval : t.statusApproved}
                  </span>
                </div>
              </div>

              {/* ভর্তির তথ্য */}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-1 text-sm">
                <SuccessInfoItem label={t.successDivision} value={successInfo.divisionName} />
                <SuccessInfoItem label={t.successClass} value={successInfo.className} />
                <SuccessInfoItem label={t.successSession} value={successInfo.academicYear ? localizeDigits(successInfo.academicYear, lang) : ""} />
                <SuccessInfoItem label={t.successType} value={successInfo.isOldStudent ? t.typeRe : t.typeNew} />
                <SuccessInfoItem label={t.successPhone} value={successInfo.phone ? localizeDigits(successInfo.phone, lang) : ""} />
              </dl>

              {successInfo.isReAdmission && (
                <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
                  {t.previousSession} <span className="font-semibold">{localizeDigits(successInfo.previousAcademicYear, lang)}</span> → {t.newSession}{" "}
                  <span className="font-semibold">{localizeDigits(successInfo.academicYear, lang)}</span>
                </p>
              )}

              {/* রেজি./রোল: থাকলে দেখাও, পেন্ডিং হলে ড্যাশের বদলে পরিষ্কার বার্তা */}
              {hasNumbers ? (
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: t.registrationNo, value: successInfo.registrationNo },
                    { label: t.rollNo, value: successInfo.roll },
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl border border-slate-200 p-3 text-center dark:border-slate-700">
                      <div className="text-xs text-slate-500 dark:text-slate-400">{item.label}</div>
                      <div className="mt-0.5 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
                        {localizeDigits(item.value, lang)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                pending && (
                  <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                    <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    {t.numbersAfterApproval}
                  </p>
                )
              )}

              <div className={`grid gap-2 ${secondaryTarget ? "grid-cols-2" : "grid-cols-1"}`}>
                {secondaryTarget && (
                  <button
                    type="button"
                    onClick={() => {
                      handleStartNewAdmission();
                      navigate(secondaryTarget);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-300 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {pending ? t.viewPending : t.viewProfile}
                  </button>
                )}
                <button
                  ref={newFormButtonRef}
                  type="button"
                  onClick={handleStartNewAdmission}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 font-semibold text-white transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-400"
                >
                  <Plus size={17} aria-hidden="true" />
                  {t.newAdmissionForm}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};

export default AdmissionPage;
