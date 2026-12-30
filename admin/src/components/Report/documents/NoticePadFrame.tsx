import { useContext, type CSSProperties } from "react";
import { useBrandingStore } from "../../../store/brandingStore";
import type { NoticePadDesign } from "../../../store/noticeBoardReportStore";
import { toBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import { PageGeometryContext, type PageGeometry } from "../pagination/PageGeometryContext";
import { getDefaultPageMargins, getPaperHeightMm, getPaperWidthMm } from "../pagination/pageGeometry";

/**
 * "নোটিশ বোর্ড"-এর মাদরাসা প্যাড ডিজাইন (দুইটা):
 *   - pad-classic : সাদা হেডার (বিসমিল্লাহ + লোগো + মাদরাসার নাম), নিচে সবুজ-নীল ডবল দাগ,
 *                   মাঝে হালকা লোগো-ওয়াটারমার্ক, নিচে নীল ফুটার ব্যান্ড (ঠিকানা + ফোন)।
 *   - pad-banner  : উপরে পূর্ণ-প্রস্থ সবুজ ব্যানার (সাদা বৃত্তে লোগো + সাদা নাম) ও সোনালি রেখা,
 *                   ব্যানারের নিচে ঠিকানার সাদা ফালি, মাঝে ওয়াটারমার্ক, নিচে চিকন সবুজ ফুটার।
 *
 * নাম/ঠিকানা/ফোন/লোগো আসে ব্র্যান্ডিং সেটিংস থেকে (ReportBrandHeader-এর মতোই), তাই প্রতিটি মাদরাসার
 * নিজের তথ্য বসে। সব মাপ mm-এ - কাগজ A4/A5, পোর্ট্রেট/ল্যান্ডস্কেপ যাই হোক ঠিক মাপে বসে।
 * পুরো কাগজ জুড়ে (মার্জিনের বাইরেও) আঁকা হয় - PageGeometryContext থেকে মার্জিন বিয়োগ করে।
 */

type PadMetrics = {
  /** কাগজের উপর থেকে হেডার শেষ হওয়া পর্যন্ত (mm)। */
  headerMm: number;
  /** কাগজের নিচ থেকে ফুটার ব্যান্ডের উচ্চতা (mm)। */
  footerMm: number;
};

const METRICS: Record<Exclude<NoticePadDesign, "plain">, PadMetrics> = {
  "pad-classic": { headerMm: 40, footerMm: 7 },
  "pad-banner": { headerMm: 40, footerMm: 8 },
};

/** লেখার (নোটিশের) শুরু ও শেষের ন্যূনতম ফাঁকা - হেডার/ফুটারের সাথে মিশে না যেতে। */
const CONTENT_GAP_MM = 5;

/** নোটিশের লেখা পাতার কতটা ভেতরে বসবে - মার্জিন বাদ দিয়ে (মার্জিন আগেই পাতার padding-এ আছে)। */
export const getNoticePadInsetsMm = (
  design: NoticePadDesign,
  geometry: PageGeometry | null,
): { top: number; bottom: number } => {
  if (design === "plain") return { top: 0, bottom: 0 };
  const m = METRICS[design];
  const margins = geometry?.margins ?? { top: 0, bottom: 0 };
  // ডিফল্টের চেয়ে যতটা বেশি উপরের মার্জিন দেওয়া হয়, লেখা হেডারের নিচ থেকে ততটাই নামে।
  const extraTop = geometry ? Math.max(0, margins.top - getDefaultPageMargins(geometry.paperSize).top) : 0;
  return {
    top: Math.max(0, m.headerMm + CONTENT_GAP_MM + extraTop - margins.top),
    bottom: Math.max(0, m.footerMm + CONTENT_GAP_MM - margins.bottom),
  };
};

const printExact: CSSProperties = {
  WebkitPrintColorAdjust: "exact",
  printColorAdjust: "exact",
} as CSSProperties;

/** লম্বা নামেও যেন এক-দুই লাইনে আঁটে - অক্ষর সংখ্যা অনুযায়ী ফন্ট-সাইজ (px)। */
const nameFontPx = (name: string, wide: boolean): number => {
  const len = name.length;
  const base = wide ? 1 : 0.86;
  if (len <= 28) return Math.round(30 * base);
  if (len <= 44) return Math.round(26 * base);
  if (len <= 60) return Math.round(22 * base);
  if (len <= 80) return Math.round(19 * base);
  return Math.round(16 * base);
};

const BISMILLAH = "بسم الله الرحمن الرحيم";

type PadProps = {
  name: string;
  address: string;
  phones: string;
  logo: string | null;
  widthMm: number;
  heightMm: number;
};

const Watermark = ({ logo, widthMm, heightMm, top }: { logo: string | null; widthMm: number; heightMm: number; top: number }) => {
  if (!logo) return null;
  const size = Math.min(widthMm * 0.62, heightMm * 0.5);
  return (
    <img
      src={logo}
      alt=""
      style={{
        position: "absolute",
        left: `${(widthMm - size) / 2}mm`,
        top: `${top + (heightMm - top) / 2 - size / 2 - 6}mm`,
        width: `${size}mm`,
        height: `${size}mm`,
        objectFit: "contain",
        opacity: 0.07,
      }}
    />
  );
};

const BISMILLAH_BN = "বিসমিল্লাহির রাহমানির রাহিম";

/** প্যাড ১ - সাদা হেডার, চিকন নীল ফুটার। */
const ClassicPad = ({ name, address, phones, logo, widthMm, heightMm }: PadProps) => {
  const m = METRICS["pad-classic"];
  const green = "#0b6b3a";
  const blue = "#26308a";
  const logoMm = 22;
  const footerText = [address, phones].filter(Boolean).join("  |  ");

  return (
    <>
      <Watermark logo={logo} widthMm={widthMm} heightMm={heightMm - m.footerMm} top={m.headerMm} />

      {/* উপরে বাংলা বিসমিল্লাহ + সবুজ আন্ডারলাইন */}
      <div style={{ position: "absolute", top: "4mm", left: 0, width: "100%", display: "flex", justifyContent: "center" }}>
        <div style={{ borderBottom: `0.5mm solid ${green}`, padding: "0 6mm 0.6mm", color: green, fontSize: 11, fontWeight: 700, lineHeight: 1.2 }}>
          {BISMILLAH_BN}
        </div>
      </div>

      {/* লোগো (সবুজ রিং) + আরবি লাইন + নাম */}
      <div style={{ position: "absolute", top: "10.5mm", left: "10mm", right: "10mm", height: `${logoMm + 2}mm`, display: "flex", alignItems: "center", gap: "5mm" }}>
        {logo ? (
          <div
            style={{
              width: `${logoMm}mm`,
              height: `${logoMm}mm`,
              flex: "none",
              borderRadius: "50%",
              border: `1mm solid ${green}`,
              background: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            <img src={logo} alt="" style={{ width: "84%", height: "84%", objectFit: "contain" }} />
          </div>
        ) : null}
        <div style={{ flex: 1, textAlign: "center", paddingRight: logo ? `${logoMm + 5}mm` : 0 }}>
          <div style={{ color: "#9a3b2e", fontSize: 14, fontWeight: 600, lineHeight: 1.2, marginBottom: "1mm" }}>{BISMILLAH}</div>
          <div
            style={{
              color: green,
              fontFamily: "var(--font-report-heading)",
              fontWeight: 800,
              fontSize: nameFontPx(name, true),
              lineHeight: 1.15,
              overflowWrap: "anywhere",
            }}
          >
            {name}
          </div>
        </div>
      </div>

      {/* হেডারের নিচের গাঢ় দাগ */}
      <div style={{ position: "absolute", top: `${m.headerMm - 3}mm`, left: "8mm", right: "8mm" }}>
        <div style={{ height: "0.9mm", background: "#111827" }} />
        <div style={{ height: "0.3mm", background: green, marginTop: "0.6mm" }} />
      </div>

      {/* চিকন নীল ফুটার */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: `${m.footerMm}mm`,
          background: blue,
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 10mm",
          textAlign: "center",
          fontSize: 10.5,
          fontWeight: 600,
          lineHeight: 1.2,
          overflow: "hidden",
          whiteSpace: "nowrap",
        }}
      >
        {footerText}
      </div>
    </>
  );
};

/** প্যাড ২ - কোণাকুণি কাটা সবুজ ব্যানার (রেফারেন্সের মতো)। */
const BannerPad = ({ name, address, phones, logo, widthMm, heightMm }: PadProps) => {
  const m = METRICS["pad-banner"];
  const bannerMm = 36;
  const gold = "#ffd34d";
  const logoMm = 24;
  const cutTop = 32; // কোণাকুণি কাটার উপরের x (mm)
  const cutBottom = 46; // নিচের x (mm)

  return (
    <>
      <Watermark logo={logo} widthMm={widthMm} heightMm={heightMm - m.footerMm} top={m.headerMm} />

      {/* মূল সবুজ ব্যানার - বাঁ দিকে কোণাকুণি কাটা */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: `${bannerMm}mm`,
          background: "linear-gradient(100deg,#0a5a30 0%,#0b6b3a 50%,#0f7a42 100%)",
          clipPath: `polygon(${cutTop}mm 0, 100% 0, 100% 100%, ${cutBottom}mm 100%)`,
        }}
      />
      {/* উপরের বাঁ কোণে গাঢ় সবুজ ত্রিভুজ */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: `${cutTop + 10}mm`,
          height: "9mm",
          background: "#08492a",
          clipPath: `polygon(${cutTop - 6}mm 0, 100% 0, ${cutTop + 4}mm 100%)`,
        }}
      />
      {/* লোগোর নিচে বাঁ পাশের সবুজ ফালি */}
      <div
        style={{
          position: "absolute",
          top: `${bannerMm - 6}mm`,
          left: 0,
          width: `${cutBottom - 4}mm`,
          height: "6mm",
          background: "#0b6b3a",
          clipPath: `polygon(0 0, 100% 0, calc(100% - 4mm) 100%, 0 100%)`,
        }}
      />

      {/* লোগো - সাদা অংশে */}
      {logo ? (
        <div
          style={{
            position: "absolute",
            top: "5mm",
            left: "7mm",
            width: `${logoMm}mm`,
            height: `${logoMm}mm`,
            borderRadius: "50%",
            background: "#fff",
            border: "0.7mm solid #0b6b3a",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          <img src={logo} alt="" style={{ width: "86%", height: "86%", objectFit: "contain" }} />
        </div>
      ) : null}

      {/* ব্যানারের লেখা: আরবি লাইন, হলুদ নাম, ফোন */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: `${cutBottom + 2}mm`,
          right: "8mm",
          height: `${bannerMm}mm`,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          color: "#fff",
        }}
      >
        <div style={{ fontSize: 14, lineHeight: 1.2, opacity: 0.95, marginBottom: "1.5mm" }}>{BISMILLAH}</div>
        <div
          style={{
            color: gold,
            fontFamily: "var(--font-report-heading)",
            fontWeight: 800,
            fontSize: Math.round(nameFontPx(name, false) * 0.95),
            lineHeight: 1.15,
            overflowWrap: "anywhere",
          }}
        >
          {name}
        </div>
        {phones ? <div style={{ fontSize: 11.5, fontWeight: 700, marginTop: "1.5mm", color: gold }}>{phones}</div> : null}
      </div>

      {/* নিচের সবুজ ফুটার - ঠিকানা */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: `${m.footerMm}mm`,
          background: "linear-gradient(100deg,#0a5a30,#0b6b3a 50%,#0f7a42)",
          borderTop: "0.7mm solid #ffd34d",
          boxSizing: "border-box",
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 10mm",
          fontSize: 10.5,
          fontWeight: 600,
          whiteSpace: "nowrap",
          overflow: "hidden",
        }}
      >
        {address}
      </div>
    </>
  );
};

