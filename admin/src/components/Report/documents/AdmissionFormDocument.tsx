import { useEffect, type CSSProperties, type ReactNode } from "react";
import { useReportText } from "../useReportText";
import { useIsMadrasa, usePrintLang, usePrintText } from "@madrasha/shared-ui/src/i18n";
import { useBrandingStore } from "../../../store/brandingStore";
import { admissionFormText } from "./admissionForm.text";

type AdmissionFormLabels = typeof admissionFormText.bn;

type Props = {
  row: Record<string, any>;
  madrasaName?: string;
};

// ঐতিহ্যবাহী ইসলামিক রঙ - সব ডকুমেন্টের (আইডি কার্ড/প্রবেশপত্র/সনদ) ডিজাইন-ভাষার সাথে মেলানো
// (দেখুন packages/shared-ui/.../DocumentDesigner/builtin/heritage.ts)।
const C = {
  green: "#008b50",
  greenMid: "#006b49",
  greenSoft: "#e3f4fb",
  gold: "#d2aa32",
  goldLight: "#e3c36b",
  cream: "#f3fbff",
  ink: "#263746",
  muted: "#526777",
};

/** ছাপার সময় ব্যাকগ্রাউন্ড রং ও গ্রেডিয়েন্ট বাদ না পড়ার জন্য। */
const EXACT: CSSProperties = { WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" } as CSSProperties;

const genderLabel = (t: AdmissionFormLabels, g?: number | null) => (g === 1 ? t.male : g === 2 ? t.female : "");
const residencyLabel = (t: AdmissionFormLabels, v?: number | null) =>
  v === 1 ? t.residential : v === 2 ? t.nonResidential : "";
const admissionTypeLabel = (t: AdmissionFormLabels, v?: string) =>
  v === "RE_ADMISSION" ? t.readmission : t.newAdmission;
const dateOnly = (v?: string | null) => (v ? String(v).slice(0, 10) : null);

const Star = ({ size = 10, color = C.green, className = "" }: { size?: number; color?: string; className?: string }) => (
  <span className={`relative inline-block shrink-0 ${className}`} style={{ width: size, height: size, ...EXACT }} aria-hidden="true">
    <span className="absolute inset-0" style={{ background: color, ...EXACT }} />
    <span className="absolute inset-0 rotate-45" style={{ background: color, ...EXACT }} />
  </span>
);

/** Compact form row with a highlighted label and a ruled value area. */
const Field = ({ label, value, className = "" }: { label: string; value?: string | number | null; className?: string }) => (
  <div className={`grid min-w-0 grid-cols-[minmax(25mm,34%)_1fr] items-stretch ${className}`}>
    <div className="flex items-center border border-r-0 px-1.5 py-1 text-[9px] font-semibold leading-tight" style={{ borderColor: "#a9d4df", background: "transparent", color: C.ink, ...EXACT }}>
      {label}
    </div>
    <div className="min-h-[24px] border px-1.5 py-1.5 text-[10.5px] font-medium leading-tight" style={{ borderColor: "#a9d4df", color: C.ink, background: "rgba(255,255,255,.82)", ...EXACT }}>
      {value || value === 0 ? value : " "}
    </div>
  </div>
);

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-2.5 break-inside-avoid">
    <div className="flex items-center gap-1.5 border-b-2 px-1.5 py-1" style={{ background: "rgba(0,139,80,.1)", borderColor: C.green, ...EXACT }}>
      <Star size={7} color={C.green} />
      <h4 className="text-[11px] font-bold" style={{ color: C.greenMid }}>
        {title}
      </h4>
    </div>
    <div className="mt-1.5 grid grid-cols-2 gap-x-2.5 gap-y-1.5">{children}</div>
  </section>
);

const SignBlock = ({ label, muted = false }: { label: string; muted?: boolean }) => (
  <div className="w-[48mm] text-center">
    <div className="h-7 border-b" style={{ borderColor: muted ? "#cbd5e1" : C.green, borderStyle: muted ? "dashed" : "solid" }} />
    <div className="mt-1 text-[10px] font-semibold" style={{ color: muted ? "#94a3b8" : C.green }}>
      {label}
    </div>
  </div>
);

