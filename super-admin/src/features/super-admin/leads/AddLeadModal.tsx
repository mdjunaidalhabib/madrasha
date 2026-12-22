import { useState, type FormEvent } from "react";
import axios from "axios";
import { UserPlus, AlertTriangle, ArrowUpRight } from "lucide-react";
import adminApi from "../../../services/adminApi";
import LeadModal, { field, ghostBtn, labelCls, primaryBtn } from "./LeadModal";
import {
  type InstitutionType, type Lead, type LeadSource, type PersonRef, districtOptions, errorMessage, followUpPresets, fromDhakaInput, institutionTypeLabels,
  institutionTypes, isValidBdPhone, manualLeadSources, normalizeBdPhone, pick, sourceLabels, toDhakaInput,
} from "./lead.types";

type Form = {
  name: string; phone: string; email: string; institution: string; institutionType: InstitutionType; studentCount: string; district: string;
  source: LeadSource; assignedToId: string; followUp: string; message: string;
};

/** Manually add a lead that came by phone, referral, event etc. */
export default function AddLeadModal({ bn, assignees, myId, onClose, onCreated, onOpenExisting }: {
  bn: boolean; assignees: PersonRef[]; myId: number | null; onClose: () => void; onCreated: (lead: Lead) => void; onOpenExisting: (id: number) => void;
}) {
  const say = (b: string, e: string) => bn ? b : e;
  const [form, setForm] = useState<Form>({
    name: "", phone: "", email: "", institution: "", institutionType: "madrasa", studentCount: "", district: "", source: "PHONE",
    assignedToId: myId ? String(myId) : "", followUp: "", message: "",
  });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [existingId, setExistingId] = useState<number | null>(null);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  const errors = {
    name: form.name.trim().length < 2 ? say("কমপক্ষে ২ অক্ষরের নাম লিখুন", "Enter at least 2 characters") : "",
    phone: !isValidBdPhone(form.phone) ? say("সঠিক বাংলাদেশি মোবাইল নম্বর দিন (০১XXXXXXXXX)", "Enter a valid Bangladesh mobile (01XXXXXXXXX)") : "",
    email: form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim()) ? say("সঠিক ইমেইল লিখুন", "Enter a valid email") : "",
    institution: form.institution.trim().length < 2 ? say("প্রতিষ্ঠানের নাম লিখুন", "Enter the institution name") : "",
    studentCount: form.studentCount && !/^[1-9]\d{0,6}$/.test(normalizeBdPhone(form.studentCount)) ? say("শুধু সংখ্যা লিখুন", "Numbers only") : "",
  };
  const invalid = Object.values(errors).some(Boolean);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (invalid) return;
    setBusy(true); setError(""); setExistingId(null);
    try {
      const res = await adminApi.post("/super/leads", {
        name: form.name.trim(), phone: normalizeBdPhone(form.phone), institution: form.institution.trim(),
        institutionType: form.institutionType, source: form.source,
        ...(form.studentCount ? { studentCount: normalizeBdPhone(form.studentCount) } : {}),
        ...(form.district ? { district: form.district } : {}),
        ...(form.email.trim() ? { email: form.email.trim() } : {}),
        ...(form.message.trim() ? { message: form.message.trim() } : {}),
        ...(form.assignedToId ? { assignedToId: Number(form.assignedToId) } : {}),
        ...(form.followUp ? { followUpAt: fromDhakaInput(form.followUp) } : {}),
      });
      onCreated(res.data.data as Lead);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        setExistingId(Number(err.response.data?.existingId) || null);
        setError(say("এই নম্বরে চলমান লিড আছে", "An open lead already exists for this number"));
      } else setError(errorMessage(err, say("লিড যোগ করা যায়নি। আবার চেষ্টা করুন।", "Could not add the lead. Please try again.")));
    } finally { setBusy(false); }
  }

  const err = (key: keyof typeof errors) => touched && errors[key] ? <span className="mt-1 block text-xs text-rose-600">{errors[key]}</span> : null;
  const req = <span className="text-rose-500"> *</span>;

  return <LeadModal size="lg" title={say("নতুন লিড যোগ করুন", "Add a lead")} subtitle={say("ফোন, রেফারেল বা ইভেন্টে পাওয়া আগ্রহী প্রতিষ্ঠান", "An enquiry you received by phone, referral or at an event")} onClose={onClose} busy={busy} closeLabel={say("বন্ধ করুন", "Close")}>
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelCls}>{say("যোগাযোগকারীর নাম", "Contact name")}{req}<input data-autofocus value={form.name} maxLength={100} onChange={(e) => set("name", e.target.value)} aria-invalid={touched && !!errors.name} className={`${field} mt-1.5`} />{err("name")}</label>
        <label className={labelCls}>{say("মোবাইল / WhatsApp নম্বর", "Mobile / WhatsApp number")}{req}<input type="tel" inputMode="tel" value={form.phone} maxLength={20} placeholder="01XXXXXXXXX" onChange={(e) => { set("phone", e.target.value); setExistingId(null); }} aria-invalid={touched && !!errors.phone} className={`${field} mt-1.5`} />{err("phone")}</label>
        <label className={`${labelCls} sm:col-span-2`}>{say("ইমেইল (ঐচ্ছিক)", "Email (optional)")}<input type="email" inputMode="email" autoComplete="off" dir="ltr" value={form.email} maxLength={200} placeholder="name@gmail.com" onChange={(e) => set("email", e.target.value)} aria-invalid={touched && !!errors.email} className={`${field} mt-1.5`} />{err("email")}</label>
        <label className={`${labelCls} sm:col-span-2`}>{say("প্রতিষ্ঠানের নাম", "Institution")}{req}<input value={form.institution} maxLength={180} onChange={(e) => set("institution", e.target.value)} aria-invalid={touched && !!errors.institution} className={`${field} mt-1.5`} />{err("institution")}</label>
        <label className={labelCls}>{say("প্রতিষ্ঠানের ধরন", "Institution type")}<select value={form.institutionType} onChange={(e) => set("institutionType", e.target.value as InstitutionType)} className={`${field} mt-1.5`}>{institutionTypes.map((t) => <option key={t} value={t}>{pick(institutionTypeLabels[t], bn)}</option>)}</select></label>
        <label className={labelCls}>{say("শিক্ষার্থী সংখ্যা", "Student count")}<input inputMode="numeric" value={form.studentCount} maxLength={7} onChange={(e) => set("studentCount", e.target.value)} className={`${field} mt-1.5`} />{err("studentCount")}</label>
        <label className={`${labelCls} sm:col-span-2`}>{say("জেলা (ঐচ্ছিক)", "District (optional)")}<select value={form.district} onChange={(e) => set("district", e.target.value)} className={`${field} mt-1.5`}><option value="">{say("জেলা বেছে নিন", "Select district")}</option>{districtOptions.map((d) => <option key={d.id} value={d.bn_name}>{bn ? d.bn_name : d.name}</option>)}</select></label>
        <label className={labelCls}>{say("উৎস", "Source")}<select value={form.source} onChange={(e) => set("source", e.target.value as LeadSource)} className={`${field} mt-1.5`}>{manualLeadSources.map((s) => <option key={s} value={s}>{pick(sourceLabels[s], bn)}</option>)}</select></label>
        <label className={labelCls}>{say("দায়িত্বে", "Owner")}<select value={form.assignedToId} onChange={(e) => set("assignedToId", e.target.value)} className={`${field} mt-1.5`}><option value="">{say("দায়িত্বহীন", "Unassigned")}</option>{assignees.map((a) => <option key={a.id} value={a.id}>{a.name}{a.id === myId ? say(" (আমি)", " (me)") : ""}</option>)}</select></label>
        <div className="sm:col-span-2">
          <label className={labelCls}>{say("পরবর্তী ফলোআপ (বাংলাদেশ সময়)", "Next follow-up (Bangladesh time)")}<input type="datetime-local" value={form.followUp} onChange={(e) => set("followUp", e.target.value)} className={`${field} mt-1.5`} /></label>
          <div className="mt-2 flex flex-wrap gap-1.5">{followUpPresets.map((p) => <button key={p.key} type="button" onClick={() => set("followUp", toDhakaInput(p.at()))} className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:text-slate-300">{pick(p.label, bn)}</button>)}</div>
        </div>
        <label className={`${labelCls} sm:col-span-2`}>{say("নোট / প্রয়োজন", "Note / requirement")}<textarea rows={3} maxLength={2000} value={form.message} onChange={(e) => set("message", e.target.value)} placeholder={say("কী জানতে চেয়েছেন, কবে যোগাযোগ করতে বলেছেন…", "What they asked about, when to call back…")} className={`${field} mt-1.5`} /></label>
      </div>
      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950 dark:text-rose-300">
        <span className="flex items-center gap-2"><AlertTriangle size={16} />{error}</span>
        {existingId && <button type="button" onClick={() => onOpenExisting(existingId)} className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-rose-700 shadow-sm dark:bg-rose-900 dark:text-rose-100">{say("লিডটি খুলুন", "Open lead")}<ArrowUpRight size={14} /></button>}
      </div>}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onClose} disabled={busy} className={ghostBtn}>{say("বাতিল", "Cancel")}</button>
        <button disabled={busy || (touched && invalid)} className={primaryBtn}><UserPlus size={16} />{busy ? say("যোগ হচ্ছে…", "Adding…") : say("লিড যোগ করুন", "Add lead")}</button>
      </div>
    </form>
  </LeadModal>;
}
