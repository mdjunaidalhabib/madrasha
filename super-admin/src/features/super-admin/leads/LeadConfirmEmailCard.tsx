import { useEffect, useState } from "react";
import { MailCheck, Send, AlertTriangle, CheckCircle2, XCircle, RotateCcw } from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import adminApi from "../../../services/adminApi";

const DEMO_TYPES = [
  { key: "madrasa", label: "মাদরাসা" },
  { key: "school", label: "স্কুল" },
  { key: "college", label: "কলেজ" },
  { key: "kindergarten", label: "কিন্ডারগার্টেন" },
] as const;
type DemoType = (typeof DEMO_TYPES)[number]["key"];
type DemoTab = "general" | DemoType;
type TypeDemo = { url: string; note: string };
type Form = { enabled: boolean; subject: string; body: string; demoUrl: string; demoNote: string; demoByType: Record<DemoType, TypeDemo> };
type Loaded = {
  enabled: boolean; subject: string; body: string; demoUrl: string | null; demoNote: string | null;
  demoByType: Partial<Record<DemoType, { url: string | null; note: string | null }>>;
  emailConfigured: boolean; defaults: { subject: string; body: string };
};
type TestResult = { success: boolean; error?: string; to: string };

const API = "/super/leads/confirm-email";
const input = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const apiMessage = (err: unknown, fallback: string) =>
  ((err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback).split(" / ")[0];
const toForm = (d: Loaded): Form => ({
  enabled: d.enabled, subject: d.subject, body: d.body, demoUrl: d.demoUrl ?? "", demoNote: d.demoNote ?? "",
  demoByType: Object.fromEntries(DEMO_TYPES.map(({ key }) => [key, { url: d.demoByType?.[key]?.url ?? "", note: d.demoByType?.[key]?.note ?? "" }])) as Record<DemoType, TypeDemo>,
});
const sameForm = (a: Form, b: Form) => JSON.stringify(a) === JSON.stringify(b);

/** Super Admin → Settings: the automatic "we got your request" email (with the
 * demo link) sent to whoever fills the public demo form. */
export default function LeadConfirmEmailCard() {
  const toast = useToastStore((s) => s.show);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testTo, setTestTo] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [tab, setTab] = useState<DemoTab>("general");
  const [testType, setTestType] = useState<DemoTab>("madrasa");

  const apply = (d: Loaded) => { setLoaded(d); setForm(toForm(d)); };
  const load = () => {
    setLoadError(false);
    adminApi.get(API).then((res) => apply(res.data.data)).catch(() => setLoadError(true));
  };
  useEffect(load, []);

  const dirty = Boolean(loaded && form && !sameForm(form, toForm(loaded)));
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => f && { ...f, [key]: value });
  const setDemo = (field: keyof TypeDemo, value: string) => setForm((f) => {
    if (!f) return f;
    if (tab === "general") return { ...f, [field === "url" ? "demoUrl" : "demoNote"]: value };
    return { ...f, demoByType: { ...f.demoByType, [tab]: { ...f.demoByType[tab], [field]: value } } };
  });

  async function save(patch?: Partial<Form>) {
    if (!form) return;
    const next = { ...form, ...patch };
    if (next.enabled && !next.demoUrl.trim()) return toast("চালু করার আগে ডেমো লিংক দিন", "error");
    setSaving(true);
    try {
      const res = await adminApi.put(API, {
        enabled: next.enabled, subject: next.subject, body: next.body,
        demoUrl: next.demoUrl.trim(), demoNote: next.demoNote.trim(),
        demoByType: Object.fromEntries(DEMO_TYPES.map(({ key }) => [key, { url: next.demoByType[key].url.trim(), note: next.demoByType[key].note.trim() }])),
      });
      apply(res.data.data);
      toast(patch?.enabled !== undefined ? (patch.enabled ? "কনফার্মেশন ইমেইল চালু হয়েছে" : "কনফার্মেশন ইমেইল বন্ধ হয়েছে") : "সেভ হয়েছে", "success");
    } catch (err) {
      toast(apiMessage(err, "সেভ করা যায়নি"), "error");
    } finally {
      setSaving(false);
    }
  }

  async function sendTest() {
    const to = testTo.trim();
    if (!to) return toast("টেস্ট পাঠানোর ইমেইল দিন", "error");
    setTesting(true);
    setTestResult(null);
    try {
      const res = await adminApi.post(`${API}/test`, { to, institutionType: testType === "general" ? "other" : testType });
      const result = { ...res.data.data, to } as TestResult;
      setTestResult(result);
      toast(result.success ? "টেস্ট ইমেইল পাঠানো হয়েছে" : "টেস্ট ইমেইল পাঠানো যায়নি", result.success ? "success" : "error");
    } catch (err) {
      toast(apiMessage(err, "টেস্ট পাঠানো যায়নি"), "error");
    } finally {
      setTesting(false);
    }
  }

  const warnings = loaded && form ? [
    !loaded.emailConfigured && "ইমেইল (SMTP) কনফিগার করা নেই — উপরের \"Email (SMTP)\" সেকশনে সেট করুন (যেমন Resend), নইলে ইমেইল যাবে না।",
    !form.demoUrl.trim() && "সাধারণ ডেমো লিংক দেওয়া নেই — এটি না দিলে চালু করা যাবে না।",
    ...DEMO_TYPES.filter(({ key }) => form.demoByType[key].note.trim() && !form.demoByType[key].url.trim())
      .map(({ label }) => `${label}-এর লগইন তথ্য আছে কিন্তু লিংক নেই — লিংক না দিলে ${label}-এর জন্যও সাধারণ ডেমোই যাবে।`),
  ].filter(Boolean) as string[] : [];

  return (
    <div className="rounded-2xl border bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-emerald-50 p-2 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400"><MailCheck size={20} /></span>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">গ্রাহককে কনফার্মেশন ইমেইল</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">ডেমো ফর্ম পূরণ করলেই ফর্মে দেওয়া ইমেইলে সাথে সাথে ধন্যবাদ বার্তা ও ডেমো লিংক যাবে।</p>
          </div>
        </div>
        {form && (
          <label className="flex cursor-pointer items-center gap-3">
            <span className={`text-sm font-semibold ${form.enabled ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500"}`}>{form.enabled ? "চালু" : "বন্ধ"}</span>
            <button
              type="button" role="switch" aria-checked={form.enabled} aria-label="কনফার্মেশন ইমেইল চালু/বন্ধ" disabled={saving}
              onClick={() => save({ enabled: !form.enabled })}
              className={`relative h-7 w-12 rounded-full transition disabled:opacity-60 ${form.enabled ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`}
            >
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${form.enabled ? "left-6" : "left-1"}`} />
            </button>
          </label>
        )}
      </div>

      {loadError ? (
        <p role="alert" className="text-sm text-rose-600">সেটিংস লোড করা যায়নি। <button className="underline" onClick={load}>আবার চেষ্টা</button></p>
      ) : !form || !loaded ? (
        <div className="space-y-3"><div className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" /><div className="h-32 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" /></div>
      ) : (
        <div className="space-y-5">
          {warnings.length > 0 && (
            <ul className="space-y-2">
              {warnings.map((w) => <li key={w} className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{w}</li>)}
            </ul>
          )}

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            বিষয় (Subject)
            <input className={`${input} mt-1`} maxLength={200} value={form.subject} onChange={(e) => set("subject", e.target.value)} />
          </label>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            মূল বার্তা
            <textarea className={`${input} mt-1 min-h-[160px] leading-relaxed`} maxLength={5000} value={form.body} onChange={(e) => set("body", e.target.value)} />
            <span className="mt-1 block text-xs font-normal text-slate-500">
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{"{name}"}</code> = নাম, <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{"{institution}"}</code> = প্রতিষ্ঠান, <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{"{demo_link}"}</code> = ডেমো লিংক, <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{"{demo_button}"}</code> = বাটন ও লগইন তথ্য এখানে বসবে (আলাদা অনুচ্ছেদে লিখুন; না লিখলে বার্তার শেষে বসবে)। ফাঁকা লাইন দিলে নতুন অনুচ্ছেদ।
            </span>
          </label>

          <fieldset className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <legend className="px-1 text-sm font-semibold text-slate-700 dark:text-slate-200">প্রতিষ্ঠান অনুযায়ী ডেমো লিংক ও লগইন</legend>
            <p className="mb-3 text-xs text-slate-500">ফর্মে বেছে নেওয়া প্রতিষ্ঠানের ধরন অনুযায়ী আলাদা ডেমো যাবে। যে ধরনের লিংক নেই (আর "অন্যান্য"), তাদের কাছে সাধারণ ডেমো যাবে।</p>
            <div role="tablist" className="mb-4 flex flex-wrap gap-2">
              {([{ key: "general", label: "সাধারণ" }, ...DEMO_TYPES] as { key: DemoTab; label: string }[]).map(({ key, label }) => {
                const on = tab === key;
                const filled = key === "general" ? Boolean(form.demoUrl.trim()) : Boolean(form.demoByType[key].url.trim());
                return (
                  <button key={key} type="button" role="tab" aria-selected={on} onClick={() => setTab(key)}
                    className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition ${on ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300" : "border-slate-200 text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:text-slate-300"}`}>
                    <span className={`h-2 w-2 rounded-full ${filled ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`} aria-hidden />
                    {label}{key === "general" && <span className="text-rose-500">*</span>}
                  </button>
                );
              })}
            </div>
            {(() => {
              const current = tab === "general" ? { url: form.demoUrl, note: form.demoNote } : form.demoByType[tab];
              const label = tab === "general" ? "সাধারণ" : DEMO_TYPES.find((t) => t.key === tab)!.label;
              return (
                <div className="grid gap-4 md:grid-cols-2">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    {label} — ডেমো লিংক
                    <input className={`${input} mt-1`} type="url" maxLength={500} value={current.url} onChange={(e) => setDemo("url", e.target.value)} placeholder={tab === "general" ? "https://demo.yourdomain.com" : "ফাঁকা থাকলে সাধারণ ডেমো যাবে"} />
                    <span className="mt-1 block text-xs font-normal text-slate-500">ইমেইলে "ডেমো দেখুন" বাটন এই লিংকে যাবে।</span>
                  </label>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    {label} — ডেমো লগইন / অতিরিক্ত তথ্য <span className="font-normal text-slate-400">(ঐচ্ছিক)</span>
                    <textarea className={`${input} mt-1 min-h-[72px]`} maxLength={1000} value={current.note} onChange={(e) => setDemo("note", e.target.value)} placeholder={"প্রতিষ্ঠান কোড: 501\nইউজার: demo  ·  পাসওয়ার্ড: demo123"} />
                    <span className="mt-1 block text-xs font-normal text-slate-500">বাটনের নিচে আলাদা বক্সে দেখাবে।</span>
                  </label>
                </div>
              );
            })()}
          </fieldset>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={saving || !dirty} onClick={() => save()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{saving ? "সেভ হচ্ছে…" : "সেভ করুন"}</button>
            <button type="button" disabled={saving || (form.subject === loaded.defaults.subject && form.body === loaded.defaults.body)} onClick={() => setForm({ ...form, subject: loaded.defaults.subject, body: loaded.defaults.body })} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"><RotateCcw size={14} />ডিফল্ট লেখা</button>
            {dirty && <span className="text-xs text-amber-600">সেভ করা হয়নি এমন পরিবর্তন আছে</span>}
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <select className={`${input} w-auto`} value={testType} onChange={(e) => setTestType(e.target.value as DemoTab)} aria-label="কোন প্রতিষ্ঠানের ডেমো টেস্ট করবেন">
              {DEMO_TYPES.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
              <option value="general">অন্যান্য (সাধারণ)</option>
            </select>
            <input className={`${input} max-w-xs`} type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="টেস্টের জন্য আপনার ইমেইল" aria-label="টেস্ট ইমেইল ঠিকানা" />
            <button type="button" disabled={testing || dirty || !testTo.trim()} onClick={sendTest} className="flex items-center gap-2 rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-950/40">
              <Send size={15} />{testing ? "পাঠানো হচ্ছে…" : "টেস্ট ইমেইল পাঠান"}
            </button>
            <p className="w-full text-xs text-slate-500">{dirty ? "আগে সেভ করুন — টেস্টে সেভ করা লেখাই যাবে।" : "প্রতিষ্ঠানের ধরন বেছে নিয়ে সেভ করা লেখাটি নিজের ইমেইলে পাঠিয়ে দেখুন (বন্ধ থাকলেও)।"}</p>
          </div>
          {testResult && (
            <p className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
              {testResult.success ? <CheckCircle2 size={15} className="text-emerald-500" /> : <XCircle size={15} className="text-rose-500" />}
              <span className="text-slate-700 dark:text-slate-200">{testResult.to}</span>
              {!testResult.success && <span className="text-xs text-rose-600">{testResult.error || "পাঠানো যায়নি"}</span>}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
