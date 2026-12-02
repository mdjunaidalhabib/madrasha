import { useMemo, type CSSProperties, type ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import { getSubjectResult } from "@madrasha/shared-ui/src/utils/subjectResult";
import { useBrandingStore } from "../../../store/brandingStore";
import { useDivisionGradeScales } from "../../ResultPanel/useClassGrading";
import { usePageContentBoxMm } from "../pagination/PageGeometryContext";
import { PX_TO_MM } from "../documents/engine/cardSheetLayout";
import { printCell, printValue } from "../printFormat";
import type { ReportText } from "../report.text";
import { transcriptBorderUri } from "./transcriptBorder";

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

const INK = "#111827";
const MUTED = "#475569";
const BLUE = "#2b6f9e";
const BLUE_SOFT = "#eaf5fc";
const LINE = "#1f2937";
const FAIL = "#b91c1c";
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
};

const gradeRange = (grade: any) => ({
  min: Number(grade.minMark ?? grade.min_mark ?? 0),
  max: Number(grade.maxMark ?? grade.max_mark ?? 0),
});

const labelStyle: CSSProperties = { fontSize: 17, color: MUTED, fontWeight: 500, whiteSpace: "nowrap" };
const valueStyle: CSSProperties = { fontSize: 18, color: INK, fontWeight: 700 };

const IdentityRow = ({ label, value }: { label: string; value: ReactNode }) => (
  <div style={{ display: "grid", gridTemplateColumns: "168px 14px 1fr", alignItems: "baseline", minHeight: 31 }}>
    <span style={labelStyle}>{label}</span>
    <span style={{ ...labelStyle, textAlign: "center" }}>:</span>
    <span style={valueStyle}>{value}</span>
  </div>
);

