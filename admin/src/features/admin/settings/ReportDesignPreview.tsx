import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Eye } from "lucide-react";
import { useText } from "@madrasha/shared-ui/src/i18n";
import {
  ReportBackground,
  ReportBrandFooter,
  ReportBrandHeader,
  ReportWatermark,
} from "../../../components/Report/ReportBranding";
import type { BrandingPayload } from "../../../services/brandingApi";
import { brandingText } from "./branding.text";

// A4 portrait at CSS 96dpi: 210mm × 297mm.
const PAGE_W_PX = (210 / 25.4) * 96;
const PAGE_H_PX = (297 / 25.4) * 96;

/**
 * Live, scaled-down A4 page for the report-design settings page. Renders the
 * REAL report components (ReportBrandHeader/Footer/Watermark/Background) fed
 * with the page's unsaved draft values, so what you see here is exactly what
 * prints - no separate look-alike markup to drift out of sync.
 */
export default function ReportDesignPreview({ branding }: { branding: BrandingPayload }) {
  const t = useText(brandingText);
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / PAGE_W_PX);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const customOn = !!branding.report_header_footer_enabled;
  const isLetterhead = customOn && branding.report_print_mode === "letterhead";

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-3 dark:border-slate-800">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-800 dark:text-slate-200">
          <Eye size={15} className="text-blue-600 dark:text-blue-400" />
          {t.livePreview}
        </p>
        <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-500 dark:bg-slate-800 dark:text-slate-400">
          A4
        </span>
      </div>

      <div className="bg-slate-100 p-4 dark:bg-slate-950/60">
        <div
          ref={boxRef}
          className="relative w-full overflow-hidden rounded-sm bg-white shadow-md ring-1 ring-black/5"
          style={{ height: PAGE_H_PX * scale }}
        >
          <section
            className="print-page-preview report-print-page bg-white"
            data-report="table"
            data-paper-size="a4"
            data-orientation="portrait"
            aria-hidden="true"
            style={{
              "--report-bleed-top": "14mm",
              "--report-bleed-bottom": "10mm",
              "--report-bleed-left": "10mm",
              "--report-bleed-right": "10mm",
              width: PAGE_W_PX,
              height: PAGE_H_PX,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
              position: "absolute",
              top: 0,
              left: 0,
              boxShadow: "none",
              pointerEvents: "none",
            } as CSSProperties}
          >
            {!isLetterhead && (
              <>
                <ReportBackground brandingOverride={branding} />
                <ReportWatermark brandingOverride={branding} />
              </>
            )}
            <ReportBrandFooter brandingOverride={branding} />
            <ReportBrandHeader brandingOverride={branding} />
            <div className="report-content-body">
              <h2 className="text-center" style={{ fontSize: 24, marginTop: 6 }}>
                {t.previewSampleTitle}
              </h2>
              <p className="text-center" style={{ fontSize: 14, color: "#475569", marginTop: 4 }}>
                {t.previewSampleMeta}
              </p>
              <div style={{ marginTop: 18, border: "1px solid #cbd5e1" }}>
                {Array.from({ length: 14 }, (_, i) => (
                  <div
                    key={i}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "8% 42% 25% 25%",
                      height: 30,
                      borderTop: i ? "1px solid #e2e8f0" : undefined,
                      background: i === 0 ? "rgba(241,245,249,0.85)" : undefined,
                    }}
                  >
                    {[0, 1, 2, 3].map((c) => (
                      <div
                        key={c}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          padding: "0 10px",
                          borderLeft: c ? "1px solid #e2e8f0" : undefined,
                        }}
                      >
                        <span
                          style={{
                            display: "block",
                            height: i === 0 ? 9 : 7,
                            width: `${c === 1 ? 70 - (i % 4) * 9 : c === 0 ? 50 : 55 - (i % 3) * 8}%`,
                            borderRadius: 4,
                            background: i === 0 ? "#94a3b8" : "#cbd5e1",
                          }}
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>

      <div className="space-y-1.5 border-t border-gray-100 px-4 py-3 dark:border-slate-800">
        <p className="text-xs text-gray-500 dark:text-slate-400">{t.livePreviewHint}</p>
        {customOn && (
          <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-400">
            {isLetterhead ? t.previewLetterhead : t.previewCustomOn}
          </p>
        )}
      </div>
    </div>
  );
}
