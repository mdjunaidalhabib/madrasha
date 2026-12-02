import { useEffect, type CSSProperties, type ReactNode } from "react";
import { usePrintText } from "@madrasha/shared-ui/src/i18n";
import { toBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import { useBrandingStore } from "../../../store/brandingStore";
import { admissionFormSheetText } from "./admissionFormSheet.text";
import "./admission-form.css";

type Row = Record<string, any>;

export type AdmissionFormSheetProps = {
  /** শিক্ষার্থীর রো - রিপোর্ট রো (student_name, date_of_birth ...) বা প্রোফাইল রেকর্ড (name_bn, dob ...), দুটোই চলে। */
  row?: Row;
  /** true = ফাঁকা ফরম (সব ঘর হাতে পূরণের জন্য ফাঁকা), false = শিক্ষার্থীর তথ্যসহ। */
  blank?: boolean;
  /** প্রতিষ্ঠানের নাম বাদ দিয়ে অন্য নাম দেখাতে চাইলে (ডিফল্ট: ব্র্যান্ডিং সেটিংস)। */
  madrasaName?: string;
  /**
   * "fill" (ডিফল্ট) = রিপোর্টের পাতা ভরে (পাতার মার্জিনই একমাত্র ফাঁকা, ডিফল্ট ০);
   * "a4" = নিজেই ২১০×২৯৭মিমি (শিক্ষার্থী প্রোফাইলের সরাসরি প্রিন্ট)।
   */
  size?: "fill" | "a4";
};

/** রিপোর্ট রো ও প্রোফাইল রেকর্ডের ভিন্ন ফিল্ড-নাম এক জায়গায় মিলিয়ে নেওয়া। */
const normalizeRow = (row: Row): Row => ({
  ...row,
  student_name: row.student_name ?? row.name_bn,
  date_of_birth: row.date_of_birth ?? row.dob,
  class_name: row.class_name ?? row.current_class,
  division_name: row.division_name ?? row.academic_division,
});

// Palette sampled from the madrasa's approved paper form.
const BLUE = "#17709c";
const BLUE_DARK = "#1b5d86";
const PAGE_BG = "#d4e8f4";
const PANEL_BG = "#e6f2fa";
const LINE = "#3b4a57";

// Force backgrounds to print (browsers drop them by default) and make the
// headless-PDF export keep the colours too.
const EXACT: CSSProperties = { WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" } as CSSProperties;

const dateText = (value: unknown) => {
  if (!value) return "";
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? toBanglaDigits(`${m[3]}/${m[2]}/${m[1]}`) : String(value);
};

const ageOf = (row: Row) => {
  if (row.age) return toBanglaDigits(row.age);
  const m = String(row.date_of_birth || row.dob || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "";
  const now = new Date();
  let years = now.getFullYear() - Number(m[1]);
  if (now.getMonth() + 1 < Number(m[2]) || (now.getMonth() + 1 === Number(m[2]) && now.getDate() < Number(m[3]))) {
    years -= 1;
  }
  return years >= 0 ? toBanglaDigits(years) : "";
};

const Check = ({ on, label }: { on?: boolean; label: string }) => (
  <span className="inline-flex items-center gap-1.5">
    <span
      className="inline-flex h-[11px] w-[11px] items-center justify-center border text-[9px] font-bold leading-none"
      style={{ borderColor: LINE }}
    >
      {on ? "✓" : ""}
    </span>
    {label}
  </span>
);

/** One "label ........ value" slot; the dotted line stretches to fill. */
const Field = ({ label, value, className = "" }: { label: ReactNode; value?: ReactNode; className?: string }) => (
  <div className={`flex min-w-0 items-end gap-1 ${className}`}>
    <span className="shrink-0 font-semibold">{label}</span>
    <span
      className="min-h-[1.15em] flex-1 truncate border-b border-dotted px-1 leading-tight"
      style={{ borderColor: LINE }}
    >
      {value}
    </span>
  </div>
);

const Pair = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-x-4" style={{ gridTemplateColumns: "1.35fr 1fr" }}>
    {children}
  </div>
);

const Dots = ({ className = "" }: { className?: string }) => (
  <span className={`inline-block h-[1.1em] border-b border-dotted ${className}`} style={{ borderColor: LINE }} />
);

const SignLine = ({ label, className = "" }: { label: string; className?: string }) => (
  <div className={`text-center ${className}`}>
    <div className="border-t border-dotted pt-0.5" style={{ borderColor: LINE }}>
      {label}
    </div>
  </div>
);

const FeeBox = ({ label }: { label: string }) => (
  <span className="inline-flex items-center gap-1">
    <span>{label}</span>
    <span className="inline-block h-[16px] w-[38px] border bg-white" style={{ borderColor: "#9aa8b4", ...EXACT }} />
  </span>
);

const AdmissionFormSheet = ({ row: rawRow = {}, blank = false, madrasaName, size = "fill" }: AdmissionFormSheetProps) => {
  const row = normalizeRow(rawRow);
  const t = usePrintText(admissionFormSheetText);
  const branding = useBrandingStore((s) => s.branding);
  const fetchBranding = useBrandingStore((s) => s.fetchBranding);
  useEffect(() => {
    fetchBranding();
  }, [fetchBranding]);

  // Blank form = every data slot empty; filled form = student's own data.
  const d = (key: string) => (blank ? "" : row[key] ?? "");
  const hasGuardian = !blank && (row.alt_guardian_name || row.father_name);
  const altGuardian = !blank && !!row.alt_guardian_name;
  const guardianName = altGuardian ? row.alt_guardian_name : hasGuardian ? row.father_name : "";
  const guardianRelation = altGuardian ? row.alt_guardian_relation : hasGuardian ? t.father : "";
  const guardianOccupation = altGuardian ? "" : d("father_occupation");
  const guardianAddress = altGuardian
    ? row.alt_guardian_address
    : [row.village, row.thana, row.district].filter(Boolean).join(", ");
  const phone = d("guardian_phone");
  const division = blank ? "" : [row.division_name, row.class_name].filter(Boolean).join(" - ");

  const phones = (branding?.phones ?? []).filter(Boolean).join(", ");
  const photo = !blank && row.image ? String(row.image) : "";

  return (
    <div
      className={`admission-sheet admission-sheet--${size} flex flex-col overflow-hidden text-[12.5px] leading-snug text-slate-900`}
      style={{ background: PAGE_BG, ...EXACT }}
    >
      {/* ===== Letterhead ===== */}
      <div className="relative shrink-0 text-white" style={{ background: BLUE, height: "44mm", ...EXACT }}>
        <div className="flex h-full items-center gap-4 px-[8mm]">
          <div
            className="flex h-[26mm] w-[26mm] shrink-0 items-center justify-center overflow-hidden rounded-full bg-white"
            style={EXACT}
          >
            {branding?.report_logo && <img src={branding.report_logo} alt="" className="h-full w-full object-contain p-1" />}
          </div>
          <div className="min-w-0 flex-1 text-center">
            <div className="text-[27px] font-bold leading-tight">{madrasaName || branding?.name}</div>
            {branding?.address && <div className="mt-1 text-[12.5px] leading-tight">{branding.address}</div>}
            {phones && <div className="text-[12px] leading-tight">{toBanglaDigits(phones)}</div>}
          </div>
          <div
            className="flex h-[30mm] w-[26mm] shrink-0 items-center justify-center overflow-hidden bg-white"
            style={EXACT}
          >
            {photo && <img src={photo} alt="" className="h-full w-full object-cover" />}
          </div>
        </div>
      </div>

      {/* ===== Body ===== */}
      <div className="flex min-h-0 flex-1 flex-col px-[8mm] pb-[5mm]">
        {/* Title ribbon */}
        <div className="flex shrink-0 justify-center pt-[3mm]">
          <div
            className="px-14 py-1 text-center text-[18px] font-bold text-white"
            style={{
              background: BLUE_DARK,
              clipPath: "polygon(0 0, 100% 0, 94% 50%, 100% 100%, 0 100%, 6% 50%)",
              ...EXACT,
            }}
          >
            {t.ribbon}
          </div>
        </div>

        {/* Form no. / type checks / admission no. */}
        <div className="mt-[2mm] flex shrink-0 items-center justify-between">
          <div className="flex h-[7mm] w-[48mm] items-center border-r-[3px] bg-white px-2" style={{ borderColor: BLUE, ...EXACT }}>
            <span className="font-semibold">{t.formNo}</span>
          </div>
          <div className="flex gap-10">
            <div className="flex flex-col gap-1">
              <Check on={!blank && row.residency_type === 1} label={t.residential} />
              <Check on={!blank && row.admission_type !== "RE_ADMISSION" && !!row.admission_type} label={t.newStudent} />
            </div>
            <div className="flex flex-col gap-1">
              <Check on={!blank && row.residency_type === 2} label={t.nonResidential} />
              <Check on={!blank && row.admission_type === "RE_ADMISSION"} label={t.oldStudent} />
            </div>
          </div>
          <div className="flex h-[7mm] w-[48mm] items-center border-r-[3px] bg-white px-2" style={{ borderColor: BLUE, ...EXACT }}>
            <span className="font-semibold">{t.admissionNo}</span>
            {!blank && row.registration_no && <span className="ms-1">{toBanglaDigits(row.registration_no)}</span>}
          </div>
        </div>

        {/* Salutation + undertaking text */}
        <div className="mt-[3mm] shrink-0 text-[12.5px] leading-[1.55]">
          <p>{t.salutation}</p>
          <p>{t.greeting}</p>
          <p className="text-justify">{t.body}</p>
        </div>

        {/* ===== Fields panel ===== */}
        <div
          className="mt-[3mm] flex min-h-0 flex-1 flex-col justify-between rounded-2xl px-[4mm] py-[3mm]"
          style={{ background: PANEL_BG, ...EXACT }}
        >
          <Pair>
            <Field label={t.studentName} value={d("student_name")} />
            <Field label={t.age} value={blank ? "" : ageOf(row)} />
          </Pair>
          <Pair>
            <Field label={t.dob} value={dateText(blank ? "" : row.date_of_birth)} />
            <Field label={t.birthReg} value={d("nid") && toBanglaDigits(d("nid"))} />
          </Pair>
          <Pair>
            <Field label={t.fatherName} value={d("father_name")} />
            <Field label={t.occupation} value={d("father_occupation")} />
          </Pair>
          <Pair>
            <Field label={t.motherName} value={d("mother_name")} />
            <Field label={t.occupation} value={d("mother_occupation")} />
          </Pair>
          <Pair>
            <Field label={t.permanentAddress} value={d("village")} />
            <Field label={t.postOffice} />
          </Pair>
          <Pair>
            <Field label={t.thana} value={d("thana")} />
            <Field label={t.district} value={d("district")} />
          </Pair>
          <Pair>
            <Field label={t.temporaryAddress} />
            <Field label={t.postOffice} />
          </Pair>
          <Pair>
            <Field label={t.thana} />
            <Field label={t.district} />
          </Pair>
          <Field label={t.mobile} value={phone && toBanglaDigits(phone)} />
          <div className="grid gap-x-4" style={{ gridTemplateColumns: "1.6fr 1fr 1fr" }}>
            <Field label={t.guardianName} value={guardianName} />
            <Field label={t.relation} value={guardianRelation} />
            <Field label={t.occupation} value={guardianOccupation} />
          </div>
          <Field label={t.address} value={guardianAddress} />
          <div className="grid gap-x-4" style={{ gridTemplateColumns: "1.6fr 1fr" }}>
            <Field label={t.localGuardian} />
            <Field label={t.signature} />
          </div>
          <Field label={t.previousInstitution} value={d("previous_institution")} />
          <Field label={t.desiredDivision} value={division} />
        </div>

        {/* ===== Office section ===== */}
        <div className="mt-[3mm] shrink-0 text-[10.5px] leading-[1.5]">
          <div className="flex items-center gap-2">
            <div className="h-px flex-1" style={{ background: BLUE, ...EXACT }} />
            <span
              className="rounded-md px-4 py-0.5 text-[12.5px] font-bold text-white"
              style={{ background: BLUE, ...EXACT }}
            >
              {t.officeRibbon}
            </span>
            <div className="h-px flex-1" style={{ background: BLUE, ...EXACT }} />
          </div>

          <div className="mt-2 flex items-end gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-end gap-1 whitespace-nowrap">
                <span>{t.oldNote}</span>
                <Dots className="flex-1" />
                <span>{t.requested}</span>
              </div>
              <div className="flex items-end gap-1 whitespace-nowrap">
                <span>{t.newNote}</span>
                <Dots className="flex-1" />
                <span>{t.requested}</span>
              </div>
            </div>
            <SignLine label={t.educationSecretarySign} className="w-[38mm] shrink-0" />
          </div>

          <div className="mt-2 flex items-end gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-end gap-1 whitespace-nowrap">
                <span>{t.examinerLine1Pre}</span>
                <Dots className="flex-1" />
                <span>{t.examinerLine1Mid}</span>
                <Dots className="w-[18mm]" />
                <span>{t.examinerLine1Post}</span>
              </div>
              <div className="flex items-end gap-1 whitespace-nowrap">
                <span>{t.examinerLine2Pre}</span>
                <Dots className="flex-1" />
                <span>{t.examinerLine2Mid}</span>
                <Dots className="flex-1" />
              </div>
              <div>{t.examinerLine3}</div>
            </div>
            <SignLine label={t.examinerSign} className="w-[38mm] shrink-0" />
          </div>

          <div className="mt-2 flex items-end gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="font-semibold">{t.approvalTitle}</div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-nowrap">
                <FeeBox label={t.admissionFee} />
                <FeeBox label={t.monthlySalary} />
                <FeeBox label={t.food} />
                <FeeBox label={t.residentialFee} />
                <FeeBox label={t.others} />
              </div>
              <div className="flex items-end gap-1">
                <span>{t.admittedPre}</span>
                <span className="inline-block min-w-[55mm] border-b border-dotted" style={{ borderColor: LINE }}>&nbsp;</span>
                <span>{t.admittedPost}</span>
              </div>
            </div>
            <SignLine label={t.headSign} className="w-[38mm] shrink-0" />
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * "ভর্তি ফরম" - the madrasa's printed admission form (blue letterhead design).
 *
 * THE single source of the form's look: the "ডকুমেন্ট সমূহ" report
 * (AdmissionFormList, filled + blank) and the student-profile print button
 * (AdmissionFormDocument) both render this component, so editing this file
 * (or admissionFormSheet.text.ts for the wording) changes every printout.
 * Branding (logo/name/address/phones) comes from the institution settings.
 */
export default AdmissionFormSheet;