/**
 * A single printable admission-form document for one student, whether the
 * admission is still PENDING, was REJECTED, or is APPROVED. Rendered via
 * AdmissionFormPrintButton inside a `.print-area` so it only appears while
 * printing (see index.css's `@media print` `.print-area` rule).
 *
 * ডিজাইন: ঐতিহ্যবাহী ইসলামিক - দ্বৈত সবুজ-সোনালি ফ্রেম ও কোণায় তারকা, বিসমিল্লাহ,
 * লোগো + প্রতিষ্ঠানের নাম, ডানে পাসপোর্ট-ছবির ঘর, সবুজ ফিতা-শিরোনাম, সেকশন-ভিত্তিক তথ্য,
 * অঙ্গীকারনামা ও তিন স্বাক্ষর। A4 এক পাতায় আঁটে।
 */
const AdmissionFormDocument = ({ row, madrasaName }: Props) => {
  const isApproved = row.admission_status === "APPROVED";
  const isRejected = row.admission_status === "REJECTED";
  const t = usePrintText(admissionFormText);
  const r = useReportText();
  const { lang, dir } = usePrintLang();
  const isMadrasa = useIsMadrasa();

  const branding = useBrandingStore((s) => s.branding);
  const fetchBranding = useBrandingStore((s) => s.fetchBranding);
  useEffect(() => {
    fetchBranding();
  }, [fetchBranding]);

  const name = madrasaName || branding?.name || "";
  const address = branding?.address || "";
  const logo = branding?.report_logo || "";
  const status = isApproved ? t.approved : isRejected ? t.rejected : t.pending;

  return (
    <div lang={lang} dir={dir} className="print-page-break bg-white" style={EXACT}>
      <div className="relative overflow-hidden border-[2px] p-[2px]" style={{ borderColor: C.greenMid, background: C.cream, ...EXACT }}>
        <div className="relative overflow-hidden border" style={{ borderColor: "#95c7d5", background: "linear-gradient(145deg,#f8fdff 0%,#e4f5fc 52%,#f8fdff 100%)", ...EXACT }}>
          <div className="absolute inset-0 opacity-[0.12]" style={{ backgroundImage: "repeating-linear-gradient(135deg, transparent 0 15px, #49a8ba 16px 17px, transparent 18px 32px)", ...EXACT }} aria-hidden="true" />

          <header className="relative px-4 pb-2 pt-2 text-center text-white" style={{ background: "linear-gradient(120deg,#008b50,#0aa05b,#008b50)", ...EXACT }}>
            <div className="grid grid-cols-[22mm_1fr_22mm] items-center gap-2">
              <div className="flex h-[20mm] w-[20mm] items-center justify-center bg-white p-1">
                {logo && <img src={logo} alt="" className="h-full w-full object-contain" />}
              </div>
              <div className="text-center">
                {name && <h2 className="text-[19px] font-bold leading-tight">{name}</h2>}
                {address && <p className="mt-0.5 text-[10.5px] leading-snug text-green-50">{address}</p>}
                <div className="mt-1 flex flex-wrap items-center justify-center gap-x-2 text-[9px] text-yellow-200">
                  {branding?.phones?.map((phone) => <span key={phone}>{phone}</span>)}
                </div>
              </div>
              <div className="flex h-[27mm] w-[21mm] items-center justify-center overflow-hidden border border-slate-300 bg-white text-center text-[9px] text-slate-600">
                {row.image ? <img src={row.image} alt="" className="h-full w-full object-cover" /> : <span>{t.photo}</span>}
              </div>
            </div>
          </header>

          <div className="relative -mt-1 flex justify-center">
            <div className="rounded-b-[18mm] bg-emerald-700 px-8 pb-4 pt-1 text-center" style={EXACT}>
              <span className="inline-block rounded-full border-2 px-9 py-0.5 text-[17px] font-bold text-white" style={{ borderColor: C.gold, background: "linear-gradient(90deg,#7d1d2d,#b93348,#7d1d2d)", ...EXACT }}>
                {r.title.admissionForm}
              </span>
            </div>
          </div>

          <main className="relative px-3 pb-3 pt-4">
            <div className="grid grid-cols-3 gap-1 text-[9px]">
              <Field label={t.formNo} value={row.registration_no || row.id} />
              <Field label={t.statusLabel} value={status} />
              <Field label={t.date} value={dateOnly(row.admission_date)} />
            </div>

            <Section title={t.studentInfo}>
              <Field label={t.name} value={row.name_bn} />
              {isMadrasa ? <Field label={t.arabicName} value={row.arabic_name} /> : <Field label={t.gender} value={genderLabel(t, row.gender)} />}
              <Field label={t.nid} value={row.nid} />
              <Field label={t.dob} value={dateOnly(row.dob)} />
              {isMadrasa && <Field label={t.gender} value={genderLabel(t, row.gender)} />}
              <Field label={t.bloodGroup} value={row.blood_group} />
              <Field label={t.residency} value={residencyLabel(t, row.residency_type)} />
              <Field label={t.orphan} value={row.is_orphan === 1 ? t.yes : t.no} />
            </Section>

            <Section title={t.admissionInfo}>
              <Field label={t.class} value={row.current_class} />
              <Field label={t.session} value={row.academic_year} />
              <Field label={t.admissionType} value={admissionTypeLabel(t, row.admission_type)} />
              <Field label={t.admissionDate} value={dateOnly(row.admission_date)} />
              <Field label={t.rollNo} value={row.roll} />
              <Field label={t.regNo} value={row.registration_no} />
              <Field label={t.previousInstitution} value={row.previous_institution} />
              <Field label={t.previousResult} value={row.previous_result} />
            </Section>

            <Section title={t.guardianInfo}>
              <Field label={t.fatherName} value={row.father_name} />
              <Field label={t.fatherNid} value={row.father_nid} />
              <Field label={t.fatherOccupation} value={row.father_occupation} />
              <Field label={t.motherName} value={row.mother_name} />
              <Field label={t.motherNid} value={row.mother_nid} />
              <Field label={t.motherOccupation} value={row.mother_occupation} />
              <Field label={t.mobileNo} value={row.guardian_phone} />
              <Field label={t.altMobileNo} value={row.guardian_phone_2} />
            </Section>

            {row.alt_guardian_name && (
              <Section title={t.altGuardian}>
                <Field label={t.name} value={row.alt_guardian_name} />
                <Field label={t.relation} value={row.alt_guardian_relation} />
                <Field label={t.mobileNo} value={row.alt_guardian_phone} />
                <Field label={t.address} value={row.alt_guardian_address} />
              </Section>
            )}

            <Section title={t.address}>
              <Field label={t.adminDivision} value={row.division} />
              <Field label={t.district} value={row.district} />
              <Field label={t.thana} value={row.thana} />
              <Field label={t.village} value={row.village} />
            </Section>

            <section className="mt-2 break-inside-avoid border px-2.5 py-1.5" style={{ borderColor: "#9ac9d7", background: "rgba(255,255,255,.8)", ...EXACT }}>
              <h4 className="text-[10px] font-bold" style={{ color: C.green }}>{t.declarationTitle}</h4>
              <p className="mt-0.5 text-[9px] leading-relaxed" style={{ color: C.ink, textAlign: "justify" }}>{t.declaration}</p>
            </section>

            <div className="mt-3 flex items-end justify-between break-inside-avoid">
              <SignBlock label={t.studentSign} />
              <SignBlock label={t.guardianSign} />
              {isApproved ? <SignBlock label={r.sign.head} /> : <SignBlock label={t.signatureNotApplicable} muted />}
            </div>
          </main>

          <footer className="relative h-[5mm] border-t-[3px]" style={{ borderColor: C.gold, background: C.greenMid, ...EXACT }} />
        </div>
      </div>
    </div>
  );
};

export default AdmissionFormDocument;
