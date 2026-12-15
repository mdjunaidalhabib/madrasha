import { useEffect } from "react";
import { useBrandingStore } from "../../store/brandingStore";
import type { ReportSignatureRole } from "../../services/brandingApi";

/** কোন স্বাক্ষর: প্রতিষ্ঠানের ভূমিকা, অথবা নির্দিষ্ট শ্রেণির শ্রেণি শিক্ষক। */
export type SignatureSource = ReportSignatureRole | "class_teacher";

/**
 * সেটিংস → রিপোর্ট ডিজাইন → "স্বাক্ষরের ছবি"-তে আপলোড করা ছবি। না থাকলে null -
 * তখন রিপোর্ট আগের মতোই শুধু দাগ ও লেখা ছাপে।
 */
export function useSignatureImage(source: SignatureSource, classId?: number | string | null): string | null {
  const signatures = useBrandingStore((s) => s.branding?.report_signatures);
  const fetchBranding = useBrandingStore((s) => s.fetchBranding);
  useEffect(() => {
    void fetchBranding();
  }, [fetchBranding]);
  if (!signatures) return null;
  if (source === "class_teacher") {
    return classId != null && classId !== "" ? signatures.class_teachers?.[String(classId)] || null : null;
  }
  return signatures[source] || null;
}

/**
 * সেটিংসে দেওয়া ছাপার মাপ (১০০% = রিপোর্টের নিজস্ব মাপ) → গুণক। সব শ্রেণি শিক্ষকের
 * একটাই মাপ। `maxScale` দিয়ে ছোট জায়গা (যেমন আইডি কার্ড) সীমিত রাখা যায়।
 */
export function useSignatureScale(source: SignatureSource, maxScale = Infinity): number {
  const percent = useBrandingStore((s) => s.branding?.report_signatures?.sizes?.[source]);
  const scale = typeof percent === "number" && percent > 0 ? percent / 100 : 1;
  return Math.min(scale, maxScale);
}

/**
 * স্বাক্ষরের নিচের লেখা: সেটিংসে কাস্টম লেখা দিলে সেটা, না হলে `fallback` (ভাষা অনুযায়ী ডিফল্ট)।
 * প্রধানের লেখা report_brand_layout.signature_text, বাকিগুলো report_signatures.labels।
 */
export function useSignatureCaption(source: SignatureSource, fallback: string): string {
  const custom = useBrandingStore((s) =>
    source === "head"
      ? s.branding?.report_brand_layout?.signature_text
      : s.branding?.report_signatures?.labels?.[source],
  );
  return custom?.trim() || fallback;
}

/**
 * স্বাক্ষরের ছবি, দাগের ঠিক উপরে বসার জন্য। উচ্চতা স্থির (height prop), তাই ছবি লোড
 * হওয়ার আগেই পেজ-ভাগের মাপ ঠিক থাকে। ছবি না থাকলে কিছুই রেন্ডার হয় না।
 */
export default function SignatureImage({
  source,
  classId,
  height = "12mm",
  maxScale,
  className = "",
}: {
  source: SignatureSource;
  classId?: number | string | null;
  /** রিপোর্টের নিজস্ব (১০০%) উচ্চতা; সেটিংসের মাপ এর উপর গুণ হয়। */
  height?: string;
  maxScale?: number;
  className?: string;
}) {
  const url = useSignatureImage(source, classId);
  const scale = useSignatureScale(source, maxScale);
  if (!url) return null;
  return (
    <SignatureImg url={url} height={scale === 1 ? height : `calc(${height} * ${scale})`} className={className} />
  );
}

/** ছবি + তার নিচে লেখা (দাগসহ লেখার নিজস্ব className), এক কলামে মাঝ বরাবর। */
export function SignedLabel({
  source,
  classId,
  label,
  height = "8mm",
  maxScale,
  className = "",
  labelClassName,
}: {
  source: SignatureSource;
  classId?: number | string | null;
  label: string;
  height?: string;
  maxScale?: number;
  className?: string;
  labelClassName?: string;
}) {
  const caption = useSignatureCaption(source, label);
  return (
    <span className={`inline-flex flex-col items-center ${className}`}>
      <SignatureImage source={source} classId={classId} height={height} maxScale={maxScale} />
      <span className={labelClassName}>{caption}</span>
    </span>
  );
}

function SignatureImg({ url, height, className }: { url: string; height: string; className: string }) {
  return (
    <img
      src={url}
      alt=""
      draggable={false}
      className={`report-signature-image mx-auto block w-auto max-w-full object-contain ${className}`}
      style={{ height }}
    />
  );
}
