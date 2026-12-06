import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { studentPath } from "./studentRoute";
import FilterSelect from "../../components/common/FilterSelect";
import api, { cachedGet } from "../../services/api";
import DataExportPrintActions from "../../components/common/DataExportPrintActions";
import ColumnVisibilityMenu from "../../components/common/ColumnVisibilityMenu";
import BulkUpdateModal from "../../components/students/BulkUpdateModal";
import { useAuthStore } from "../../store/authStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { SkeletonTable } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { StudentFullRecord } from "../../types/student";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useText, getText, useLang, useIsMadrasa, localizeDigits, commonText } from "@madrasha/shared-ui/src/i18n";
import { studentsText } from "./students.text";
import { filterPeopleBySearch } from "../../utils/personSearch";
import {
  STUDENT_STATUS_BADGE_CLASS,
  studentStatus,
  studentStatusLabel,
} from "../../utils/studentStatus";
import { type Session } from "../../services/sessionApi";
import { useColumnVisibility } from "../../hooks/useColumnVisibility";
import { UserRound } from "lucide-react";

type StudentColumnKey =
  | "roll"
  | "registration"
  | "fatherName"
  | "phone"
  | "academicYear"
  | "division"
  | "currentClass"
  | "status"
  | "arabicName"
  | "nid"
  | "gender"
  | "dob"
  | "age"
  | "bloodGroup"
  | "residencyType"
  | "isOrphan"
  | "previousInstitution"
  | "previousResult"
  | "admissionDate"
  | "fatherArabicName"
  | "fatherNid"
  | "fatherOccupation"
  | "motherName"
  | "motherNid"
  | "motherOccupation"
  | "guardianPhone2"
  | "altGuardianName"
  | "altGuardianNid"
  | "altGuardianRelation"
  | "altGuardianPhone"
  | "altGuardianAddress"
  | "referenceName"
  | "referencePhone"
  | "addressDivision"
  | "district"
  | "thana"
  | "village"
  | "admissionStatus"
  | "admissionType";

// এই কয়টা কলাম ডিফল্টে দেখানো হয় (আগের আচরণ অপরিবর্তিত রাখতে) — বাকি সব
// কলাম "কলাম" মেনু থেকে ব্যবহারকারী নিজের প্রয়োজন মতো চালু করে নিতে পারবে।
const DEFAULT_VISIBLE_STUDENT_COLUMNS: StudentColumnKey[] = [
  "roll",
  "registration",
  "fatherName",
  "phone",
  "academicYear",
  "division",
  "currentClass",
  "status",
];

// Column labels come from studentsText.columns (current UI language).
const STUDENT_COLUMN_KEYS: StudentColumnKey[] = [
  "roll",
  "registration",
  "fatherName",
  "phone",
  "academicYear",
  "division",
  "currentClass",
  "status",
  "arabicName",
  "nid",
  "gender",
  "dob",
  "age",
  "bloodGroup",
  "residencyType",
  "isOrphan",
  "previousInstitution",
  "previousResult",
  "admissionDate",
  "fatherArabicName",
  "fatherNid",
  "fatherOccupation",
  "motherName",
  "motherNid",
  "motherOccupation",
  "guardianPhone2",
  "altGuardianName",
  "altGuardianNid",
  "altGuardianRelation",
  "altGuardianPhone",
  "altGuardianAddress",
  "referenceName",
  "referencePhone",
  "addressDivision",
  "district",
  "thana",
  "village",
  "admissionStatus",
  "admissionType",
];
/** Madrasa-only columns (Arabic names) - hidden from the menu/table/export elsewhere. */
const MADRASA_ONLY_COLUMNS = new Set<StudentColumnKey>(["arabicName", "fatherArabicName"]);

// Plain helpers (used during render, so getText reads the current UI language).
const txt = () => getText(studentsText);

const genderLabel = (v?: number | string | null) => {
  const n = Number(v);
  return n === 1 ? txt().male : n === 2 ? txt().female : txt().none;
};

const residencyLabel = (v?: number | string | null) => {
  const n = Number(v);
  return n === 1 ? txt().residential : n === 2 ? txt().nonResidential : txt().none;
};

const orphanLabel = (v?: number | string | null) => (Number(v) === 1 ? getText(commonText).yes : getText(commonText).no);

// Values are backend enums; only the displayed label is translated.
const admissionStatusLabel = (v?: string | null) =>
  v === "APPROVED" ? txt().approved : v === "REJECTED" ? txt().rejected : v === "PENDING" ? txt().pending : txt().none;

