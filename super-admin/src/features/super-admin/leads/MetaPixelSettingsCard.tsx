import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { Activity, AlertTriangle, CheckCircle2, Loader2, Save } from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import adminApi from "../../../services/adminApi";

type PixelSettings = { enabled: boolean; pixelId: string | null };

const API = "/super/leads/meta-pixel";
const PIXEL_ID = /^\d{15,16}$/;
const input = "w-full rounded-lg border bg-white px-3 py-2 font-mono text-sm tracking-wide text-slate-900 outline-none focus:ring-2 dark:bg-slate-800 dark:text-slate-100";
const apiMessage = (err: unknown, fallback: string) =>
  ((err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback).split(" / ")[0];

function idError(pixelId: string, enabled: boolean) {
  if (!pixelId) return enabled ? "চালু করতে Pixel ID দিন।" : "";
  if (!/^\d+$/.test(pixelId)) return "Pixel ID-তে শুধু সংখ্যা থাকবে।";
  if (!PIXEL_ID.test(pixelId)) return "Pixel ID ১৫ বা ১৬ অঙ্কের হতে হবে।";
  return "";
}

/** Super Admin → Settings → Facebook / Meta Pixel: the Pixel on the EMS
 * marketing site (PageView on every page, Lead after a demo request). */
export default function MetaPixelSettingsCard() {
  const toast = useToastStore((s) => s.show);
  const location = useLocation();
  const cardRef = useRef<HTMLFormElement>(null);
  const [saved, setSaved] = useState<PixelSettings | null>(null);
  const [pixelId, setPixelId] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);

  const apply = (data: PixelSettings) => {
    setSaved(data);
    setPixelId(data.pixelId ?? "");
    setEnabled(data.enabled);
    setTouched(false);
  };
  const load = () => {
    setLoadError(false);
    adminApi.get(API).then((res) => apply(res.data.data)).catch(() => setLoadError(true));
  };
  useEffect(load, []);
  useEffect(() => {
    if (location.hash === "#meta-pixel" && saved) cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [location.hash, Boolean(saved)]);

  const error = idError(pixelId, enabled);
  const dirty = !!saved && (pixelId !== (saved.pixelId ?? "") || enabled !== saved.enabled);
  const live = !!saved?.enabled && !!saved.pixelId;

  async function save(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (error || saving) return;
    setSaving(true);
    try {
      const res = await adminApi.put(API, { enabled, pixelId: pixelId || null });
      apply(res.data.data);
      toast(res.data.data.enabled ? "Meta Pixel সেভ হয়েছে — সাইটে এখনই চালু" : "Meta Pixel সেভ হয়েছে — সাইটে বন্ধ আছে", "success");
    } catch (err) {
      toast(apiMessage(err, "সেভ করা যায়নি"), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      id="meta-pixel" ref={cardRef} onSubmit={save} noValidate
      className="scroll-mt-24 rounded-2xl border bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900"
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-indigo-50 p-2 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400"><Activity size={20} /></span>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Facebook / Meta Pixel</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">EMS ওয়েবসাইটের (হোম, প্রাইসিং, ডেমো) প্রতিটি পেজে PageView, আর ডেমো ফর্ম সফলভাবে জমা হলে একবার Lead ইভেন্ট যাবে।</p>
          </div>
        </div>
        {saved && (
          <label className="flex cursor-pointer items-center gap-3">
            <span className={`text-sm font-semibold ${enabled ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500"}`}>{enabled ? "চালু" : "বন্ধ"}</span>
            <button
              type="button" role="switch" aria-checked={enabled} aria-label="Meta Pixel চালু/বন্ধ" disabled={saving}
              onClick={() => setEnabled((v) => !v)}
              className={`relative h-7 w-12 rounded-full transition disabled:opacity-60 ${enabled ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`}
            >
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${enabled ? "left-6" : "left-1"}`} />
            </button>
          </label>
        )}
      </div>

      {loadError ? (
        <p role="alert" className="text-sm text-rose-600">সেটিংস লোড করা যায়নি। <button type="button" className="underline" onClick={load}>আবার চেষ্টা</button></p>
      ) : !saved ? (
        <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
      ) : (
        <div className="space-y-4">
          <label className="block max-w-md">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Pixel ID</span>
            <input
              value={pixelId}
              onChange={(e) => setPixelId(e.target.value.replace(/\s/g, ""))}
              onBlur={() => setTouched(true)}
              inputMode="numeric" autoComplete="off" maxLength={20} placeholder="যেমন 123456789012345" dir="ltr"
              aria-invalid={touched && !!error} aria-describedby="meta-pixel-help"
              className={`${input} ${touched && error ? "border-rose-400 focus:border-rose-500 focus:ring-rose-500/10" : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/10 dark:border-slate-700"}`}
            />
            <span id="meta-pixel-help" className={`mt-1.5 block text-xs ${touched && error ? "text-rose-600" : "text-slate-500"}`}>
              {touched && error ? error : "Events Manager → Data sources → আপনার Pixel → Settings থেকে ১৫–১৬ অঙ্কের ID।"}
            </span>
          </label>

          {live ? (
            <p className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"><CheckCircle2 size={16} className="shrink-0" />সাইটে এখন Pixel <span dir="ltr" className="font-mono">{saved.pixelId}</span> চালু আছে।</p>
          ) : (
            <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"><AlertTriangle size={16} className="mt-0.5 shrink-0" />সাইটে এখন কোনো Pixel লোড হচ্ছে না।</p>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="submit" disabled={saving || !dirty}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}সেভ করুন
            </button>
            {dirty && <span className="text-xs text-slate-500">পরিবর্তন সেভ করা হয়নি</span>}
          </div>
        </div>
      )}
    </form>
  );
}
