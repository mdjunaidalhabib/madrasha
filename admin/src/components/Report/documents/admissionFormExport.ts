import type { ReportColumn } from "../../../features/reports/types";
import { admissionFormSheetText } from "./admissionFormSheet.text";

type Row = Record<string, any>;
type SheetText = (typeof admissionFormSheetText)["bn"];

/** ফরমের লেবেল থেকে শেষের ":" / "-" বাদ দিয়ে কলাম-নাম। */
const head = (label: string) => label.replace(/\s*[:\-–]\s*$/, "").trim();

const dateText = (value: unknown) => {
  if (!value) return "";
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(value);
};

/**
 * "ভর্তি ফরম" রিপোর্টের Excel: ফরমে যত ঘর আছে সব কলাম হিসেবে (রিপোর্টের
 * নিজস্ব কলামগুলো আগে, বাকিগুলো ফরমের ক্রমে)। কোড-মান (লিঙ্গ ১/২, এতিম, আবাসন,
 * ভর্তির ধরন) পড়ার মতো লেখায়, তারিখ দিন/মাস/বছর।
 */
export const buildAdmissionFormExport = (
  baseColumns: ReportColumn[],
  rows: Row[],
  t: SheetText,
  isMadrasa: boolean,
): { columns: ReportColumn[]; rows: Row[] } => {
  const extra: ReportColumn[] = [
    ...(isMadrasa ? [{ header: head(t.nameAr), key: "arabic_name" }] : []),
    { header: head(t.nameEn), key: "name_en" },
    { header: head(t.birthReg), key: "nid" },
    { header: head(t.dob), key: "x_dob" },
    { header: head(t.age), key: "age" },
    { header: head(t.gender), key: "x_gender" },
    { header: head(t.bloodGroup), key: "blood_group" },
    { header: head(t.orphan), key: "x_orphan" },
    { header: head(t.residency), key: "x_residency" },
    { header: head(t.fatherName), key: "father_name" },
    { header: t.xFatherNid, key: "father_nid" },
    { header: t.xFatherOccupation, key: "father_occupation" },
    { header: head(t.motherName), key: "mother_name" },
    { header: t.xMotherNid, key: "mother_nid" },
    { header: t.xMotherOccupation, key: "mother_occupation" },
    { header: head(t.guardianMobile), key: "guardian_phone" },
    { header: head(t.altMobile), key: "guardian_phone_2" },
    { header: t.xAltGuardianName, key: "alt_guardian_name" },
    { header: t.xAltGuardianRelation, key: "alt_guardian_relation" },
    { header: t.xAltGuardianNid, key: "alt_guardian_nid" },
    { header: t.xAltGuardianPhone, key: "alt_guardian_phone" },
    { header: t.xAltGuardianAddress, key: "alt_guardian_address" },
    { header: head(t.village), key: "village" },
    { header: head(t.thana), key: "thana" },
    { header: head(t.district), key: "district" },
    { header: head(t.addrDivision), key: "x_address_division" },
    { header: isMadrasa ? t.xTalimiName : t.xReferenceName, key: "reference_name" },
    { header: isMadrasa ? t.xTalimiPhone : t.xReferencePhone, key: "reference_phone" },
    { header: head(t.previousInstitution), key: "previous_institution" },
    { header: head(t.previousClass), key: "previous_class_name" },
    { header: head(t.previousResult), key: "previous_result" },
    { header: head(t.session), key: "academic_year" },
    { header: head(t.admissionType), key: "x_admission_type" },
    { header: head(t.admissionDate), key: "x_admission_date" },
  ];

  const have = new Set(baseColumns.map((c) => c.key));
  const columns = [...baseColumns, ...extra.filter((c) => !have.has(c.key))];

  const mapped = rows.map((row) => ({
    ...row,
    x_dob: dateText(row.date_of_birth ?? row.dob),
    x_gender: Number(row.gender) === 1 ? t.male : Number(row.gender) === 2 ? t.female : "",
    x_orphan: row.is_orphan === null || row.is_orphan === undefined ? "" : Number(row.is_orphan) === 1 ? t.yes : t.no,
    x_residency: Number(row.residency_type) === 1 ? t.residential : Number(row.residency_type) === 2 ? t.nonResidential : "",
    x_address_division: row.admin_division ?? row.division ?? "",
    x_admission_type: row.admission_type === "NEW" ? t.newStudent : row.admission_type === "RE_ADMISSION" ? t.oldStudent : "",
    x_admission_date: dateText(row.admission_date),
  }));

  return { columns, rows: mapped };
};
