import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Crop, Loader2, Maximize, Sparkles, TriangleAlert } from "lucide-react";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { FOOTER_BAND_MM, FOOTER_IMAGE_GAP_MM, MIN_HEADER_ASPECT } from "../Report/ReportBranding";
import { commonText, getLang, localizeDigits, useText } from "@madrasha/shared-ui/src/i18n";
import {
  FULL_RECT,
  LOW_RES_WIDTH,
  MIN_CROP,
  clampRect,
  cropPixelSize,
  detectArea,
  findBannerBounds,
  findInkBounds,
  loadImage,
  renderCrop,
  type BgStrength,
  type CropRect,
} from "./signatureCrop";
import { bannerCropText, signatureCropText } from "./signatureCrop.text";

/** "header"/"footer": রিপোর্টের চওড়া ব্যানার - হালকা জমিন মোছা, প্রিভিউ কাগজের পাতায়। */
export type ImageCropMode = "signature" | "header" | "footer";

// A4 পোর্ট্রেটের মাপ (mm), ReportBranding-এর ব্যান্ডের সাথে মিলিয়ে।
const PAGE_MM = 210;
const MARGIN_MM = 10;
const BANNER_MAX_MM = {
  header: PAGE_MM / MIN_HEADER_ASPECT,
  footer: FOOTER_BAND_MM - FOOTER_IMAGE_GAP_MM + MARGIN_MM,
};
/** ২১০ মিমি চওড়ায় ~১৪৫ dpi - এর কমে লেখা ঝাপসা লাগে। */
const BANNER_LOW_RES_WIDTH = 1200;

