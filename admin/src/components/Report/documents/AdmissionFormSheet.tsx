import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePrintText, useIsMadrasa } from "@madrasha/shared-ui/src/i18n";
import { cachedGet } from "../../../services/api";
import { toBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import { useBrandingStore } from "../../../store/brandingStore";
import { admissionFormSheetText } from "./admissionFormSheet.text";
import "./admission-form.css";
import { useAllClassGroups } from "@madrasha/shared-ui/src/components/admission/useAllClassGroups";
import SignatureImage, { useSignatureCaption, type SignatureSource } from "../SignatureImage";

type Row = Record<string, any>;

/** দরকার না হলে useAllClassGroups কোনো request না পাঠিয়ে ফাঁকা তালিকা পায়। */
const skipLoad = async () => ({ data: [] });

export type AdmissionFormSheetProps = {
  /** শিক্ষার্থীর রো - রিপোর্ট রো (student_name, date_of_birth ...) বা প্রোফাইল রেকর্ড (name_bn, dob ...), দুটোই চলে। */
  row?: Row;
  /** true = ফাঁকা ফরম (সব ঘর হাতে পূরণের জন্য ফাঁকা), false = শিক্ষার্থীর তথ্যসহ। */
  blank?: boolean;
  /** প্রতিষ্ঠানের নাম বাদ দিয়ে অন্য নাম দেখাতে চাইলে (ডিফল্ট: ব্র্যান্ডিং সেটিংস)। */
  madrasaName?: string;
  /**
   * "fill" (ডিফল্ট) = রিপোর্টের পাতা ভরে - A4/A5, portrait/landscape যেকোনো পাতা
   *   (পাতার মার্জিনই একমাত্র ফাঁকা, ডিফল্ট ০);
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
  // academic_division is a name only on some callers; profile rows have just division_id.
  division_name: row.division_name ?? (isNaN(Number(row.academic_division)) ? row.academic_division : undefined),
  // ঠিকানার বিভাগ: report rows alias it (admin_division), profile/pending rows use `division`.
  address_division: row.admin_division ?? row.division,
});

// Palette sampled from the madrasa's approved paper form.
const BLUE = "#17709c";
const BLUE_DARK = "#1b5d86";
const PAGE_BG = "#d4e8f4";
const PANEL_BG = "#e6f2fa";
const LINE = "#3b4a57";
/** Soft border for the fill-in boxes (form no., fees) - no stark white. */
const BOX_BORDER = "#9cc3dc";

const MM = 96 / 25.4;
/**
 * ফরমটা সবসময় একটা নির্দিষ্ট "ডিজাইন-চওড়া"-য় আঁকা হয় - খাড়া পাতায় ২১০মিমি, আড়াআড়ি
 * পাতায় ২৯৭মিমি (আলাদা ২-কলামের লেআউট) - তারপর আসল পাতার মাপে স্কেল করে বসানো হয়।
 * তাই A5 = A4-এর হুবহু ছোট রূপ; আর কোনো কারণে লেখা না ধরলে আরও একটু ছোট হয়, কাটা যায় না।
 */
const DESIGN_WIDTH_PX = { portrait: 210 * MM, landscape: 297 * MM };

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
      className="inline-flex h-[17px] w-[17px] items-center justify-center border-[1.5px] text-[13px] font-bold leading-none"
      style={{ borderColor: LINE }}
    >
      {on ? "✓" : ""}
    </span>
    {label}
  </span>
);

/** One "label ........ value" slot; the dotted line stretches to fill. */
/**
 * One "label ........ value" slot; the dotted line stretches to fill.
 * Label = dark blue, value = plain black, so the two never blend. `lang`
 * gives English/Arabic values their own font (Inter / Noto Naskh) instead
 * of the Bangla face's mismatched Latin/Arabic glyphs.
 */
const Field = ({ label, value, className = "", lang }: { label: ReactNode; value?: ReactNode; className?: string; lang?: "en" | "ar" }) => (
  <div className={`flex min-w-0 items-end gap-1.5 ${className}`}>
    <span className="shrink-0 font-semibold" style={{ color: BLUE_DARK }}>{label}</span>
    <span
      lang={lang}
      dir={lang === "ar" ? "rtl" : undefined}
      className={`min-h-[1.2em] flex-1 truncate border-b-[1.5px] border-dotted px-1 font-normal leading-tight ${lang === "en" ? "text-[0.9em]" : ""} ${lang === "ar" ? "text-left text-[1.05em]" : ""}`}
      style={{ borderColor: LINE }}
    >
      {value}
    </span>
  </div>
);

const Pair = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-x-6" style={{ gridTemplateColumns: "1.35fr 1fr" }}>
    {children}
  </div>
);

