import { useMemo, type CSSProperties } from "react";
import { toBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import { getSubjectResult } from "@madrasha/shared-ui/src/utils/subjectResult";
import { useBrandingStore } from "../../../store/brandingStore";
import { useDivisionGradeScales } from "../../ResultPanel/useClassGrading";
import { usePageContentBoxMm, usePageSheetMm } from "../pagination/PageGeometryContext";
import { PX_TO_MM } from "../documents/engine/cardSheetLayout";
import { printCell, printValue } from "../printFormat";
import type { ReportText } from "../report.text";
import { transcriptBorderUri } from "./transcriptBorder";
import SignatureImage from "../SignatureImage";
import { signatureSource } from "./marksheetSignatures";

/**
 * "একাডেমিক ট্রান্সক্রিপ্ট" মার্কশিট - সার্টিফিকেট ধাঁচের পূর্ণ-পাতা ডিজাইন (নকশা-করা নীল বর্ডার,
 * লোগো/প্রতিষ্ঠানের নাম, তথ্য-টেবিল, গ্রেড স্কেল, বিষয়ভিত্তিক ফলাফল, QR ও স্বাক্ষর)।
 *
 * ডিজাইনটি A4 পোর্ট্রেট (794×1123 px) মঞ্চে আঁকা হয়ে পাতার কনটেন্ট-বক্সে স্কেল করে আঁটে - তাই
 * A4/A5/ল্যান্ডস্কেপ ২-আপ সবখানে একই চেহারা। বর্ডার পাতার কিনারা পর্যন্ত যায় (মার্জিন ০, দেখুন
 * PaginatedReportPreview-এর `fullBleedMarksheet`)।
 */
const STAGE_W = 794;
const STAGE_H = 1123;
// লোগো-ওয়াটারমার্কের মাপ (px) - ভেতরের লেখার অংশ (৬৫৪px চওড়া) ছাড়িয়ে যায় না।
const WATERMARK_SIZE = 540;
// ওপরের লোগোর মাপ (px, বর্গ)।
const LOGO_SIZE = 104;

// রঙ: বর্ডারের নীলের সাথে মিলিয়ে এক থিম - গাঢ় নীল হেডার, হালকা নীল জেব্রা সারি, নরম নীলচে রেখা।
const INK = "#0f172a";
const MUTED = "#3f5873";
const BLUE = "#1f5f8b";
const BLUE_DARK = "#174a6e";
const BLUE_SOFT = "#e3f0f9";
// টেবিল: হালকা নীল হেডার + স্বচ্ছ সারি (পাতার ক্রিম রং দেখা যায়, সাদা নয়) + গাঢ় সরু রেখা।
const LINE = "#1f2937";
const LINE_STRONG = "#1f2937";
const FAIL = "#b91c1c";
// তথ্য-অংশ (নাম, শ্রেণি, রোল...) বাম কিনারা থেকে একটু ভেতরে - দুই ভাগে একই, তাই কোলন এক লাইনে থাকে।
const INFO_INDENT = 36;
// গ্রেড টেবিল ডানে কতটা সরে (px) - ০ মানে ডান বর্ডারের ভেতরের রেখা থেকে ~১৭px ফাঁকা।
const GRADE_PUSH = 0;
const SERIF = '"Noto Serif Bengali", "Noto Serif", Georgia, "Times New Roman", serif';

type SubjectMark = {
  book_id?: number | string;
  subject_name?: string;
  full_marks?: number | string;
  pass_mark?: number | string | null;
  mark?: number | string | null;
  is_absent?: boolean;
};

export type TranscriptInfoField = { key: string; label: string; value: string };

type SignatureItem = { key: string; label: string; position: "left" | "center" | "right" };

type Props = {
  row: Record<string, any>;
  subjects: SubjectMark[];
  /** মার্কশিট সেটিংসে দৃশ্যমান তথ্য-ফিল্ড (ক্রম সহ) - নাম/পিতা বাদে বাকিগুলো নিচের গ্রিডে বসে। */
  infoFields: TranscriptInfoField[];
  signatures: SignatureItem[];
  t: ReportText;
  isMadrasa: boolean;
  // মার্কশিট সেটিং-এর "ওয়াটারমার্ক দেখাবে" সুইচ।
  showWatermark?: boolean;
  // মার্কশিট সেটিং-এর "নম্বর সীমা / গ্রেড টেবিল দেখাবে" সুইচ।
  showGradeScale?: boolean;
};

const gradeRange = (grade: any) => ({
  min: Number(grade.minMark ?? grade.min_mark ?? 0),
  max: Number(grade.maxMark ?? grade.max_mark ?? 0),
});



const TranscriptMarksheet = ({ row, subjects, infoFields, signatures, t, isMadrasa, showWatermark = true, showGradeScale = true }: Props) => {
  const box = usePageContentBoxMm();
  const paper = usePageSheetMm();
  const branding = useBrandingStore((s) => s.branding);
  const { generalGrades, madrasaGrades } = useDivisionGradeScales<any>(row?.class_id, row?.division_id);

  const scale = box
    ? Math.min(box.width / (STAGE_W * PX_TO_MM), box.height / (STAGE_H * PX_TO_MM))
    : 1;
  // মঞ্চ মার্জিনের ভেতরের জায়গার অনুপাতেই লম্বা/চওড়া হয় (কখনো মূল মাপের ছোট নয়) - এক পাশে মার্জিন দিলে
  // বর্ডার শুধু সেই পাশেই সরে, অন্য পাশে ফাঁকা তৈরি হয় না।
  const stageW = box ? Math.max(STAGE_W, Math.floor(box.width / (scale * PX_TO_MM))) : STAGE_W;
  const stageH = box ? Math.max(STAGE_H, Math.floor(box.height / (scale * PX_TO_MM))) : STAGE_H;

  const instituteName = String(branding?.name || "").trim();
  const address = String(branding?.address || "").trim();
  const logo = branding?.report_logo || "";

  const border = useMemo(() => transcriptBorderUri(stageW, stageH), [stageW, stageH]);

  const gradeScale = useMemo(() => {
    const source = isMadrasa && madrasaGrades.length ? madrasaGrades : generalGrades.length ? generalGrades : madrasaGrades;
    return [...source]
      .map((grade) => ({ name: String(grade.name), ...gradeRange(grade) }))
      .sort((a, b) => b.min - a.min);
  }, [isMadrasa, madrasaGrades, generalGrades]);

  const isAbsent = String(row?.status || "").toUpperCase() === "ABSENT";
  const resultGrade = (isMadrasa ? row?.madrasa_grade || row?.general_grade : row?.general_grade || row?.madrasa_grade) || "";
  const resultText = isAbsent ? t.absentShort : resultGrade ? printCell(row, isMadrasa && row?.madrasa_grade ? "madrasa_grade" : "general_grade") : "—";

  // বিষয় বেশি হলে সারির উচ্চতা কমে - পুরো টেবিল সবসময় একটি পাতায় থাকে।
  const rowCount = subjects.length + 3;
  const rowH = Math.max(22, Math.min(36, Math.floor(390 / Math.max(rowCount, 1))));
  // ছোট কাগজে (A5 ইত্যাদি) পুরো মঞ্চ ~৭০%-এ ছোট হয়ে বসে - লেখা পড়া যায় না। তাই সেখানে মূল লেখার
  // ফন্ট বাড়তি গুণকে বড়; টেবিলের ফন্ট সারির উচ্চতার মধ্যে আটকে রাখা, যাতে পাতা উপচে না পড়ে।
  // কাগজের মাপ দেখে ঠিক হয়, মার্জিন দেখে নয় - মার্জিন বাড়ালে যেন ফন্ট হঠাৎ না বদলায়।
  const fz = (paper ? paper.paperWidth / (STAGE_W * PX_TO_MM) : scale) < 0.85 ? 1.2 : 1;
  const cellFont = Math.min(Math.round((rowH < 30 ? 16 : 18) * fz), Math.floor(rowH * 0.74));
  const labelStyle: CSSProperties = { fontSize: 18 * fz, color: MUTED, fontWeight: 500, whiteSpace: "nowrap" };
  const valueStyle: CSSProperties = { fontSize: 19 * fz, color: INK, fontWeight: 700 };
  // ফন্ট প্রতিটি th/td-তে বসে - রিপোর্টের সাধারণ CSS `table { font-size: … !important }` টেবিল-স্তরের
  // ফন্ট বাতিল করে (তাই আগে ২১ দিলেও ১১.৫px হতো), কিন্তু ঘরের নিজস্ব ফন্ট মানে।
  // বাকি লেখার (তথ্য ১৮-১৯, টেবিল ১৬-১৮ × fz) চেয়ে সামান্য ছোট - সহায়ক তথ্য, তাই মানানসই।
  const gradeFont = 14 * fz;
  // A5-এ ঘরের পাশের ফাঁকা একটু কম - টেবিল সরু থাকে, মাঝখানের পরীক্ষার নামের পাশে জায়গা থাকে।
  const gradePadX = fz > 1 ? 5 : 8;

  // নাম/পিতার নাম/মাতার নাম এক কলামে পুরো চওড়ায় (মার্কশিট সেটিং মেনে - বন্ধ থাকলে বাদ, সেটিং-এর
  // ক্রমে); বাকি সব (শ্রেণি + অন্য ফিল্ড) নিচে দুই কলামে। প্রতিষ্ঠানের নাম ওপরের শিরোনামেই আছে, তাই এখানে নয়।
  const identityKeys = new Set(["student_name", "father_name"]);
  const identity: { label: string; value: string }[] = [
    ...infoFields.filter((f) => identityKeys.has(f.key)).map(({ label, value }) => ({ label, value })),
    ...(row?.mother_name ? [{ label: t.col.motherName, value: printCell(row, "mother_name") }] : []),
  ];
  const gridFields: { label: string; value: string }[] = [
    { label: t.classTerm, value: printCell(row, "class_name") },
    ...infoFields.filter((f) => !identityKeys.has(f.key)).map(({ label, value }) => ({ label, value })),
  ];

  // নম্বর সীমা / গ্রেড টেবিল - ডানে দেখায়; বামে একই টেবিল অদৃশ্যভাবে বসে দুই পাশ সমান রাখে।
  const gradeTable =
    showGradeScale && gradeScale.length > 0 ? (
      <table className="transcript-grade-table"
        style={{
          borderCollapse: "collapse",
          // কনটেন্ট-মাপের ছোট ঘর। রিপোর্টের সাধারণ CSS (table: width 100%, table-layout fixed) এখানে খাটে না।
          width: "auto",
          tableLayout: "auto",
          whiteSpace: "nowrap",
          border: `1.5px solid ${LINE_STRONG}`,
          textAlign: "center",
          background: "transparent",
        }}
      >
        <thead>
          <tr>
            <th style={{ border: `1px solid ${LINE_STRONG}`, padding: `2px ${gradePadX}px`, fontSize: gradeFont, lineHeight: 1.35, fontWeight: 700, background: BLUE_SOFT, color: INK }}>{t.col.classInterval}</th>
            <th style={{ border: `1px solid ${LINE_STRONG}`, padding: `2px ${gradePadX}px`, fontSize: gradeFont, lineHeight: 1.35, fontWeight: 700, background: BLUE_SOFT, color: INK }}>{t.col.letterGrade}</th>
          </tr>
        </thead>
        <tbody>
          {gradeScale.map((grade) => (
            <tr key={`${grade.name}-${grade.min}`} style={{ background: "transparent" }}>
              <td style={{ border: `1px solid ${LINE}`, padding: `1px ${gradePadX}px`, fontSize: gradeFont, lineHeight: 1.35, fontWeight: 600, color: INK }}>
                {toBanglaDigits(`${grade.min}-${grade.max}`)}
              </td>
              <td style={{ border: `1px solid ${LINE}`, padding: `1px ${gradePadX}px`, fontSize: gradeFont, lineHeight: 1.35, fontWeight: 700, color: INK }}>{grade.name}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : null;

  const cell = (extra?: CSSProperties): CSSProperties => ({
    border: `1px solid ${LINE}`,
    padding: "0 10px",
    height: rowH,
    fontSize: cellFont,
    color: INK,
    ...extra,
  });

  const headCell = (extra?: CSSProperties): CSSProperties =>
    cell({ fontWeight: 600, background: BLUE_SOFT, color: INK, ...extra });

  const sheet = (
    <div className="transcript-sheet"
      style={{
        position: "relative",
        width: stageW,
        height: stageH,
        background: "#fdfcf6",
        overflow: "hidden",
        fontFamily: "inherit",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact",
      }}
    >
      <img src={border} alt="" style={{ position: "absolute", inset: 0, width: stageW, height: stageH }} />

      {/* লোগো-ওয়াটারমার্ক: পাতার ঠিক মাঝখানে (আড়াআড়ি ও লম্বালম্বি), কনটেন্টের ওপরে। */}
      {showWatermark && logo && (
        <img
          src={logo}
          alt=""
          style={{
            position: "absolute",
            left: (stageW - WATERMARK_SIZE) / 2,
            top: (stageH - WATERMARK_SIZE) / 2,
            width: WATERMARK_SIZE,
            height: WATERMARK_SIZE,
            objectFit: "contain",
            opacity: 0.07,
            // লেখা/টেবিলের ওপরের স্তরে, multiply মিশ্রণে - সাদা/রঙিন টেবিল-সারিতে চাপা পড়ে না,
            // আবার লেখা ঝাপসাও হয় না; পুরো লোগো সব জায়গায় সমান দেখায়।
            zIndex: 2,
            mixBlendMode: "multiply",
            pointerEvents: "none",
          }}
        />
      )}

      <div
        style={{
          position: "absolute",
          inset: 0,
          // বর্ডার এখন কাগজের কিনারা থেকে ভেতরে (প্রিন্টারের না-ছাপা অংশ এড়াতে), তাই লেখাও একটু ভেতরে।
          padding: "70px 78px 60px",
          display: "flex",
          flexDirection: "column",
          color: INK,
        }}
      >
        {/* প্রতিষ্ঠানের নাম ও ঠিকানা - পুরো চওড়ায়, একদম ওপরে */}
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.2, color: BLUE_DARK }}>{instituteName || " "}</div>
          {address && <div style={{ fontSize: 18 * fz, color: MUTED, marginTop: 4 }}>{address}</div>}
        </div>

        {/* লোগো + পরীক্ষার নাম + শিরোনাম সবসময় পাতার ঠিক মাঝখানে; ডানে নম্বর সীমা / গ্রেড টেবিল absolute।
            টেবিল absolute বলে কোনো লেখাকে ঠেলে না বা সরায় না - পরীক্ষার নাম লোগোর ঠিক নিচে, মাঝখানেই।
            (টেবিল লেখা-অংশের চেয়ে খাটো, তাই নিচের তথ্য-অংশের সাথে মেশে না।)
            A4 ও A5 দুটোতেই টেবিল ঠিকানার নিচ থেকে শুরু, ডান বর্ডার থেকে ফাঁকা রেখে। */}
        <div style={{ position: "relative", marginTop: 10, marginInline: -22 }}>
          {gradeTable && (
            <div style={{ position: "absolute", top: 0, right: -GRADE_PUSH, zIndex: 1 }}>{gradeTable}</div>
          )}
          {logo && (
            <div style={{ position: "relative", height: LOGO_SIZE }}>
              <img
                src={logo}
                alt=""
                style={{ position: "absolute", top: 0, left: "50%", transform: "translateX(-50%)", height: LOGO_SIZE, width: LOGO_SIZE, objectFit: "contain" }}
              />
            </div>
          )}
          <div style={{ textAlign: "center" }}>
            <div style={{ marginTop: logo ? 8 : 4, fontSize: 22 * fz, fontWeight: 800, lineHeight: 1.25, color: INK }}>
              {printCell(row, "exam_name")}{" "}
              <span style={{ whiteSpace: "nowrap" }}>
                - {printCell(row, "exam_year")}
                {t.yearSuffix}
              </span>
            </div>
            <div style={{ fontFamily: SERIF, fontSize: 40, fontWeight: 800, lineHeight: 1.2, marginTop: 10, letterSpacing: 0.5, color: BLUE }}>
              {t.title.marksheet}
            </div>
            {/* শিরোনামের নিচের ছোট, সরু দাগ */}
            <div style={{ width: 110, height: 0, margin: "8px auto 10px", borderTop: `1.5px solid ${BLUE}` }} />
          </div>
        </div>

        {/* শিক্ষার্থীর তথ্য - একটাই গ্রিড: [লেবেল | : | মান | লেবেল | : | মান]। লেবেল-কলাম লেবেলের মাপে
            (max-content), তাই লেবেল আর কোলনের মাঝে বাড়তি ফাঁকা থাকে না, আর সব কোলন এক লাইনে।
            নাম/পিতার নাম/মাতার নাম পুরো সারি জুড়ে (মান ৩য় কলাম থেকে শেষ পর্যন্ত); বাকিগুলো জোড়ায় জোড়ায়। */}
        {(identity.length > 0 || gridFields.length > 0) && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "max-content auto 1fr max-content auto 1fr",
              alignItems: "baseline",
              rowGap: 0,
              marginTop: 26,
              marginBottom: 6,
              paddingInlineStart: INFO_INDENT,
            }}
          >
            {identity.map((item) => (
              <div key={item.label} style={{ display: "contents" }}>
                <span style={{ ...labelStyle, gridColumn: 1, lineHeight: 1.55 }}>{item.label}</span>
                <span style={{ ...labelStyle, gridColumn: 2, padding: "0 14px" }}>:</span>
                <span style={{ ...valueStyle, gridColumn: "3 / -1" }}>{item.value}</span>
              </div>
            ))}
            {gridFields.map((field, index) => {
              const left = index % 2 === 0;
              return (
                <div key={field.label} style={{ display: "contents" }}>
                  <span style={{ ...labelStyle, gridColumn: left ? 1 : 4, paddingInlineStart: left ? 0 : 56, lineHeight: 1.55 }}>
                    {field.label}
                  </span>
                  <span style={{ ...labelStyle, gridColumn: left ? 2 : 5, padding: "0 14px" }}>:</span>
                  <span style={{ ...valueStyle, gridColumn: left ? 3 : 6 }}>{field.value}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* বিষয়ভিত্তিক ফলাফল */}
        {subjects.length > 0 && (
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 22, border: `1px solid ${LINE}`, background: "transparent" }}>
            <thead>
              <tr>
                <th style={headCell({ width: 76, textAlign: "center", whiteSpace: "nowrap", padding: "0 6px" })}>{t.col.serialShort}</th>
                <th style={headCell({ textAlign: "start" })}>{t.col.subjectName}</th>
                <th style={headCell({ width: 96, textAlign: "center" })}>{t.col.fullMarks}</th>
                <th style={headCell({ width: 104, textAlign: "center" })}>{t.col.obtainedMarks}</th>
                <th style={headCell({ width: 120, textAlign: "center" })}>{t.col.resultShort}</th>
              </tr>
            </thead>
            <tbody>
              {subjects.map((subject, index) => {
                const outcome = getSubjectResult(subject);
                const failed = outcome === "fail" || outcome === "absent";
                const mark = subject.is_absent
                  ? t.absentShort
                  : subject.mark === null || subject.mark === undefined || subject.mark === ""
                    ? "—"
                    : printValue(subject.mark);
                return (
                  <tr key={subject.book_id ?? index} style={{ background: "transparent", color: failed ? FAIL : undefined }}>
                    <td style={cell({ textAlign: "center", color: failed ? FAIL : INK })}>{toBanglaDigits(index + 1)}</td>
                    <td style={cell({ fontWeight: 500, color: failed ? FAIL : INK })}>{subject.subject_name || "—"}</td>
                    <td style={cell({ textAlign: "center", color: failed ? FAIL : INK })}>
                      {subject.full_marks === undefined || subject.full_marks === null ? "—" : printValue(subject.full_marks)}
                    </td>
                    <td style={cell({ textAlign: "center", fontWeight: 500, color: failed ? FAIL : INK })}>{mark}</td>
                    {index === 0 && (
                      <td
                        rowSpan={subjects.length}
                        style={cell({
                          textAlign: "center",
                          height: "auto",
                          fontSize: 34,
                          fontWeight: 800,
                          color: isAbsent ? FAIL : INK,
                          background: BLUE_SOFT,
                        })}
                      >
                        {resultText}
                      </td>
                    )}
                  </tr>
                );
              })}
              <tr style={{ background: BLUE_SOFT }}>
                <td colSpan={3} style={cell({ fontWeight: 600, paddingInlineStart: 44 })}>{t.col.totalMarks}</td>
                <td colSpan={2} style={cell({ textAlign: "center", fontWeight: 600 })}>{isAbsent ? "-" : printCell(row, "total")}</td>
              </tr>
              <tr style={{ background: "transparent" }}>
                <td colSpan={3} style={cell({ fontWeight: 600, paddingInlineStart: 44 })}>{t.col.averageMark}</td>
                <td colSpan={2} style={cell({ textAlign: "center", fontWeight: 600 })}>{isAbsent ? "-" : printCell(row, "average")}</td>
              </tr>
            </tbody>
          </table>
        )}

        {/* নিচের অংশ: স্বাক্ষর - দুই পাশে ভেতরে চাপানো, মার্ক টেবিলের সীমানার ভেতরেই থাকে।
            (overflow ঠেকাতে কলাম minmax(0,1fr) - লম্বা লেবেল/ছবিতে কলাম টেবিলের বাইরে ঠেলে না।) */}
        <div
            style={{
              marginTop: "auto",
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              columnGap: 12,
              alignItems: "end",
              minHeight: 64,
              paddingInline: 36,
            }}
          >
            {signatures.map((signature) => (
              <div
                key={signature.key}
                style={{
                  gridColumn: signature.position === "left" ? 1 : signature.position === "center" ? 2 : 3,
                  gridRow: 1,
                  justifySelf: signature.position === "left" ? "start" : signature.position === "center" ? "center" : "end",
                  textAlign: "center",
                }}
              >
                <SignatureImage source={signatureSource(signature.key)} classId={row?.class_id} height="44px" />
                <div style={{ borderTop: `1.5px solid ${INK}`, padding: "3px 6px 0", fontSize: 16 * fz, fontWeight: 700, whiteSpace: "nowrap" }}>
                  {signature.label}
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="print-page-break" style={{ display: "flex", justifyContent: "center" }}>
      <div style={{ width: stageW * scale * PX_TO_MM + "mm", height: stageH * scale * PX_TO_MM + "mm", overflow: "hidden", flex: "none" }}>
        <div style={{ width: stageW, height: stageH, transform: `scale(${scale})`, transformOrigin: "top left" }}>
          {sheet}
        </div>
      </div>
    </div>
  );
};

export default TranscriptMarksheet;