type Handle = "move" | "draw" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const HANDLES: Exclude<Handle, "move" | "draw">[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const HANDLE_POS: Record<(typeof HANDLES)[number], string> = {
  nw: "left-0 top-0 cursor-nwse-resize",
  n: "left-1/2 top-0 cursor-ns-resize",
  ne: "left-full top-0 cursor-nesw-resize",
  e: "left-full top-1/2 cursor-ew-resize",
  se: "left-full top-full cursor-nwse-resize",
  s: "left-1/2 top-full cursor-ns-resize",
  sw: "left-0 top-full cursor-nesw-resize",
  w: "left-0 top-1/2 cursor-ew-resize",
};

const BG_OPTIONS: (BgStrength | null)[] = [null, "light", "normal", "strong"];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** টেনে আনা অনুযায়ী নতুন আয়তক্ষেত্র (সব মান ০-১ অনুপাতে)। */
function dragRect(handle: Handle, start: CropRect, from: { x: number; y: number }, to: { x: number; y: number }): CropRect {
  if (handle === "draw") {
    const x0 = Math.min(from.x, to.x);
    const y0 = Math.min(from.y, to.y);
    return clampRect({ x: x0, y: y0, w: Math.max(from.x, to.x) - x0, h: Math.max(from.y, to.y) - y0 });
  }
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (handle === "move") return clampRect({ ...start, x: start.x + dx, y: start.y + dy });
  let { x, y, w, h } = start;
  const right = start.x + start.w;
  const bottom = start.y + start.h;
  if (handle.includes("w")) {
    x = Math.min(Math.max(0, start.x + dx), right - MIN_CROP);
    w = right - x;
  }
  if (handle.includes("e")) w = Math.min(Math.max(MIN_CROP, start.w + dx), 1 - start.x);
  if (handle.includes("n")) {
    y = Math.min(Math.max(0, start.y + dy), bottom - MIN_CROP);
    h = bottom - y;
  }
  if (handle.includes("s")) h = Math.min(Math.max(MIN_CROP, start.h + dy), 1 - start.y);
  return clampRect({ x, y, w, h });
}

/**
 * স্বাক্ষরের ছবি আপলোডের আগে: কোন অংশ রিপোর্টে দেখাবে তা মার্ক করা (অটো-খোঁজা সহ) ও
 * কাগজের পটভূমি মোছা। হেডার/ফুটার ব্যানারেও একই ডায়ালগ (mode)। ফল আসল রেজোলিউশনের PNG - তাই বড় করে ছাপলেও মান নষ্ট হয় না।
 */
export default function SignatureCropDialog({
  src,
  mode = "signature",
  onCancel,
  onConfirm,
}: {
  /** বাছাই করা ফাইলের data URL। */
  src: string;
  mode?: ImageCropMode;
  onCancel: () => void;
  onConfirm: (dataUrl: string) => void;
}) {
  const signatureT = useText(signatureCropText);
  const bannerT = useText(bannerCropText);
  const banner = mode === "signature" ? null : mode;
  const t = banner ? { ...signatureT, ...bannerT } : signatureT;
  const findArea = banner ? findBannerBounds : findInkBounds;
  // সরু ব্যানারের কিনারা যেন ছোট কপিতে হারিয়ে না যায়।
  const findSide = banner ? 1200 : 600;
  const c = useText(commonText);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [rect, setRect] = useState<CropRect>(FULL_RECT);
  const [bg, setBg] = useState<BgStrength | "banner" | null>(mode === "signature" ? "normal" : "banner");
  const [checker, setChecker] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ handle: Handle; start: CropRect; from: { x: number; y: number }; id: number } | null>(null);

  useEffect(() => {
    let alive = true;
    loadImage(src)
      .then((loaded) => {
        if (!alive) return;
        setImg(loaded);
        setRect(detectArea(loaded, findArea, findSide) ?? FULL_RECT);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [src, findArea, findSide]);

  // ছোট প্রিভিউ - টানাটানির সময় প্রতি ফ্রেমে নয়, একটু থামলে।
  useEffect(() => {
    if (!img) return;
    const timer = window.setTimeout(() => {
      try {
        setPreview(renderCrop(img, rect, { background: bg, band: banner, maxSide: 900 }));
      } catch {
        setPreview(null);
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [img, rect, bg, banner]);

  const pointAt = (e: ReactPointerEvent) => {
    const box = stageRef.current!.getBoundingClientRect();
    return { x: clamp01((e.clientX - box.left) / box.width), y: clamp01((e.clientY - box.top) / box.height) };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !img) return;
    e.preventDefault();
    const handle = ((e.target as HTMLElement).dataset.handle as Handle | undefined) ?? "draw";
    const from = pointAt(e);
    dragRef.current = { handle, start: rect, from, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    setNotFound(false);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    setRect(dragRect(drag.handle, drag.start, drag.from, pointAt(e)));
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    dragRef.current = null;
    // শুধু ক্লিক (টানা ছাড়া) করলে আগের বক্স হারিয়ে না যায়।
    if (drag.handle === "draw") {
      const to = pointAt(e);
      if (Math.abs(to.x - drag.from.x) < MIN_CROP && Math.abs(to.y - drag.from.y) < MIN_CROP) setRect(drag.start);
    }
  };

  const autoDetect = () => {
    if (!img) return;
    const found = detectArea(img, findArea, findSide);
    setNotFound(!found);
    if (found) setRect(found);
  };

  const confirm = () => {
    if (!img || busy) return;
    setBusy(true);
    // বড় ছবিতে কয়েকশো মিলিসেকেন্ড লাগতে পারে - আগে স্পিনার আঁকতে দিই।
    window.setTimeout(() => {
      try {
        onConfirm(renderCrop(img, rect, { background: bg, band: banner }));
      } catch {
        setFailed(true);
        setBusy(false);
      }
    }, 30);
  };

  const lang = getLang();
  const size = img ? cropPixelSize(img, rect) : null;
  const cropAspect = size ? size.width / size.height : 1;
  // ব্যানার এত উঁচু যে সর্বোচ্চ উচ্চতায় আটকে গিয়ে পাশে ফাঁকা থাকবে (৫% পর্যন্ত চোখে পড়ে না)।
  const tooTall = !!banner && !!size && cropAspect * BANNER_MAX_MM[banner] < PAGE_MM * 0.95;
  const aspect = img ? img.naturalWidth / img.naturalHeight : 1;
  const chip =
    "inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

  return (
    <Modal open title={t.title} onClose={busy ? () => undefined : onCancel} maxWidthClassName="max-w-3xl">
      <div className="space-y-4">
        <p className="text-sm text-gray-600 dark:text-slate-300">{t.help}</p>

        {failed ? (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{t.failed}</p>
        ) : !img ? (
          <p className="flex items-center gap-2 py-10 text-sm text-gray-500 dark:text-slate-400">
            <Loader2 size={16} className="animate-spin" /> {t.loading}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={chip} onClick={autoDetect}>
                <Sparkles size={14} /> {t.auto}
              </button>
              <button
                type="button"
                className={chip}
                onClick={() => {
                  setRect(FULL_RECT);
                  setNotFound(false);
                }}
              >
                <Maximize size={14} /> {t.full}
              </button>
              {notFound && <span className="text-xs text-amber-700 dark:text-amber-400">{t.autoNotFound}</span>}
            </div>

            {/* মার্ক করার জায়গা: ছবির অনুপাতে, পর্দার উচ্চতার মধ্যে। */}
            <div className="flex justify-center rounded-xl bg-[repeating-conic-gradient(#e5e7eb_0%_25%,#f9fafb_0%_50%)] bg-[length:16px_16px] p-3 dark:bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)]">
              <div
                ref={stageRef}
                className="relative cursor-crosshair touch-none select-none overflow-hidden"
                style={{ width: `min(100%, calc(48vh * ${aspect}))`, aspectRatio: String(aspect) }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              >
                <img src={src} alt="" draggable={false} className="pointer-events-none block h-full w-full" />
                <div
                  data-handle="move"
                  aria-label={t.cropArea}
                  className="absolute cursor-move border-2 border-dashed border-white shadow-[0_0_0_9999px_rgba(15,23,42,0.55)] outline outline-1 outline-blue-500"
                  style={{
                    left: `${rect.x * 100}%`,
                    top: `${rect.y * 100}%`,
                    width: `${rect.w * 100}%`,
                    height: `${rect.h * 100}%`,
                  }}
                >
                  {HANDLES.map((h) => (
                    <span
                      key={h}
                      data-handle={h}
                      className={`absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 border-blue-600 bg-white shadow ${HANDLE_POS[h]}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {banner && (
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-gray-100 p-3 dark:border-slate-800">
                <input
                  type="checkbox"
                  checked={bg === "banner"}
                  onChange={(e) => setBg(e.target.checked ? "banner" : null)}
                  className="mt-0.5 h-4 w-4 accent-blue-600"
                />
                <span>
                  <span className="block text-sm font-medium text-gray-800 dark:text-slate-100">{bannerT.removeLight}</span>
                  <span className="block text-xs text-gray-500 dark:text-slate-400">{bannerT.removeLightHint}</span>
                </span>
              </label>
            )}

            {!banner && <div className="rounded-lg border border-gray-100 p-3 dark:border-slate-800">
              <p className="text-sm font-medium text-gray-800 dark:text-slate-100">{t.removeBg}</p>
              <p className="mb-2 text-xs text-gray-500 dark:text-slate-400">{t.removeBgHint}</p>
              <div role="radiogroup" aria-label={t.removeBg} className="inline-flex flex-wrap overflow-hidden rounded-lg border border-gray-200 dark:border-slate-700">
                {BG_OPTIONS.map((option) => {
                  const active = bg === option;
                  return (
                    <button
                      key={option ?? "off"}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setBg(option)}
                      className={`border-e border-gray-200 px-3 py-1.5 text-xs font-medium last:border-e-0 dark:border-slate-700 ${
                        active
                          ? "bg-blue-600 text-white"
                          : "text-gray-700 hover:bg-gray-50 dark:text-slate-200 dark:hover:bg-slate-800"
                      }`}
                    >
                      {t.bgLevel[option ?? "off"]}
                    </button>
                  );
                })}
              </div>
              {bg === "strong" && <p className="mt-1.5 text-xs text-gray-500 dark:text-slate-400">{t.bgStrongHint}</p>}
            </div>}

            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-gray-500 dark:text-slate-400">{t.preview}</p>
                  {!banner && <label className="flex cursor-pointer items-center gap-1.5 text-xs text-gray-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={checker}
                      onChange={(e) => setChecker(e.target.checked)}
                      className="h-3.5 w-3.5 accent-blue-600"
                    />
                    {t.showTransparency}
                  </label>}
                </div>
                {/* রিপোর্টের কাগজের মতো সাদা জমিনে, দাগ ও লেখাসহ; চাইলে চেক-নকশায় - স্বচ্ছ অংশ দেখা যায়। */}
                {banner ? (
                  <BannerPagePreview src={preview} band={banner} />
                ) : <div
                  className={`flex h-28 flex-col items-center justify-end rounded-lg border border-gray-200 px-4 pb-2 pt-3 ${
                    checker
                      ? "bg-[repeating-conic-gradient(#d1d5db_0%_25%,#ffffff_0%_50%)] bg-[length:14px_14px]"
                      : "bg-white"
                  }`}
                >
                  {preview && <img src={preview} alt="" className="min-h-0 max-w-full flex-1 object-contain" />}
                  <span className="mt-0.5 w-44 border-t border-gray-800 pt-0.5 text-center text-xs text-gray-800">
                    {t.sampleCaption}
                  </span>
                </div>}
              </div>
              {size && (
                <p className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-slate-400 sm:max-w-[14rem]">
                  <Crop size={13} className="shrink-0" />
                  {t.pixels(localizeDigits(size.width, lang), localizeDigits(size.height, lang))}
                </p>
              )}
            </div>

            {tooTall && (
              <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                <TriangleAlert size={14} className="mt-0.5 shrink-0" /> {bannerT.tooTall}
              </p>
            )}

            {size && size.width < (banner ? BANNER_LOW_RES_WIDTH : LOW_RES_WIDTH) && (
              <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                <TriangleAlert size={14} className="mt-0.5 shrink-0" /> {t.lowRes}
              </p>
            )}
          </>
        )}

        <div className="flex justify-end gap-2 border-t border-gray-100 pt-3 dark:border-slate-800">
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
            {c.cancel}
          </Button>
          <Button type="button" disabled={!img || failed || busy} onClick={confirm}>
            {busy && <Loader2 size={14} className="animate-spin" />}
            {t.confirm}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** A4 পাতার উপরের (হেডার) বা নিচের (ফুটার) অংশ - ছাপায় যে মাপে বসবে ঠিক সেই অনুপাতে। */
function BannerPagePreview({ src, band }: { src: string | null; band: "header" | "footer" }) {
  // আসল ফলের অনুপাত (নিরাপদ ফাঁকসহ), মার্ক করা বক্সের নয়।
  const [aspect, setAspect] = useState(PAGE_MM / 40);
  const pct = (mm: number) => `${(mm / PAGE_MM) * 100}%`;
  const heightMm = Math.min(BANNER_MAX_MM[band], PAGE_MM / aspect);
  const lines = (
    <div className="space-y-1.5" style={{ padding: `2% ${pct(MARGIN_MM)}` }}>
      {[45, 100, 100].map((w, i) => (
        <div key={i} className="mx-auto h-1.5 rounded bg-slate-200" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
  return (
    <div className="overflow-hidden rounded-sm border border-gray-200 bg-white shadow-sm">
      {band === "footer" && lines}
      <div className="relative" style={{ width: "100%", aspectRatio: String(PAGE_MM / heightMm) }}>
        {src && (
          <img
            src={src}
            alt=""
            onLoad={(e) => setAspect(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
            className="absolute inset-0 h-full w-full object-contain"
          />
        )}
      </div>
      {band === "header" && lines}
    </div>
  );
}