const TranscriptMarksheet = ({ row, subjects, infoFields, signatures, t, isMadrasa }: Props) => {
  const box = usePageContentBoxMm();
  const branding = useBrandingStore((s) => s.branding);
  const { generalGrades, madrasaGrades } = useDivisionGradeScales<any>(row?.class_id, row?.division_id);

  const scale = box
    ? Math.min(box.width / (STAGE_W * PX_TO_MM), box.height / (STAGE_H * PX_TO_MM))
    : 1;

  const instituteName = String(branding?.name || "").trim();
  const address = String(branding?.address || "").trim();
  const logo = branding?.report_logo || "";

  const border = useMemo(() => transcriptBorderUri(STAGE_W, STAGE_H, instituteName), [instituteName]);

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
  const rowH = Math.max(24, Math.min(40, Math.floor(470 / Math.max(rowCount, 1))));
  const cellFont = rowH < 30 ? 15 : 17;

  const identity: { label: string; value: string }[] = [
    { label: t.col.studentName, value: printCell(row, "student_name") },
    { label: t.col.fatherName, value: printCell(row, "father_name") },
    ...(row?.mother_name ? [{ label: t.col.motherName, value: printCell(row, "mother_name") }] : []),
    ...(instituteName ? [{ label: t.col.institutionName, value: instituteName }] : []),
  ];
  const identityKeys = new Set(["student_name", "father_name"]);
  const gridFields: { label: string; value: string }[] = [
    { label: t.classTerm, value: printCell(row, "class_name") },
    ...infoFields.filter((f) => !identityKeys.has(f.key)).map(({ label, value }) => ({ label, value })),
  ];

  const qrValue = [instituteName, row?.student_name, `${t.col.rollNo}: ${row?.roll ?? ""}`, row?.exam_name, row?.exam_year]
    .filter((part) => part !== undefined && part !== null && String(part).trim() !== "")
    .join(" | ");

  const cell = (extra?: CSSProperties): CSSProperties => ({
    border: `1px solid ${LINE}`,
    padding: "0 10px",
    height: rowH,
    fontSize: cellFont,
    color: INK,
    ...extra,
  });

  const sheet = (
    <div
      style={{
        position: "relative",
        width: STAGE_W,
        height: STAGE_H,
        background: "#fdfcf6",
        overflow: "hidden",
        fontFamily: "inherit",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact",
      }}
    >
      <img src={border} alt="" style={{ position: "absolute", inset: 0, width: STAGE_W, height: STAGE_H }} />

      {logo && (
        <img
          src={logo}
          alt=""
          style={{
            position: "absolute",
            left: (STAGE_W - 420) / 2,
            top: 560,
            width: 420,
            height: 420,
            objectFit: "contain",
            opacity: 0.07,
          }}
        />
      )}

      <div
        style={{
          position: "absolute",
          inset: 0,
          padding: "62px 70px 58px",
          display: "flex",
          flexDirection: "column",
          color: INK,
        }}
      >
        {/* প্রতিষ্ঠানের শিরোনাম */}
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 31, fontWeight: 800, lineHeight: 1.2, color: INK }}>{instituteName || " "}</div>
          {address && <div style={{ fontSize: 16, color: MUTED, marginTop: 4 }}>{address}</div>}
        </div>

        {logo && (
          <div style={{ display: "flex", justifyContent: "center", marginTop: 10 }}>
            <img src={logo} alt="" style={{ height: 82, width: 82, objectFit: "contain" }} />
          </div>
        )}

        <div style={{ textAlign: "center", marginTop: logo ? 10 : 18 }}>
          <div style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.25 }}>
            {printCell(row, "exam_name")} - {printCell(row, "exam_year")}
            {t.yearSuffix}
          </div>
          <div style={{ fontFamily: SERIF, fontSize: 42, fontWeight: 800, lineHeight: 1.2, marginTop: 2, letterSpacing: 0.5 }}>
            {t.title.marksheet}
          </div>
          <div style={{ width: 230, height: 3, margin: "6px auto 0", borderTop: `2px solid ${BLUE}`, borderBottom: `1px solid ${BLUE}`, boxSizing: "border-box" }} />
        </div>

        {/* পরিচয় + গ্রেড স্কেল */}
        <div style={{ display: "flex", gap: 20, marginTop: 20, alignItems: "flex-start" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {identity.map((item) => (
              <IdentityRow key={item.label} label={item.label} value={item.value} />
            ))}
          </div>
          {gradeScale.length > 0 && (
            <table
              style={{
                borderCollapse: "collapse",
                width: 176,
                flex: "none",
                border: `2px solid ${LINE}`,
                fontSize: 12.5,
                textAlign: "center",
                background: "#fff",
              }}
            >
              <thead>
                <tr>
                  <th style={{ border: `1px solid ${LINE}`, padding: "3px 2px", fontWeight: 600, background: BLUE_SOFT }}>{t.col.classInterval}</th>
                  <th style={{ border: `1px solid ${LINE}`, padding: "3px 2px", fontWeight: 600, background: BLUE_SOFT }}>{t.col.letterGrade}</th>
                </tr>
              </thead>
              <tbody>
                {gradeScale.map((grade) => (
                  <tr key={`${grade.name}-${grade.min}`}>
                    <td style={{ border: `1px solid ${LINE}`, padding: "2px" }}>
                      {toBanglaDigits(`${grade.min}-${grade.max}`)}
                    </td>
                    <td style={{ border: `1px solid ${LINE}`, padding: "2px", fontWeight: 700 }}>{grade.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* বাকি তথ্য - দুই কলাম */}
        {gridFields.length > 0 && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              columnGap: 28,
              marginTop: 6,
              paddingTop: 8,
              borderTop: `1px solid ${BLUE}`,
            }}
          >
            {gridFields.map((field) => (
              <div key={field.label} style={{ display: "grid", gridTemplateColumns: "150px 14px 1fr", alignItems: "baseline", minHeight: 30 }}>
                <span style={labelStyle}>{field.label}</span>
                <span style={{ ...labelStyle, textAlign: "center" }}>:</span>
                <span style={valueStyle}>{field.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* বিষয়ভিত্তিক ফলাফল */}
        {subjects.length > 0 && (
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 16, background: "rgba(255,255,255,.55)" }}>
            <thead>
              <tr style={{ background: BLUE_SOFT }}>
                <th style={cell({ width: 56, textAlign: "center", fontWeight: 700 })}>{t.col.serialShort}</th>
                <th style={cell({ textAlign: "start", fontWeight: 700 })}>{t.col.subjectName}</th>
                <th style={cell({ width: 96, textAlign: "center", fontWeight: 700 })}>{t.col.fullMarks}</th>
                <th style={cell({ width: 104, textAlign: "center", fontWeight: 700 })}>{t.col.obtainedMarks}</th>
                <th style={cell({ width: 120, textAlign: "center", fontWeight: 700 })}>{t.col.resultShort}</th>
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
                  <tr key={subject.book_id ?? index} style={failed ? { color: FAIL } : undefined}>
                    <td style={cell({ textAlign: "center", color: failed ? FAIL : INK })}>{toBanglaDigits(index + 1)}</td>
                    <td style={cell({ fontWeight: 500, color: failed ? FAIL : INK })}>{subject.subject_name || "—"}</td>
                    <td style={cell({ textAlign: "center", color: failed ? FAIL : INK })}>
                      {subject.full_marks === undefined || subject.full_marks === null ? "—" : printValue(subject.full_marks)}
                    </td>
                    <td style={cell({ textAlign: "center", fontWeight: 700, color: failed ? FAIL : INK })}>{mark}</td>
                    {index === 0 && (
                      <td
                        rowSpan={subjects.length}
                        style={cell({
                          textAlign: "center",
                          height: "auto",
                          fontSize: 34,
                          fontWeight: 800,
                          color: isAbsent ? FAIL : INK,
                          background: "rgba(234,245,252,.6)",
                        })}
                      >
                        {resultText}
                      </td>
                    )}
                  </tr>
                );
              })}
              <tr style={{ background: BLUE_SOFT }}>
                <td colSpan={3} style={cell({ fontWeight: 800 })}>{t.col.totalMarks}</td>
                <td colSpan={2} style={cell({ textAlign: "center", fontWeight: 800 })}>{isAbsent ? "-" : printCell(row, "total")}</td>
              </tr>
              <tr>
                <td colSpan={3} style={cell({ fontWeight: 800 })}>{t.col.averageMark}</td>
                <td colSpan={2} style={cell({ textAlign: "center", fontWeight: 800 })}>{isAbsent ? "-" : printCell(row, "average")}</td>
              </tr>
            </tbody>
          </table>
        )}

        {/* নিচের অংশ: QR + স্বাক্ষর */}
        <div style={{ marginTop: "auto", display: "flex", alignItems: "flex-end", gap: 24 }}>
          <div style={{ flex: "none", width: 92 }}>
            <div style={{ border: `2px solid ${LINE}`, padding: 4, background: "#fff", width: 92, height: 92, boxSizing: "border-box" }}>
              <QRCodeSVG value={qrValue || "marksheet"} size={80} level="M" style={{ width: "100%", height: "100%" }} />
            </div>
          </div>
          <div
            style={{
              flex: 1,
              display: "grid",
              gridTemplateColumns: "1fr 1fr 1fr",
              columnGap: 12,
              alignItems: "end",
              minHeight: 92,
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
                <div style={{ borderTop: `1.5px solid ${LINE}`, padding: "3px 6px 0", fontSize: 16, fontWeight: 700, whiteSpace: "nowrap" }}>
                  {signature.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="print-page-break" style={{ display: "flex", justifyContent: "center" }}>
      <div style={{ width: STAGE_W * scale * PX_TO_MM + "mm", height: STAGE_H * scale * PX_TO_MM + "mm", overflow: "hidden", flex: "none" }}>
        <div style={{ width: STAGE_W, height: STAGE_H, transform: `scale(${scale})`, transformOrigin: "top left" }}>
          {sheet}
        </div>
      </div>
    </div>
  );
};

export default TranscriptMarksheet;
