import { useEffect } from "react";
import { create } from "zustand";

/** ছবি লোড না হলে এতক্ষণ পর আর অপেক্ষা নয় - রিপোর্ট যেন আটকে না থাকে। */
const MAX_WAIT_MS = 8000;

/**
 * ছবির অনুপাত (চওড়া ÷ উচ্চতা), URL ধরে। null = জানা যায়নি (লোড ব্যর্থ/দেরি)।
 * স্টোরে রাখা, যাতে রিপোর্টের হেডার আর পাতা-ভাগের হিসাব একই রেন্ডারে একই মান পায়।
 */
const useImageAspectStore = create<{ aspects: Record<string, number | null> }>(() => ({ aspects: {} }));

const started = new Set<string>();

function loadAspect(url: string) {
  if (started.has(url)) return;
  started.add(url);
  const settle = (aspect: number | null) => {
    window.clearTimeout(timer);
    useImageAspectStore.setState((s) => ({ aspects: { ...s.aspects, [url]: aspect } }));
  };
  const fail = () => {
    started.delete(url); // পরের বার আবার চেষ্টা
    settle(null);
  };
  const timer = window.setTimeout(fail, MAX_WAIT_MS);
  const img = new Image();
  img.onload = () => settle(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : null);
  img.onerror = fail;
  img.src = url;
}

/** `settled` = আর অপেক্ষার কিছু নেই (ছবি নেই, বা অনুপাত জানা, বা জানা সম্ভব হয়নি)। */
export function useImageAspect(url: string | null | undefined): { aspect: number | null; settled: boolean } {
  const known = useImageAspectStore((s) => (url ? s.aspects[url] : null));
  useEffect(() => {
    if (url) loadAspect(url);
  }, [url]);
  return { aspect: known ?? null, settled: known !== undefined };
}