const Cols = ({ template, children }: { template: string; children: ReactNode }) => (
  <div className="grid gap-x-6" style={{ gridTemplateColumns: template }}>
    {children}
  </div>
);

/** A titled group of fields - shows at a glance whose information it is. */
/**
 * `lines` (শুধু আড়াআড়ি পাতায়) = শিরোনামসহ এই অংশের সারি-সংখ্যা: কলামের বাড়তি জায়গা
 * সেই অনুপাতে প্রতিটি অংশের সারিগুলোর মাঝে সমান ভাগ হয় - কোনো এক ফাঁকে জমে না।
 */
const Section = ({ title, children, lines }: { title: string; children: ReactNode; lines?: number }) => (
  <div
    className={`flex flex-col gap-y-[0.8mm] ${lines ? "justify-around" : ""}`}
    style={lines ? { flex: `${lines} 1 auto` } : undefined}
  >
    <div className="flex items-center gap-2">
      <span className="shrink-0 rounded px-2 text-[16px] font-bold leading-[1.45] text-white" style={{ background: BLUE, ...EXACT }}>
        {title}
      </span>
      <span className="h-px flex-1" style={{ background: BLUE, opacity: 0.45, ...EXACT }} />
    </div>
    {children}
  </div>
);

/** ফিল্ড প্যানেলের একটি কলাম: খাড়া পাতায় পুরো প্যানেলই এক কলাম (তাই এটি স্বচ্ছ), আড়াআড়িতে দুই কলাম। */
const PanelColumn = ({ wide, children }: { wide: boolean; children: ReactNode }) =>
  wide ? <div className="flex min-w-0 flex-col gap-y-[1.5mm]">{children}</div> : <>{children}</>;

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

/** অফিসের স্বাক্ষর: আপলোড করা ছবি + সেটিংসের কাস্টম লেখা। */
const OfficeSignLine = ({ label, className = "", source }: { label: string; className?: string; source: SignatureSource }) => {
  const caption = useSignatureCaption(source, label);
  return (
    <div className={`text-center ${className}`}>
      <SignatureImage source={source} height="9mm" />
      <div className="border-t border-dotted pt-0.5" style={{ borderColor: LINE }}>
        {caption}
      </div>
    </div>
  );
};

/** অফিস অংশের একটি ফি-ঘর; value থাকলে (শিক্ষার্থীর নিজের ফি) ঘরেই টাকা ছাপা হয়। */
const FeeBox = ({ label, value }: { label: string; value?: number | null }) => (
  <span className="inline-flex items-center gap-1">
    <span>{label}</span>
    <span
      className="inline-flex h-[18px] min-w-[40px] items-center justify-center rounded-sm border px-1 text-[13px] font-semibold leading-none"
      style={{ background: PANEL_BG, borderColor: BOX_BORDER, ...EXACT }}
    >
      {value != null ? `${toBanglaDigits(value)}/-` : ""}
    </span>
  </span>
);

type FormFees = { admission: number | null; monthly: { name: string; amount: number }[] };