const admissionTypeLabel = (v?: string | null) =>
  v === "RE_ADMISSION" ? txt().readmission : v === "NEW" ? txt().newAdmission : txt().none;

const orNone = (v: unknown) => (v === null || v === undefined || v === "" ? txt().none : String(v));

type Division = {
  division_id: number;
  division_name_bn: string;
};

type ClassItem = {
  class_id: number;
  class_name_bn: string;
};

type Student = {
  id: number | string;
  image?: string | null;
  registration_no?: number | string | null;
  name_bn?: string;
  name?: string;
  father_name?: string;
  roll?: number | string;
  guardian_phone?: string;
  division_id?: number | string;
  class_id?: number | string;
  academic_year?: string;
  current_class?: string;
  class_name?: string;
  class?: string;
  is_active?: number;
  arabic_name?: string | null;
  nid?: string | null;
  gender?: number | string | null;
  dob?: string | null;
  age?: number | string | null;
  blood_group?: string | null;
  residency_type?: number | string | null;
  is_orphan?: number | string | null;
  previous_institution?: string | null;
  previous_result?: string | null;
  admission_date?: string | null;
  father_arabic_name?: string | null;
  father_nid?: string | null;
  father_occupation?: string | null;
  mother_name?: string | null;
  mother_nid?: string | null;
  mother_occupation?: string | null;
  guardian_phone_2?: string | null;
  alt_guardian_name?: string | null;
  alt_guardian_nid?: string | null;
  alt_guardian_relation?: string | null;
  alt_guardian_phone?: string | null;
  alt_guardian_address?: string | null;
  reference_name?: string | null;
  reference_phone?: string | null;
  division?: string | null;
  district?: string | null;
  thana?: string | null;
  village?: string | null;
  admission_status?: string | null;
  admission_type?: string | null;
  session_id?: number | string | null;
};