type NoticePadFrameProps = { design: NoticePadDesign };

/** পুরো কাগজ জুড়ে প্যাডের ব্যাকগ্রাউন্ড - লেখার পিছনে (z-index ০), ক্লিক/সিলেকশনে বাধা দেয় না। */
const NoticePadFrame = ({ design }: NoticePadFrameProps) => {
  const geometry = useContext(PageGeometryContext);
  const branding = useBrandingStore((s) => s.branding);

  if (design === "plain" || !geometry) return null;

  const { paperSize, orientation, margins } = geometry;
  const widthMm = getPaperWidthMm(paperSize, orientation);
  const heightMm = getPaperHeightMm(paperSize, orientation);

  const props: PadProps = {
    name: branding?.name ? toBanglaDigits(branding.name) : "",
    address: branding?.address ? toBanglaDigits(branding.address) : "",
    phones: (branding?.phones || []).filter(Boolean).map((p) => toBanglaDigits(p)).join(", "),
    logo: branding?.report_logo || null,
    widthMm,
    heightMm,
  };

  return (
    <div
      aria-hidden="true"
      data-notice-pad={design}
      style={{
        position: "absolute",
        zIndex: 0,
        top: `${-margins.top}mm`,
        left: `${-margins.left}mm`,
        width: `${widthMm}mm`,
        height: `${heightMm}mm`,
        overflow: "hidden",
        pointerEvents: "none",
        fontFamily: "var(--font-report-body)",
        ...printExact,
      }}
    >
      {design === "pad-classic" ? <ClassicPad {...props} /> : <BannerPad {...props} />}
    </div>
  );
};

export default NoticePadFrame;