const AdmissionFormSheet = ({ row: rawRow = {}, blank = false, madrasaName, size = "fill" }: AdmissionFormSheetProps) => {
  const row = normalizeRow(rawRow);
  const t = usePrintText(admissionFormSheetText);
  const branding = useBrandingStore((s) => s.branding);
  const fetchBranding = useBrandingStore((s) => s.fetchBranding);
  useEffect(() => {
    fetchBranding();
  }, [fetchBranding]);

  const isMadrasa = useIsMadrasa();

  // শিক্ষার্থীর নিজের ভর্তি ফি ও মাসিক ফি (ফি কাঠামো + ছাড়) - অফিস অংশের ঘরে বসে।
  // না পেলে (ফাঁকা ফরম / অনুমতি নেই / নেটওয়ার্ক) ঘরগুলো হাতে লেখার জন্য ফাঁকা থাকে।
  const studentId = blank ? 0 : Number(row.id) || 0;
  const [fees, setFees] = useState<FormFees | null>(null);
  useEffect(() => {
    setFees(null);
    if (!studentId) return;
    let alive = true;
    cachedGet(`/students/${studentId}/admission-form-fees`)
      .then((res: any) => {
        const data = res?.data?.data;
        if (alive && data) setFees({ admission: data.admission ?? null, monthly: Array.isArray(data.monthly) ? data.monthly : [] });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [studentId]);

  // Profile / pending records carry only ids for the division and the
  // previous class - resolve their (tenant) names from the same cached
  // lists the admission form uses. Report rows already have the names.
  const divisionId = blank ? null : row.division_id;
  const needNames = !!divisionId && (!row.division_name || (!!row.previous_class_id && !row.previous_class_name));
  const [names, setNames] = useState<{ division?: string; classes: Record<string, string> }>({ classes: {} });
  useEffect(() => {
    if (!needNames) return;
    let alive = true;
    const list = (res: any) => {
      const data = res?.data?.data || res?.data?.result || res?.data || [];
      return Array.isArray(data) ? data : [];
    };
    Promise.all([cachedGet("/madrasa-divisions"), cachedGet(`/madrasa-classes?division_id=${divisionId}`)])
      .then(([divs, classes]) => {
        if (!alive) return;
        const division = list(divs).find((x: any) => String(x.division_id) === String(divisionId))?.division_name_bn;
        const map: Record<string, string> = {};
        for (const c of list(classes)) map[String(c.class_id)] = c.class_name_bn;
        setNames({ division, classes: map });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [needNames, divisionId]);
  // পূর্বের শ্রেণি অন্য বিভাগের হতে পারে — চলতি বিভাগের তালিকায় না পেলে সব বিভাগে খোঁজে।
  const needOtherDivision =
    needNames && !!row.previous_class_id && !names.classes[String(row.previous_class_id)];
  const { findClassName } = useAllClassGroups(needOtherDivision ? cachedGet : skipLoad);
  if (!blank) {
    row.division_name ??= names.division;
    row.previous_class_name ??= row.previous_class_id
      ? names.classes[String(row.previous_class_id)] ?? findClassName(row.previous_class_id)
      : undefined;
    row.class_name ??= names.classes[String(row.class_id)];
  }

  // Blank form = every data slot empty; filled form = student's own data.
  const d = (key: string) => (blank ? "" : row[key] ?? "");
  /** Numbers (phone, NID, year) printed in Bangla digits. */
  const num = (key: string) => {
    const v = d(key);
    return v === "" || v === null ? "" : toBanglaDigits(String(v));
  };
  const division = blank ? "" : [row.division_name, row.class_name].filter(Boolean).join(" - ");

  const phones = (branding?.phones ?? []).filter(Boolean).join(", ");
  const photo = !blank && row.image ? String(row.image) : "";

  // ---- পাতার মাপে বসানো (A4/A5 × portrait/landscape) ----
  const boxRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ wide: boolean; scale: number }>({ wide: false, scale: 1 });
  const wide = fit.wide;

  const refit = useCallback(() => {
    const box = boxRef.current;
    const sheet = sheetRef.current;
    if (!box || !sheet) return;
    const boxW = box.clientWidth;
    const boxH = box.clientHeight;
    if (!boxW || !boxH) return;
    const nextWide = boxW > boxH;
    if (nextWide !== wide) {
      // লেআউট বদলাবে - নতুন লেআউট আঁকার পর আবার মাপা হবে।
      setFit({ wide: nextWide, scale: 1 });
      return;
    }
    // পাতার চওড়া = ডিজাইন-চওড়া × স্কেল। স্কেল কমালে শিট width/scale চওড়া হয়, তাই পাতা সবসময় পুরো ভরা থাকে।
    let scale = boxW / DESIGN_WIDTH_PX[nextWide ? "landscape" : "portrait"];
    for (let step = 0; step < 30; step += 1) {
      sheet.style.width = `${boxW / scale}px`;
      sheet.style.minHeight = `${boxH / scale}px`;
      if (sheet.offsetHeight * scale <= boxH + 0.5 || scale <= 0.3) break;
      scale = Math.max(0.3, scale * 0.98);
    }
    setFit((prev) => (prev.wide === nextWide && Math.abs(prev.scale - scale) < 0.0005 ? prev : { wide: nextWide, scale }));
  }, [wide]);

  useLayoutEffect(() => {
    refit();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => refit()) : null;
    if (boxRef.current) observer?.observe(boxRef.current);
    let alive = true;
    document.fonts?.ready.then(() => alive && refit());
    return () => {
      alive = false;
      observer?.disconnect();
    };
  }, [refit]);

  // ডেটা/ব্র্যান্ডিং/নাম লোড হলে লেখার উচ্চতা বদলাতে পারে - আবার মাপা।
  useLayoutEffect(() => {
    refit();
  }, [refit, branding, names, rawRow, blank, t]);

  return (
    <div ref={boxRef} className={`admission-sheet admission-sheet--${size}`} style={{ background: PAGE_BG, ...EXACT }}>
    <div
      ref={sheetRef}
      className="admission-sheet__inner flex flex-col text-[17.5px] leading-snug text-slate-900"
      style={{ background: PAGE_BG, transform: `scale(${fit.scale})`, ...EXACT }}
    >
      {/* ===== Letterhead ===== */}
      <div className="relative shrink-0 text-white" style={{ background: BLUE, height: wide ? "30mm" : "40mm", ...EXACT }}>
        <div className="flex h-full items-center gap-4 px-[8mm]">
          <div
            className={`flex ${wide ? "h-[22mm] w-[22mm]" : "h-[26mm] w-[26mm]"} shrink-0 items-center justify-center overflow-hidden rounded-full bg-white`}
            style={EXACT}
          >
            {branding?.report_logo && <img src={branding.report_logo} alt="" className="h-full w-full object-contain p-1" />}
          </div>
          <div className="min-w-0 flex-1 text-center">
            <div className="text-[27px] font-bold leading-tight">{madrasaName || branding?.name}</div>
            {branding?.address && <div className="mt-1 text-[13.5px] leading-tight">{branding.address}</div>}
            {phones && <div className="text-[13px] leading-tight">{toBanglaDigits(phones)}</div>}
          </div>
          {/* Photo slot: a soft frame on the letterhead, not a stark white block. */}
          <div
            className={`flex ${wide ? "h-[26mm] w-[22mm]" : "h-[30mm] w-[26mm]"} shrink-0 items-center justify-center overflow-hidden rounded-md border-[1.5px] border-dashed text-[13px]`}
            style={{ background: "rgba(255,255,255,0.14)", borderColor: "rgba(255,255,255,0.75)", ...EXACT }}
          >
            {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : <span style={{ opacity: 0.85 }}>{t.photo}</span>}
          </div>
        </div>
      </div>

      {/* ===== Body ===== */}
      <div className="flex flex-1 flex-col px-[8mm] pb-[5mm]">
        {/* Form no. | title ribbon | admission no. - one row */}
        <div className="flex shrink-0 items-center justify-between gap-3 pt-[2.5mm]">
          <div className="flex h-[8mm] w-[50mm] items-center rounded-md border px-2" style={{ background: PANEL_BG, borderColor: BOX_BORDER, borderLeft: `4px solid ${BLUE}`, ...EXACT }}>
            <span className="font-semibold" style={{ color: BLUE_DARK }}>{t.formNo}</span>
          </div>
          <div
            className="px-12 py-1 text-center text-[19px] font-bold text-white"
            style={{
              background: BLUE_DARK,
              clipPath: "polygon(0 0, 100% 0, 94% 50%, 100% 100%, 0 100%, 6% 50%)",
              ...EXACT,
            }}
          >
            {t.ribbon}
          </div>
          <div className="flex h-[8mm] w-[50mm] items-center rounded-md border px-2" style={{ background: PANEL_BG, borderColor: BOX_BORDER, borderLeft: `4px solid ${BLUE}`, ...EXACT }}>
            <span className="font-semibold" style={{ color: BLUE_DARK }}>{t.admissionNo}</span>
            {!blank && row.registration_no && <span className="ms-1 font-medium">{toBanglaDigits(row.registration_no)}</span>}
          </div>
        </div>

        {/* ভর্তির মূল তথ্য - শিরোনামের ঠিক নিচে এক ফিতায়: শিক্ষাবর্ষ | ভর্তির ধরন | ভর্তির তারিখ */}
        <div
          className="mt-[2.5mm] grid h-[8.5mm] shrink-0 items-center overflow-hidden rounded-md border"
          style={{ gridTemplateColumns: "1fr 1.35fr 1.15fr", background: PANEL_BG, borderColor: BOX_BORDER, borderLeft: `4px solid ${BLUE}`, ...EXACT }}
        >
          <div className="flex h-full items-center px-3">
            <Field label={t.session} value={num("academic_year")} className="flex-1" />
          </div>
          <div className="flex h-full items-center gap-3 border-s px-3" style={{ borderColor: BOX_BORDER }}>
            <span className="shrink-0 font-semibold" style={{ color: BLUE_DARK }}>{t.admissionType}</span>
            <Check on={!blank && row.admission_type === "NEW"} label={t.newStudent} />
            <Check on={!blank && row.admission_type === "RE_ADMISSION"} label={t.oldStudent} />
          </div>
          <div className="flex h-full items-center border-s px-3" style={{ borderColor: BOX_BORDER }}>
            <Field label={t.admissionDate} value={dateText(blank ? "" : row.admission_date)} className="flex-1" />
          </div>
        </div>

        {/* ===== Fields panel - the student record, grouped by whose info it is ===== */}
        <div
          className={`mt-[2.5mm] flex-1 rounded-2xl px-[4mm] py-[2mm] ${wide ? "grid grid-cols-2 gap-x-[8mm]" : "flex flex-col justify-between"}`}
          style={{ background: PANEL_BG, ...EXACT }}
        >
          <PanelColumn wide={wide}>
          <Section title={t.secStudent} lines={wide ? 5 : undefined}>
            {isMadrasa ? (
              <Cols template="1.3fr 1fr">
                <Field label={t.studentName} value={d("student_name")} />
                <Field label={t.nameAr} value={d("arabic_name")} lang="ar" />
              </Cols>
            ) : (
              <Field label={t.studentName} value={d("student_name")} />
            )}
            <Cols template="1.45fr 0.55fr">
              <Field label={t.nameEn} value={d("name_en")} lang="en" />
              <Field label={t.bloodGroup} value={d("blood_group")} lang="en" />
            </Cols>
            <Cols template="1.5fr 0.95fr 0.45fr">
              <Field label={t.birthReg} value={num("nid")} />
              <Field label={t.dob} value={dateText(blank ? "" : row.date_of_birth)} />
              <Field label={t.age} value={blank ? "" : ageOf(row)} />
            </Cols>
            {/* লিঙ্গ · এতিম · আবাসিক/অনাবাসিক - one compact row of ticks */}
            <div className={`flex flex-wrap items-center ${wide ? "gap-x-4" : "gap-x-6"} gap-y-1`}>
              <span className="inline-flex items-center gap-3">
                <span className="font-semibold" style={{ color: BLUE_DARK }}>{t.gender}</span>
                <Check on={!blank && Number(row.gender) === 1} label={t.male} />
                <Check on={!blank && Number(row.gender) === 2} label={t.female} />
              </span>
              <span className="inline-flex items-center gap-3">
                <span className="font-semibold" style={{ color: BLUE_DARK }}>{t.orphan}</span>
                <Check on={!blank && Number(row.is_orphan) === 1} label={t.yes} />
                <Check on={!blank && Number(row.is_orphan) !== 1} label={t.no} />
              </span>
              <span className="inline-flex items-center gap-3">
                <span className="font-semibold" style={{ color: BLUE_DARK }}>{t.residency}</span>
                <Check on={!blank && Number(row.residency_type) === 1} label={t.residential} />
                <Check on={!blank && Number(row.residency_type) === 2} label={t.nonResidential} />
              </span>
            </div>
          </Section>

          <Section title={t.secParents} lines={wide ? 4 : undefined}>
            <Cols template="1.5fr 1fr 1fr">
              <Field label={t.fatherName} value={d("father_name")} />
              <Field label={t.nid} value={num("father_nid")} />
              <Field label={t.occupation} value={d("father_occupation")} />
            </Cols>
            <Cols template="1.5fr 1fr 1fr">
              <Field label={t.motherName} value={d("mother_name")} />
              <Field label={t.nid} value={num("mother_nid")} />
              <Field label={t.occupation} value={d("mother_occupation")} />
            </Cols>
            <Pair>
              <Field label={t.guardianMobile} value={num("guardian_phone")} />
              <Field label={t.altMobile} value={num("guardian_phone_2")} />
            </Pair>
          </Section>
          </PanelColumn>

          <PanelColumn wide={wide}>
          <Section title={t.secAltGuardian} lines={wide ? 3 : undefined}>
            {/* সম্পর্ক ছোট করে NID-কে বেশি জায়গা (হাতে লেখার মতো); মোবাইল সবার শেষে */}
            <Cols template="1.4fr 0.75fr 1.25fr">
              <Field label={t.name} value={d("alt_guardian_name")} />
              <Field label={t.relation} value={d("alt_guardian_relation")} />
              <Field label={t.nid} value={num("alt_guardian_nid")} />
            </Cols>
            <Cols template="1.6fr 1.4fr">
              <Field label={t.address} value={d("alt_guardian_address")} />
              <Field label={t.mobile} value={num("alt_guardian_phone")} />
            </Cols>
          </Section>

          <Section title={t.secAddress} lines={wide ? 3 : undefined}>
            {wide ? (
              <>
                <Pair>
                  <Field label={t.village} value={d("village")} />
                  <Field label={t.thana} value={d("thana")} />
                </Pair>
                <Pair>
                  <Field label={t.district} value={d("district")} />
                  <Field label={t.addrDivision} value={d("address_division")} />
                </Pair>
              </>
            ) : (
              <Cols template="1fr 1fr 1fr 1fr">
                <Field label={t.village} value={d("village")} />
                <Field label={t.thana} value={d("thana")} />
                <Field label={t.district} value={d("district")} />
                <Field label={t.addrDivision} value={d("address_division")} />
              </Cols>
            )}
          </Section>

          {/* তা'লীমী মুরুব্বী (মাদ্রাসা) / রেফারেন্স (অন্যান্য) */}
          <Section title={isMadrasa ? t.secTalimiMurubbi : t.secReference} lines={wide ? 2 : undefined}>
            <Pair>
              <Field label={t.name} value={d("reference_name")} />
              <Field label={t.mobile} value={num("reference_phone")} />
            </Pair>
          </Section>

          <Section title={t.secAdmission} lines={wide ? 3 : undefined}>
            {wide ? (
              <>
                <Cols template="1.3fr 1fr">
                  <Field label={t.previousInstitution} value={d("previous_institution")} />
                  <Field label={t.previousClass} value={d("previous_class_name")} />
                </Cols>
                <Cols template="1.6fr 0.8fr">
                  <Field label={t.desiredDivision} value={division} />
                  <Field label={t.previousResult} value={d("previous_result")} />
                </Cols>
              </>
            ) : (
              <>
                <Cols template="1.6fr 1fr 1fr">
                  <Field label={t.previousInstitution} value={d("previous_institution")} />
                  <Field label={t.previousClass} value={d("previous_class_name")} />
                  <Field label={t.previousResult} value={d("previous_result")} />
                </Cols>
                <Field label={t.desiredDivision} value={division} />
              </>
            )}
          </Section>
          </PanelColumn>
        </div>

        {/* আবেদন ও অঙ্গীকার - ফিল্ডগুলোর পরে, ঠিক স্বাক্ষরের উপরে */}
        {/* আবেদনের লেখা ফিল্ডের চেয়ে সামান্য ছোট - চিঠির মতো, ফিল্ডগুলো যাতে মূল দৃষ্টি পায় */}
        <div className="mt-[2.5mm] shrink-0 text-[0.9em] leading-[1.5]">
          {wide ? (
            // আড়াআড়ি পাতায় উচ্চতা কম - সম্বোধন ও আবেদন এক অনুচ্ছেদে।
            <p className="text-justify">{t.salutation} {t.greeting} {t.body}</p>
          ) : (
            <>
              <p>{t.salutation} {t.greeting}</p>
              <p className="text-justify indent-[6mm]">{t.body}</p>
            </>
          )}
        </div>

        {/* আবেদনকারীর অঙ্গীকার - শিক্ষার্থী ও অভিভাবকের স্বাক্ষর (অফিস অংশের আগে) */}
        <div className={`${wide ? "mt-[5mm]" : "mt-[6mm]"} flex shrink-0 justify-between gap-6 text-[15px] leading-[1.45]`}>
          <SignLine label={t.studentSign} className="w-[45mm]" />
          <SignLine label={t.guardianSign} className="w-[45mm]" />
        </div>

        {/* ===== Office section - two lines + signatures ===== */}
        <div className="mt-[2.5mm] shrink-0 text-[15px] leading-[1.45]">
          <div className="flex items-center gap-2">
            <div className="h-px flex-1" style={{ background: BLUE, ...EXACT }} />
            <span className="rounded-md px-4 py-0.5 text-[16px] font-bold text-white" style={{ background: BLUE, ...EXACT }}>
              {t.officeRibbon}
            </span>
            <div className="h-px flex-1" style={{ background: BLUE, ...EXACT }} />
          </div>
          {/* আড়াআড়ি পাতায়: বাঁয়ে অফিসের দুই লাইন, ডানে দুই স্বাক্ষর - একই সারিতে */}
          <div className={wide ? "flex items-end gap-[8mm]" : ""}>
          <div className={wide ? "min-w-0 flex-1" : ""}>
          <div className="mt-1.5 flex items-end gap-1 whitespace-nowrap">
            <span className="font-semibold">{t.officeResult}</span>
            <Dots className="flex-1" />
            <span className="font-semibold">{t.officeClass}</span>
            <Dots className="flex-1" />
            <span className="font-semibold">{t.officeRoll}</span>
            <Dots className="w-[18mm]" />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-nowrap">
            <span className="font-semibold">{t.officeFees}</span>
            <FeeBox label={t.admissionFee} value={fees?.admission} />
            {fees?.monthly.length ? (
              // শিক্ষার্থীর নিজের মাসিক ফিগুলো - নাম ফি ধরণ সেটিংস থেকে (মাসিক বেতন, বোর্ডিং ফি ...)
              fees.monthly.map((m) => <FeeBox key={m.name} label={m.name} value={m.amount} />)
            ) : (
              <>
                <FeeBox label={t.monthlySalary} />
                {isMadrasa && <FeeBox label={t.food} />}
              </>
            )}
            <FeeBox label={t.others} />
          </div>
          </div>
          <div className={wide ? "flex shrink-0 gap-[6mm]" : "mt-[6mm] flex justify-between gap-6"}>
            <OfficeSignLine source="education_secretary" label={t.educationSecretarySign} className={wide ? "w-[42mm]" : "w-[45mm]"} />
            <OfficeSignLine source="head" label={t.headSign} className={wide ? "w-[42mm]" : "w-[45mm]"} />
          </div>
          </div>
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