const StudentListPage = () => {
  const t = useText(studentsText);
  const c = useText(commonText);
  const lang = useLang();
  const isMadrasa = useIsMadrasa();
  const toBanglaDigits = (v: string | number) => localizeDigits(v, lang);
  // School/college/KG call the তালিমী মুরুব্বি columns রেফারেন্স.
  const columnLabel = (key: StudentColumnKey) =>
    !isMadrasa && key === "referenceName" ? t.referenceLabel
      : !isMadrasa && key === "referencePhone" ? t.referencePhoneLabel
      : t.columns[key];
  const studentColumns = useMemo(
    () =>
      STUDENT_COLUMN_KEYS.filter((key) => isMadrasa || !MADRASA_ONLY_COLUMNS.has(key)).map((key) => ({
        key,
        label: columnLabel(key),
      })),
    [t, isMadrasa],
  );
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // ফিল্টারগুলো URL-এ রাখা হয় (?session=&division=&class=&gender=&q=&page=&size=)
  // যাতে রিফ্রেশে টিকে থাকে এবং কপি-করা লিংক একই তালিকা দেখায়। প্রাথমিক মান
  // শুধু মাউন্টের সময় একবার পড়া হয় — এরপর state-ই সত্য, URL শুধু তার প্রতিফলন।
  // session=all মানে বিভাগ থাকা সত্ত্বেও "সব সেশন" ইচ্ছাকৃতভাবে বাছাই করা।
  const [initialParams] = useState(() => ({
    session: searchParams.get("session"),
    division: searchParams.get("division") || "",
    class: searchParams.get("class") || "",
    gender: searchParams.get("gender") || "",
    q: searchParams.get("q") || "",
    page: Math.max(1, Number(searchParams.get("page")) || 1),
    size: [20, 50, 100].includes(Number(searchParams.get("size")))
      ? Number(searchParams.get("size"))
      : 20,
  }));
  const urlSessionId = initialParams.session;
  const madrasaSlug = useAuthStore((s) => s.madrasaSlug) || "";

  const [students, setStudents] = useState<Student[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);

  // Starts true — the initial student fetch waits on the session lookup
  // (selectedSessionId === null) before firing, so the skeleton should stay
  // up through that gap instead of flashing "কোন ছাত্র পাওয়া যায়নি".
  const [loading, setLoading] = useState(true);
  const [classLoading, setClassLoading] = useState(false);
  const [error, setError] = useState("");
  const [bulkUpdateOpen, setBulkUpdateOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  const [search, setSearch] = useState(initialParams.q);
  const [selectedDivision, setSelectedDivision] = useState(initialParams.division);
  const [selectedClass, setSelectedClass] = useState(initialParams.class);
  const [selectedGender, setSelectedGender] = useState(initialParams.gender);

  // ডিফল্টে "সব সেশন" (কোনো ফিল্টার নয়) দেখানো হয় — null মানে সেশন তালিকা
  // এখনো লোড হচ্ছে (প্রথম fetch আটকে থাকে), লোড শেষ হলে "" (সব সেশন) বসে।
  const [sessions, setSessions] = useState<Session[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  // URL-এর ?session=<id> শুধু প্রথমবার প্রয়োগ হবে — এরপর বিভাগ-ভিত্তিক
  // অটো-সিলেক্ট ইফেক্ট যেন এটাকে বারবার ওভাররাইড করতে না পারে (নিচে দেখুন)।
  const urlSessionAppliedRef = useRef(false);

  const [pageSize, setPageSize] = useState(initialParams.size);
  const [currentPage, setCurrentPage] = useState(initialParams.page);

  const {
    visible: visibleColumns,
    order: columnOrder,
    toggle: toggleColumn,
    reset: resetColumns,
    move: moveColumn,
  } = useColumnVisibility<StudentColumnKey>(
    `student-list-columns:${madrasaSlug}`,
    STUDENT_COLUMN_KEYS,
    DEFAULT_VISIBLE_STUDENT_COLUMNS,
  );

  const normalizeArray = (payload: any) => {
    const data =
      payload?.data?.data ||
      payload?.data?.students ||
      payload?.data?.result ||
      payload?.data ||
      [];

    return Array.isArray(data) ? data : [];
  };

  // Waits for selectedSessionId to be resolved (null = sessions still
  // loading) so the very first fetch is already session-scoped instead of
  // pulling every student and then narrowing client-side.
  const loadStudents = useCallback(async () => {
    if (selectedSessionId === null) return;
    try {
      setLoading(true);
      setError("");

      const res = await cachedGet(selectedSessionId ? `/students?session_id=${selectedSessionId}` : "/students");
      setStudents(normalizeArray(res));
    } catch (err) {
      logger.error("LOAD STUDENTS ERROR:", err);
      setStudents([]);
      setError(getText(studentsText).loadFailed);
    } finally {
      setLoading(false);
    }
  }, [selectedSessionId]);

  const loadDivisions = useCallback(async () => {
    try {
      const res = await cachedGet("/madrasa-divisions");
      setDivisions(normalizeArray(res));
    } catch (err) {
      logger.error("DIVISION LOAD ERROR:", err);
      setDivisions([]);
    }
  }, []);

  // সব সেশন ড্রপডাউনে আসে — চলতি সেশন আগে, এরপর আগাম-ভর্তির (আগামী)
  // সেশন, তারপর পূর্বের সেশনগুলো (নতুন থেকে পুরনো)। আগে শুধু চলতি সেশন
  // দেখানো হতো, ফলে আগাম ভর্তি হওয়া বা প্রমোশন-না-পাওয়া ছাত্রদের সেশন
  // ধরে ফিল্টার করা যেত না।
  useEffect(() => {
    (async () => {
      try {
        const res = await cachedGet("/sessions");
        const allSessions = normalizeArray(res) as unknown as Session[];
        const rank = (s: Session) => (s.isActive ? 0 : s.isAdmissionOpen ? 1 : 2);
        // Array.sort is stable: the API's startDate-desc order holds within each rank.
        const list = [...allSessions].sort((a, b) => rank(a) - rank(b));

        setSessions(list);
      } catch (err) {
        logger.error("LOAD SESSIONS ERROR:", err);
        setSessions([]);
      } finally {
        setSessionsLoaded(true);
      }
    })();
  }, [urlSessionId]);

  // ডিফল্টে কোনো বিভাগ নির্বাচিত না থাকলে "সব সেশন" (কোনো ফিল্টার নয়)।
  // কোনো বিভাগ নির্বাচন করা হলে সেই বিভাগের চলমান সেশন স্বয়ংক্রিয়ভাবে বসে;
  // ব্যবহারকারী ম্যানুয়ালি সেশন বদলালে (বিভাগ না বদলানো পর্যন্ত) সেটা অপরিবর্তিত থাকে।
  useEffect(() => {
    if (!sessionsLoaded) return;

    // প্রথমবার সেশন লোড হওয়ার পর URL-এ ?session=<id> থাকলে সেটাই বসবে —
    // নিচের বিভাগ-ভিত্তিক ডিফল্ট লজিক এটাকে ওভাররাইড করবে না, শুধু একবারই।
    if (!urlSessionAppliedRef.current) {
      urlSessionAppliedRef.current = true;
      if (urlSessionId) {
        setSelectedSessionId(urlSessionId === "all" ? "" : urlSessionId);
        return;
      }
    }

    if (!selectedDivision) {
      setSelectedSessionId("");
      return;
    }
    const divisionIdNum = Number(selectedDivision);
    const current = sessions.find((s) => s.isActive && s.divisionId === divisionIdNum);
    setSelectedSessionId(current ? String(current.id) : "");
  }, [selectedDivision, sessions, sessionsLoaded, urlSessionId]);

  const loadClassesByDivision = async (divisionId: string, keepClass = false) => {
    if (!keepClass) setSelectedClass("");

    if (!divisionId) {
      setClasses([]);
      return;
    }

    try {
      setClassLoading(true);
      const res = await cachedGet(`/madrasa-classes?division_id=${divisionId}`);
      setClasses(normalizeArray(res));
    } catch (err) {
      logger.error("CLASS LOAD ERROR:", err);
      setClasses([]);
    } finally {
      setClassLoading(false);
    }
  };

  useEffect(() => {
    loadStudents();
    loadDivisions();
  }, [loadStudents, loadDivisions]);

  // URL থেকে বিভাগ এলে সেই বিভাগের শ্রেণি তালিকা লোড — URL-এর শ্রেণি বহাল রেখে।
  useEffect(() => {
    if (initialParams.division) loadClassesByDivision(initialParams.division, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getDivisionName = useCallback(
    (divisionId?: number | string) => {
      const division = divisions.find((item) => String(item.division_id) === String(divisionId));
      return division?.division_name_bn || txt().none;
    },
    [divisions],
  );

  const getClassName = useCallback(
    (classId?: number | string, fallback?: string) => {
      const classItem = classes.find((item) => String(item.class_id) === String(classId));
      return classItem?.class_name_bn || fallback || txt().none;
    },
    [classes],
  );

  // প্রতিটি টগল-করা কলামের প্লেইন টেক্সট মান বের করার ফাংশন — টেবিলের সেল এবং
  // এক্সেল/সিএসভি এক্সপোর্ট দুই জায়গাতেই ব্যবহার হয় (status বাদে, যেটা টেবিলে
  // রঙিন ব্যাজ হিসেবে দেখানো হয়)।
  const columnValueGetters: Record<StudentColumnKey, (s: Student) => string> = {
    roll: (s) => orNone(s.roll),
    registration: (s) => orNone(s.registration_no),
    fatherName: (s) => orNone(s.father_name),
    phone: (s) => orNone(s.guardian_phone),
    academicYear: (s) => orNone(s.academic_year),
    division: (s) => getDivisionName(s.division_id),
    currentClass: (s) => getClassName(s.class_id, s.current_class || s.class_name || s.class),
    status: (s) => studentStatusLabel(s.is_active),
    arabicName: (s) => orNone(s.arabic_name),
    nid: (s) => orNone(s.nid),
    gender: (s) => genderLabel(s.gender),
    dob: (s) => orNone(s.dob),
    age: (s) => orNone(s.age),
    bloodGroup: (s) => orNone(s.blood_group),
    residencyType: (s) => residencyLabel(s.residency_type),
    isOrphan: (s) => orphanLabel(s.is_orphan),
    previousInstitution: (s) => orNone(s.previous_institution),
    previousResult: (s) => orNone(s.previous_result),
    admissionDate: (s) => orNone(s.admission_date),
    fatherArabicName: (s) => orNone(s.father_arabic_name),
    fatherNid: (s) => orNone(s.father_nid),
    fatherOccupation: (s) => orNone(s.father_occupation),
    motherName: (s) => orNone(s.mother_name),
    motherNid: (s) => orNone(s.mother_nid),
    motherOccupation: (s) => orNone(s.mother_occupation),
    guardianPhone2: (s) => orNone(s.guardian_phone_2),
    altGuardianName: (s) => orNone(s.alt_guardian_name),
    altGuardianNid: (s) => orNone(s.alt_guardian_nid),
    altGuardianRelation: (s) => orNone(s.alt_guardian_relation),
    altGuardianPhone: (s) => orNone(s.alt_guardian_phone),
    altGuardianAddress: (s) => orNone(s.alt_guardian_address),
    referenceName: (s) => orNone(s.reference_name),
    referencePhone: (s) => orNone(s.reference_phone),
    addressDivision: (s) => orNone(s.division),
    district: (s) => orNone(s.district),
    thana: (s) => orNone(s.thana),
    village: (s) => orNone(s.village),
    admissionStatus: (s) => admissionStatusLabel(s.admission_status),
    admissionType: (s) => admissionTypeLabel(s.admission_type),
  };

  const tableColumnWidth = (key: StudentColumnKey) => {
    if (key === "roll") return "w-14 min-w-14 whitespace-nowrap";
    if (key === "registration" || key === "previousResult") return "w-24 min-w-24 whitespace-nowrap";
    if (key === "fatherName") return "w-52 min-w-48";
    if (key === "phone") return "w-40 min-w-36 whitespace-nowrap";
    return "";
  };

  // দৃশ্যমান কলামগুলো ব্যবহারকারীর ঠিক করা ক্রমে — টেবিলের হেডার/সেল এই ক্রমেই বসে।
  const orderedVisibleColumns = columnOrder.filter(
    (key) => visibleColumns.has(key) && (isMadrasa || !MADRASA_ONLY_COLUMNS.has(key)),
  );

  const filteredStudents = useMemo(() => {
    const searched = filterPeopleBySearch(students, search, (student) => ({
      text: [student.name_bn, student.name],
      registrationNo: student.registration_no,
      phones: [student.guardian_phone, student.guardian_phone_2, student.alt_guardian_phone, student.reference_phone],
    }));

    return searched.filter((student) => {
      const matchDivision =
        !selectedDivision || String(student.division_id) === String(selectedDivision);
      const matchClass = !selectedClass || String(student.class_id) === String(selectedClass);
      const matchGender = !selectedGender || String(student.gender) === String(selectedGender);
      return matchDivision && matchClass && matchGender;
    });
  }, [students, search, selectedDivision, selectedClass, selectedGender]);

  // ফিল্টার বদলালে আগের সিলেকশন (অন্য ভিউয়ের) যেন থেকে না যায়।
  useEffect(() => {
    setSelectedIds(new Set());
  }, [search, selectedDivision, selectedClass, selectedGender, selectedSessionId]);

  // ফিল্টার বা পেজ সাইজ বদলালে ১ নম্বর পাতায় ফিরে যাবে, নাহলে ফিল্টার করার পর
  // খালি পাতায় আটকে থাকতে পারে। প্রথমবার সেশন রেজল্ভ হওয়াটা "বদল" ধরা হয়
  // না — নাহলে URL-এর ?page= মাউন্টেই মুছে যেত।
  const filterKey = JSON.stringify([
    search,
    selectedDivision,
    selectedClass,
    selectedGender,
    selectedSessionId,
    pageSize,
  ]);
  const prevFilterKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (selectedSessionId === null) return;
    if (prevFilterKeyRef.current !== null && prevFilterKeyRef.current !== filterKey) {
      setCurrentPage(1);
    }
    prevFilterKeyRef.current = filterKey;
  }, [filterKey, selectedSessionId]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));

  // ফলাফল সংখ্যা কমে গেলে (যেমন বাল্ক ডিলিট) বর্তমান পাতা সীমার বাইরে চলে
  // যেতে পারে — শেষ বৈধ পাতায় নামিয়ে আনা হয়। লোড চলাকালীন (তালিকা খালি)
  // নয়, নাহলে URL-এর পাতা নম্বর ডেটা আসার আগেই ১-এ নেমে যেত।
  useEffect(() => {
    if (loading) return;
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages, loading]);

  // state → URL সিঙ্ক (replace, তাই history ভরে না)। সার্চ টাইপ করার সময়
  // প্রতি কি-স্ট্রোকে না লিখে সামান্য ডিবাউন্স। ডিফল্ট/খালি মান বাদ দেওয়া হয়;
  // অন্য অজানা query param থাকলে সেগুলো অক্ষত থাকে।
  useEffect(() => {
    if (selectedSessionId === null) return; // সেশন রেজল্ভের আগে URL-এর session মুছব না
    const timer = window.setTimeout(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          const put = (key: string, value: string) => {
            if (value) next.set(key, value);
            else next.delete(key);
          };
          // বিভাগ থাকলে ফাঁকা সেশন অটো-সিলেক্টে বদলে যায়, তাই "সব সেশন" স্পষ্টভাবে লেখা হয়।
          put("session", selectedSessionId || (selectedDivision ? "all" : ""));
          put("division", selectedDivision);
          put("class", selectedClass);
          put("gender", selectedGender);
          put("q", search.trim());
          put("page", currentPage > 1 ? String(currentPage) : "");
          put("size", pageSize !== 20 ? String(pageSize) : "");
          return next.toString() === prev.toString() ? prev : next;
        },
        { replace: true },
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    selectedSessionId,
    selectedDivision,
    selectedClass,
    selectedGender,
    search,
    currentPage,
    pageSize,
    setSearchParams,
  ]);

  const paginatedStudents = useMemo(
    () => filteredStudents.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filteredStudents, currentPage, pageSize],
  );

  const rangeStart = filteredStudents.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const rangeEnd = Math.min(currentPage * pageSize, filteredStudents.length);

  const allFilteredSelected =
    filteredStudents.length > 0 &&
    filteredStudents.every((student) => selectedIds.has(String(student.id)));

  const toggleSelectAll = () => {
    setSelectedIds(
      allFilteredSelected ? new Set() : new Set(filteredStudents.map((s) => String(s.id))),
    );
  };

  const toggleSelectOne = (id: string | number) => {
    const key = String(id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const statusBadge = (isActive?: number) => {
    const status = studentStatus(isActive);
    return (
      <span
        className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STUDENT_STATUS_BADGE_CLASS[status]}`}
      >
        {studentStatusLabel(isActive)}
      </span>
    );
  };

  const handleBulkDelete = () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    useConfirmStore.getState().show({
      title: t.trashTitle,
      message: t.trashMessage(toBanglaDigits(ids.length)),
      confirmText: t.sendToTrash,
      danger: true,
      onConfirm: async () => {
        try {
          setBulkBusy(true);
          await api.delete("/students/bulk", { data: { ids: ids.map(Number) } });
          useToastStore.getState().show(getText(studentsText).sentToTrash, "success");
          setStudents((prev) => prev.filter((s) => !selectedIds.has(String(s.id))));
          setSelectedIds(new Set());
        } catch (err) {
          logger.error("BULK DELETE STUDENTS ERROR:", err);
          useToastStore.getState().show(getText(commonText).deleteFailed, "error");
        } finally {
          setBulkBusy(false);
        }
      },
    });
  };

  // এক্সেল/সিএসভি এক্সপোর্টে সবসময় ছাত্রের সব তথ্য (কোন কলাম টেবিলে দেখানো
  // হচ্ছে তার উপর নির্ভর না করে) — নির্দিষ্ট কিছু কলামে সীমাবদ্ধ রাখা হয় না।
  const exportColumns = [
    { header: c.name, key: "name" },
    ...studentColumns.map((col) => ({ header: col.label, key: col.key })),
  ];

  const exportStudents = useMemo(() => {
    return filteredStudents.map((student) => {
      const row: Record<string, string> = {
        name: student.name_bn || student.name || txt().none,
      };
      studentColumns.forEach((col) => {
        row[col.key] = columnValueGetters[col.key](student);
      });
      return row;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredStudents, getDivisionName, getClassName, studentColumns]);

  return (
    <div className="flex min-h-full flex-col bg-gray-50 p-3 dark:bg-slate-950 sm:p-4 md:p-6">
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col">
        {/* Header */}
        <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-800 dark:text-slate-100 sm:text-2xl">{t.title}</h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">{t.totalStudents(toBanglaDigits(filteredStudents.length))}</p>
          </div>

          <button
            type="button"
            onClick={() => navigate(`/students/new`)}
            className="h-10 w-full rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 md:w-auto"
          >
            {t.newAdmission2}
          </button>
        </div>

        {/* Filters */}
        <div className="mb-4 rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:p-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <input
                type="text"
                placeholder={t.searchPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="col-span-full h-9 w-full rounded-md border border-gray-300 px-3 text-sm outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-[190px]"
              />

              {/* সেশন ফিল্টার — ডিফল্টে চলমান সেশন নির্বাচিত থাকে */}
              <FilterSelect
                value={selectedSessionId ?? ""}
                onChange={setSelectedSessionId}
                wrapperClassName="w-full sm:w-[125px]"
              >
                <option value="">{t.allSessions}</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.isActive ? ` (${t.sessionCurrentTag})` : s.isAdmissionOpen ? "" : ` (${t.sessionPastTag})`}
                  </option>
                ))}
              </FilterSelect>

              <FilterSelect
                value={selectedDivision}
                onChange={(value) => {
                  setSelectedDivision(value);
                  loadClassesByDivision(value);
                }}
                wrapperClassName="w-full sm:w-[125px]"
              >
                <option value="">{t.allDivisions}</option>

                {divisions.map((division) => (
                  <option key={division.division_id} value={division.division_id}>
                    {division.division_name_bn}
                  </option>
                ))}
              </FilterSelect>

              <FilterSelect
                value={selectedClass}
                onChange={setSelectedClass}
                disabled={!selectedDivision || classLoading}
                wrapperClassName="col-span-full w-full sm:col-auto sm:w-[150px]"
              >
                <option value="">
                  {classLoading
                    ? t.loadingClasses
                    : selectedDivision
                      ? t.allClasses
                      : t.selectDivisionFirst}
                </option>

                {classes.map((classItem) => (
                  <option key={classItem.class_id} value={classItem.class_id}>
                    {classItem.class_name_bn}
                  </option>
                ))}
              </FilterSelect>

              <FilterSelect value={selectedGender} onChange={setSelectedGender} wrapperClassName="w-full sm:w-auto">
                <option value="">{t.allGenders}</option>
                <option value={1}>{t.male}</option>
                <option value={2}>{t.female}</option>
              </FilterSelect>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-start gap-2 lg:justify-end">
              <button
                type="button"
                onClick={() => setBulkUpdateOpen(true)}
                className="h-9 rounded-md border border-blue-200 bg-blue-50 px-3 text-sm font-medium text-blue-700 transition hover:bg-blue-100 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-400 dark:hover:bg-blue-950/50"
              >
                {t.bulkUpdate}
              </button>

              <ColumnVisibilityMenu
                columns={studentColumns}
                visible={visibleColumns}
                onToggle={toggleColumn}
                onReset={resetColumns}
                order={columnOrder}
                onMove={moveColumn}
              />

              <DataExportPrintActions
                title={t.title}
                fileName="student-list"
                columns={exportColumns}
                data={exportStudents}
                hidePrintOptions
              />
            </div>
          </div>
        </div>

        {selectedIds.size > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-900/50 dark:bg-red-950/20">
            <p className="text-sm font-medium text-red-700 dark:text-red-400">
              {t.selectedN(toBanglaDigits(selectedIds.size))}
            </p>
            <button
              type="button"
              onClick={handleBulkDelete}
              disabled={bulkBusy}
              className="h-9 rounded-md bg-red-600 px-4 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-60"
            >
              {bulkBusy ? t.sending : t.sendToTrash}
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400">
            {error}
          </div>
        )}

        {/* Loading state */}
        {loading ? (
          <SkeletonTable rows={8} columns={3 + visibleColumns.size} />
        ) : filteredStudents.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
            {t.noStudents}
          </div>
        ) : (
          <>
            {/* Mobile / tablet: card list (below md) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:hidden">
              {paginatedStudents.map((student) => (
                <div
                  key={student.id}
                  className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="mb-3 flex items-start justify-between gap-2 border-b border-gray-100 pb-3 dark:border-slate-800">
                    <div className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(String(student.id))}
                        onChange={() => toggleSelectOne(student.id)}
                        className="mt-1 h-4 w-4 rounded border-gray-300 dark:border-slate-600"
                      />
                      <div className="flex min-w-0 items-start gap-3">
                        {student.image ? (
                          <img
                            src={student.image}
                            alt={student.name_bn || student.name || t.none}
                            className="h-12 w-12 shrink-0 rounded-full border border-gray-200 object-cover dark:border-slate-700"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                            <UserRound size={23} strokeWidth={1.6} aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0">
                        <p className="text-base font-semibold text-gray-800 dark:text-slate-100">
                          {student.name_bn || student.name || t.none}
                        </p>
                        <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
                          {t.registrationLabel} {student.registration_no || t.none}
                        </p>
                        <div className="mt-1">{statusBadge(student.is_active)}</div>
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-400">
                      {t.roll(String(student.roll || t.none))}
                    </span>
                  </div>

                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                    <div>
                      <dt className="text-xs text-gray-400 dark:text-slate-500">{t.columns.fatherName}</dt>
                      <dd className="text-gray-700 dark:text-slate-300">{student.father_name || t.none}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-gray-400 dark:text-slate-500">{t.columns.phone}</dt>
                      <dd className="text-gray-700 dark:text-slate-300">{student.guardian_phone || t.none}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-gray-400 dark:text-slate-500">{t.columns.academicYear}</dt>
                      <dd className="text-gray-700 dark:text-slate-300">{student.academic_year || t.none}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-gray-400 dark:text-slate-500">{t.columns.division}</dt>
                      <dd className="text-gray-700 dark:text-slate-300">{getDivisionName(student.division_id)}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-xs text-gray-400 dark:text-slate-500">{t.columns.currentClass}</dt>
                      <dd className="text-gray-700 dark:text-slate-300">
                        {getClassName(
                          student.class_id,
                          student.current_class || student.class_name || student.class,
                        )}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(studentPath(student))}
                      className="flex-1 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-700"
                    >
                      {t.profile}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop / large tablet: table (md and up) */}
            <div className="hidden overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900 md:block">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[960px] border-collapse text-center">
                  <thead className="bg-blue-800 text-sm text-white">
                    <tr>
                      <th className="border px-2 py-1.5 dark:border-slate-700">
                        <input
                          type="checkbox"
                          checked={allFilteredSelected}
                          onChange={toggleSelectAll}
                          className="h-4 w-4 rounded border-gray-300 dark:border-slate-600"
                        />
                      </th>
                      <th className="border px-2 py-1.5 dark:border-slate-700">ছবি</th>
                      <th className="border px-2 py-1.5 dark:border-slate-700">{c.name}</th>
                      {orderedVisibleColumns.map((key) => (
                        <th key={key} className={`border px-2 py-1.5 dark:border-slate-700 ${tableColumnWidth(key)}`}>
                          {columnLabel(key)}
                        </th>
                      ))}
                      <th className="border px-2 py-1.5 dark:border-slate-700">{c.actions}</th>
                    </tr>
                  </thead>

                  <tbody className="text-sm">
                    {paginatedStudents.map((student) => (
                      <tr key={student.id} className="border-t leading-5 transition hover:bg-blue-50/60 dark:border-slate-700 dark:hover:bg-slate-800">
                        <td className="border px-2 py-1 dark:border-slate-700">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(String(student.id))}
                            onChange={() => toggleSelectOne(student.id)}
                            className="h-4 w-4 rounded border-gray-300 dark:border-slate-600"
                          />
                        </td>

                        <td className="border px-2 py-1 dark:border-slate-700">
                          <div className="flex justify-center">
                            {student.image ? (
                              <img
                                src={student.image}
                                alt={student.name_bn || student.name || t.none}
                                className="h-8 w-8 shrink-0 rounded-full border border-gray-200 object-cover dark:border-slate-700"
                                loading="lazy"
                              />
                            ) : (
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                                <UserRound size={16} strokeWidth={1.6} aria-hidden="true" />
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="border px-2 py-1 text-left font-medium text-gray-800 dark:border-slate-700 dark:text-slate-100">
                          {student.name_bn || student.name || t.none}
                        </td>

                        {orderedVisibleColumns.map((key) => (
                          <td key={key} className={`border px-2 py-1 dark:border-slate-700 ${tableColumnWidth(key)}`}>
                            {key === "status" ? statusBadge(student.is_active) : key === "phone" && student.guardian_phone ? (
                              <a
                                href={`tel:${student.guardian_phone.replace(/[^\d+]/g, "")}`}
                                className="font-medium text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900 dark:text-blue-300 dark:decoration-blue-700 dark:hover:text-blue-200"
                              >
                                {columnValueGetters[key](student)}
                              </a>
                            ) : columnValueGetters[key](student)}
                          </td>
                        ))}

                        <td className="border px-2 py-1 dark:border-slate-700">
                          <div className="flex justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => navigate(studentPath(student))}
                              className="rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-blue-700"
                            >
                              {t.profile}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* বাকি জায়গাটুকু খালি স্পেসার — তালিকা ছোট হলেও পেজিনেশন বার সবসময়
                স্ক্রিনের একদম নিচেই বসবে, মাঝে ফাঁকা জায়গা থাকবে */}
            <div className="flex-1" />

            {/* Pagination — ২০/৫০/১০০ জন করে পাতায় দেখায়, বাকিরা Prev/Next দিয়ে */}
            <div className="mt-3 flex flex-col items-center justify-between gap-2 rounded-lg bg-white px-3 py-1.5 shadow-sm dark:bg-slate-900 sm:flex-row">
              <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-slate-400">
                <span>
                  {t.showing(toBanglaDigits(rangeStart), toBanglaDigits(rangeEnd), toBanglaDigits(filteredStudents.length))}
                </span>
                <select
                  value={pageSize}
                  onChange={(event) => setPageSize(Number(event.target.value))}
                  className="h-6 rounded-md border border-gray-300 px-1.5 text-xs outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {[20, 50, 100].map((size) => (
                    <option key={size} value={size}>
                      {t.perPage(toBanglaDigits(size))}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="h-6 rounded-md border border-gray-300 px-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {t.prevPage}
                </button>
                <span className="text-xs text-gray-600 dark:text-slate-400">
                  {t.pageOf(toBanglaDigits(currentPage), toBanglaDigits(totalPages))}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="h-6 rounded-md border border-gray-300 px-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {t.nextPage}
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <BulkUpdateModal
        open={bulkUpdateOpen}
        students={filteredStudents as unknown as StudentFullRecord[]}
        divisions={divisions}
        classes={classes}
        onClose={() => setBulkUpdateOpen(false)}
        onSuccess={loadStudents}
      />
    </div>
  );
};

export default StudentListPage;
