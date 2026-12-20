import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { BellRing, MessageSquare, Mail, Plus, Pencil, Trash2, Send, CheckCircle2, XCircle, X, AlertTriangle } from "lucide-react";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import adminApi from "../../../services/adminApi";

type Channel = "SMS" | "EMAIL" | "BOTH";
type Recipient = { id: number; name: string; phone: string | null; email: string | null; isActive: boolean };
type AlertSettings = { enabled: boolean; channel: Channel; recipients: Recipient[]; smsConfigured: boolean; emailConfigured: boolean };
type Delivery = { recipientId: number; name: string; channel: "SMS" | "EMAIL"; to: string; success: boolean; error?: string };

const API = "/super/leads/alert-settings";
const channels: { value: Channel; label: string; hint: string; icon: typeof MessageSquare }[] = [
  { value: "SMS", label: "শুধু SMS", hint: "মোবাইলে SMS যাবে", icon: MessageSquare },
  { value: "EMAIL", label: "শুধু ইমেইল", hint: "ইমেইলে বিস্তারিতসহ যাবে", icon: Mail },
  { value: "BOTH", label: "SMS + ইমেইল", hint: "দুটো মাধ্যমেই যাবে", icon: BellRing },
];
const input = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const apiMessage = (err: unknown, fallback: string) =>
  ((err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback).split(" / ")[0];

/** Super Admin → Settings → লিড সতর্কতা: who gets new-lead alerts, and by SMS / email / both. */
export default function LeadAlertSettingsCard() {
  const toast = useToastStore((s) => s.show);
  const location = useLocation();
  const cardRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<AlertSettings | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Recipient | "new" | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResults, setTestResults] = useState<Delivery[] | null>(null);

  const load = () => {
    setLoadError(false);
    adminApi.get(API).then((res) => setData(res.data.data)).catch(() => setLoadError(true));
  };
  useEffect(load, []);
  useEffect(() => {
    if (location.hash === "#lead-alerts" && data) cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [location.hash, Boolean(data)]);

  async function saveSetting(patch: Partial<Pick<AlertSettings, "enabled" | "channel">>) {
    if (!data) return;
    const previous = data;
    setData({ ...data, ...patch });
    setSaving(true);
    try {
      const res = await adminApi.put(API, patch);
      setData(res.data.data);
      toast(patch.enabled === undefined ? "পাঠানোর মাধ্যম আপডেট হয়েছে" : patch.enabled ? "লিড সতর্কতা চালু হয়েছে" : "লিড সতর্কতা বন্ধ হয়েছে", "success");
    } catch (err) {
      setData(previous);
      toast(apiMessage(err, "সেভ করা যায়নি"), "error");
    } finally {
      setSaving(false);
    }
  }

  async function toggleRecipient(r: Recipient) {
    try {
      await adminApi.patch(`${API}/recipients/${r.id}`, { isActive: !r.isActive });
      setData((d) => d && { ...d, recipients: d.recipients.map((x) => (x.id === r.id ? { ...x, isActive: !r.isActive } : x)) });
    } catch (err) {
      toast(apiMessage(err, "আপডেট করা যায়নি"), "error");
    }
  }

  function removeRecipient(r: Recipient) {
    useConfirmStore.getState().show({
      title: "প্রাপক মুছবেন?",
      message: `${r.name}-কে আর নতুন লিডের সতর্কতা পাঠানো হবে না।`,
      confirmText: "মুছে ফেলুন",
      danger: true,
      onConfirm: async () => {
        try {
          await adminApi.delete(`${API}/recipients/${r.id}`);
          setData((d) => d && { ...d, recipients: d.recipients.filter((x) => x.id !== r.id) });
          toast("প্রাপক মুছে ফেলা হয়েছে", "success");
        } catch (err) {
          toast(apiMessage(err, "মুছে ফেলা যায়নি"), "error");
        }
      },
    });
  }

  async function sendTest() {
    setTesting(true);
    setTestResults(null);
    try {
      const res = await adminApi.post(`${API}/test`);
      const results: Delivery[] = res.data.data.results;
      setTestResults(results);
      if (!results.length) toast("পাঠানোর মতো কোনো সক্রিয় প্রাপক নেই", "error");
      else if (results.every((r) => r.success)) toast("টেস্ট সতর্কতা পাঠানো হয়েছে", "success");
      else toast("কিছু সতর্কতা পাঠানো যায়নি — নিচে দেখুন", "error");
    } catch (err) {
      toast(apiMessage(err, "টেস্ট পাঠানো যায়নি"), "error");
    } finally {
      setTesting(false);
    }
  }

  const wantSms = data && data.channel !== "EMAIL";
  const wantEmail = data && data.channel !== "SMS";
  const active = data?.recipients.filter((r) => r.isActive) ?? [];
  const reachable = active.filter((r) => (wantSms && r.phone) || (wantEmail && r.email));
  const warnings = data ? [
    wantSms && !data.smsConfigured && "SMS গেটওয়ে কনফিগার করা নেই — উপরের \"SMS গেটওয়ে\" সেকশনে সেট করুন, নইলে SMS যাবে না।",
    wantEmail && !data.emailConfigured && "ইমেইল (SMTP) কনফিগার করা নেই — উপরের \"Email\" সেকশনে সেট করুন, নইলে ইমেইল যাবে না।",
    data.enabled && !reachable.length && "চালু আছে, কিন্তু নির্বাচিত মাধ্যমে পৌঁছানোর মতো কোনো সক্রিয় প্রাপক নেই।",
  ].filter(Boolean) as string[] : [];

  return (
    <div id="lead-alerts" ref={cardRef} className="scroll-mt-24 rounded-2xl border bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-indigo-50 p-2 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400"><BellRing size={20} /></span>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">নতুন লিডের সতর্কতা</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">ওয়েবসাইটের ডেমো ফর্মে নতুন লিড এলেই টিমকে সাথে সাথে জানানো হবে।</p>
          </div>
        </div>
        {data && (
          <label className="flex cursor-pointer items-center gap-3">
            <span className={`text-sm font-semibold ${data.enabled ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500"}`}>{data.enabled ? "চালু" : "বন্ধ"}</span>
            <button
              type="button" role="switch" aria-checked={data.enabled} aria-label="লিড সতর্কতা চালু/বন্ধ" disabled={saving}
              onClick={() => saveSetting({ enabled: !data.enabled })}
              className={`relative h-7 w-12 rounded-full transition disabled:opacity-60 ${data.enabled ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`}
            >
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${data.enabled ? "left-6" : "left-1"}`} />
            </button>
          </label>
        )}
      </div>

      {loadError ? (
        <p role="alert" className="text-sm text-rose-600">সেটিংস লোড করা যায়নি। <button className="underline" onClick={load}>আবার চেষ্টা</button></p>
      ) : !data ? (
        <div className="space-y-3"><div className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" /><div className="h-28 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" /></div>
      ) : (
        <div className="space-y-6">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">কীভাবে পাঠানো হবে</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {channels.map(({ value, label, hint, icon: Icon }) => {
                const on = data.channel === value;
                return (
                  <button
                    key={value} type="button" aria-pressed={on} disabled={saving}
                    onClick={() => !on && saveSetting({ channel: value })}
                    className={`flex items-start gap-3 rounded-xl border p-3 text-left transition disabled:opacity-60 ${on ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-500/20 dark:bg-indigo-950/40" : "border-slate-200 hover:border-indigo-300 dark:border-slate-700"}`}
                  >
                    <Icon size={18} className={on ? "mt-0.5 text-indigo-600 dark:text-indigo-400" : "mt-0.5 text-slate-400"} />
                    <span><span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">{label}</span><span className="block text-xs text-slate-500">{hint}</span></span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {warnings.length > 0 && (
            <ul className="space-y-2">
              {warnings.map((w) => <li key={w} className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{w}</li>)}
            </ul>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">কাকে পাঠানো হবে <span className="font-normal text-slate-400">({active.length.toLocaleString("bn-BD")} জন সক্রিয়)</span></h3>
              <button type="button" onClick={() => setEditing("new")} className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"><Plus size={14} />প্রাপক যোগ করুন</button>
            </div>
            {data.recipients.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700">এখনো কোনো প্রাপক নেই। যাদের কাছে নতুন লিডের খবর যাবে, তাদের যোগ করুন।</div>
            ) : (
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                {data.recipients.map((r) => (
                  <li key={r.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 ${r.isActive ? "" : "opacity-60"}`}>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{r.name}{!r.isActive && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800">বন্ধ</span>}</p>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                        <span className={`flex items-center gap-1 ${r.phone && wantSms ? "text-slate-600 dark:text-slate-300" : "text-slate-400"}`}><MessageSquare size={12} />{r.phone || "মোবাইল নেই"}</span>
                        <span className={`flex items-center gap-1 ${r.email && wantEmail ? "text-slate-600 dark:text-slate-300" : "text-slate-400"}`}><Mail size={12} />{r.email || "ইমেইল নেই"}</span>
                      </div>
                    </div>
                    <button type="button" role="switch" aria-checked={r.isActive} aria-label={`${r.name} — সতর্কতা চালু/বন্ধ`} onClick={() => toggleRecipient(r)} className={`relative h-6 w-10 shrink-0 rounded-full transition ${r.isActive ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`}>
                      <span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all ${r.isActive ? "left-5" : "left-1"}`} />
                    </button>
                    <button type="button" aria-label={`${r.name} এডিট`} onClick={() => setEditing(r)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><Pencil size={15} /></button>
                    <button type="button" aria-label={`${r.name} মুছুন`} onClick={() => removeRecipient(r)} className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"><Trash2 size={15} /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button type="button" disabled={testing || !reachable.length} onClick={sendTest} className="flex items-center gap-2 rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-950/40">
              <Send size={15} />{testing ? "পাঠানো হচ্ছে…" : "টেস্ট সতর্কতা পাঠান"}
            </button>
            <p className="text-xs text-slate-500">সক্রিয় প্রাপকদের কাছে নির্বাচিত মাধ্যমে একটি টেস্ট যাবে (সতর্কতা বন্ধ থাকলেও)। SMS-এ ব্যালেন্স খরচ হবে।</p>
          </div>
          {testResults && testResults.length > 0 && (
            <ul className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
              {testResults.map((t) => (
                <li key={`${t.recipientId}-${t.channel}`} className="flex flex-wrap items-center gap-2">
                  {t.success ? <CheckCircle2 size={15} className="text-emerald-500" /> : <XCircle size={15} className="text-rose-500" />}
                  <span className="font-medium text-slate-800 dark:text-slate-200">{t.name}</span>
                  <span className="text-slate-500">{t.channel === "SMS" ? "SMS" : "ইমেইল"} · {t.to}</span>
                  {!t.success && <span className="text-xs text-rose-600">{t.error || "পাঠানো যায়নি"}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {editing && (
        <RecipientDialog
          recipient={editing === "new" ? null : editing}
          close={() => setEditing(null)}
          saved={(r, isNew) => {
            setData((d) => d && { ...d, recipients: isNew ? [...d.recipients, r] : d.recipients.map((x) => (x.id === r.id ? r : x)) });
            setEditing(null);
            toast(isNew ? "প্রাপক যোগ হয়েছে" : "প্রাপক আপডেট হয়েছে", "success");
          }}
        />
      )}
    </div>
  );
}

function RecipientDialog({ recipient, close, saved }: { recipient: Recipient | null; close: () => void; saved: (r: Recipient, isNew: boolean) => void }) {
  const [name, setName] = useState(recipient?.name ?? "");
  const [phone, setPhone] = useState(recipient?.phone ?? "");
  const [email, setEmail] = useState(recipient?.email ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const firstRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, close]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("নাম দিন");
    if (!phone.trim() && !email.trim()) return setError("মোবাইল বা ইমেইল — অন্তত একটি দিন");
    setBusy(true);
    setError("");
    const body = { name: name.trim(), phone: phone.trim(), email: email.trim() };
    try {
      const res = recipient
        ? await adminApi.patch(`${API}/recipients/${recipient.id}`, body)
        : await adminApi.post(`${API}/recipients`, body);
      saved(res.data.data, !recipient);
    } catch (err) {
      setError(apiMessage(err, "সেভ করা যায়নি"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm" onClick={() => !busy && close()}>
      <form role="dialog" aria-modal="true" aria-labelledby="recipient-title" onClick={(e) => e.stopPropagation()} onSubmit={submit} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h3 id="recipient-title" className="text-lg font-bold text-slate-900 dark:text-white">{recipient ? "প্রাপক এডিট" : "নতুন প্রাপক"}</h3>
          <button type="button" aria-label="বন্ধ করুন" disabled={busy} onClick={close} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={18} /></button>
        </div>
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">নাম<input ref={firstRef} className={`${input} mt-1`} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="যেমন: সেলস — রহিম" /></label>
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">মোবাইল নম্বর<input className={`${input} mt-1`} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></label>
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">ইমেইল<input className={`${input} mt-1`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></label>
        <p className="text-xs text-slate-500">যেকোনো একটি দিলেই হবে। SMS যাবে মোবাইলে, ইমেইল যাবে ইমেইলে — উপরে বেছে নেওয়া মাধ্যম অনুযায়ী।</p>
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={close} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">বাতিল</button>
          <button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "সেভ হচ্ছে…" : "সেভ করুন"}</button>
        </div>
      </form>
    </div>
  );
}
