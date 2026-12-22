import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import axios from "axios";
import { ArrowRight, Loader2, Lock } from "lucide-react";
import { useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { API_BASE_URL } from "@madrasha/shared-ui/src/services/apiConfig";
import DemoPlanFields from "./DemoPlanFields";
import { useDemoPlanStore } from "./demo-plan.store";
import { useToastStore, type ToastOptions, type ToastType } from "@madrasha/shared-ui/src/store/toastStore";
import { demoPlanText } from "./demo-plan.text";
import { suggestEmailFix } from "./emailTypos";
import { FieldError, FieldHint, RequiredMark, invalidFieldClass } from "./DemoFormFeedback";
import { campaignAttribution } from "./campaignAttribution";
import { districts } from "@madrasha/shared-ui/src/data/bdGeo";

/** 64 districts, Bangla A→Z; the Bangla name is what the lead stores. */
const DISTRICTS = [...districts].sort((a, b) => a.bn_name.localeCompare(b.bn_name, "bn"));

const inputClass =
  "mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10";

/** The demo-request form. The page around it decides what happens after a
 * successful submit (DemoBookingPage moves to the thank-you page). */
export default function DemoBookingForm({ onSuccess }: { onSuccess: () => void }) {
  const t = useText(demoPlanText);
  const bn = useLang() === "bn";
  const say = (bnText: string, enText: string) => (bn ? bnText : enText);
  const [attribution] = useState(campaignAttribution);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attempted, setAttempted] = useState(false);
  const notice = useRef<string | null>(null);
  function showNotice(message: string, type: ToastType, options?: ToastOptions) {
    const store = useToastStore.getState();
    if (notice.current) store.remove(notice.current);
    notice.current = store.show(message, type, options);
    return notice.current;
  }
  const emailInput = useRef<HTMLInputElement>(null);
  const fieldClass = (name: string) => inputClass + (errors[name] ? invalidFieldClass : "");
  const requiredPlanMessage = t.requiredField(t.fields.interestedPlan);
  const planValidityChanged = useCallback(
    (valid: boolean) => {
      setErrors((current) => {
        if (valid && current.interestedPlan) {
          const next = { ...current };
          delete next.interestedPlan;
          return next;
        }
        if (!valid && attempted && current.interestedPlan !== requiredPlanMessage)
          return { ...current, interestedPlan: requiredPlanMessage };
        return current;
      });
    },
    [attempted, requiredPlanMessage],
  );
  function fieldError(field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
    const name = field.name as keyof typeof t.fields;
    if (!(name in t.fields)) return "";
    if (name === "consent") return (field as HTMLInputElement).checked ? "" : t.consentRequired;
    const value = field.value.trim();
    if (field.required && !value) return t.requiredField(t.fields[name]);
    if ((name === "name" || name === "institution") && value.length < 2) return t.shortName;
    if (name === "phone") {
      const digits = value
        .replace(/[০-৯]/g, (digit) => String("০১২৩৪৫৬৭৮৯".indexOf(digit)))
        .replace(/[\s()+-]/g, "")
        .replace(/^(?:0088|88)(01)/, "$1");
      if (!/^01[3-9]\d{8}$/.test(digits)) return t.phoneInvalid;
    }
    if (name === "email") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return t.emailInvalid;
      const fix = suggestEmailFix(value);
      if (fix) return t.emailTypo(fix);
    }
    return field.validity.valid ? "" : t.invalidField(t.fields[name]);
  }
  function updateField(field: EventTarget) {
    if (!(
      field instanceof HTMLInputElement ||
      field instanceof HTMLSelectElement ||
      field instanceof HTMLTextAreaElement
    ))
      return;
    setError("");
    if (!attempted && !errors[field.name]) return;
    const message = fieldError(field);
    setErrors((current) => {
      const next = { ...current };
      if (message) next[field.name] = message;
      else delete next[field.name];
      return next;
    });
  }
  const intent = useDemoPlanStore((s) => s.intent);
  useEffect(() => {
    if (intent) {
      setError("");
      setErrors({});
      setAttempted(false);
    }
  }, [intent]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const invalid: Record<string, string> = {};
    for (const field of Array.from(form.elements)) {
      if (
        field instanceof HTMLInputElement ||
        field instanceof HTMLSelectElement ||
        field instanceof HTMLTextAreaElement
      ) {
        const message = fieldError(field);
        if (message) invalid[field.name] = message;
      }
    }
    setAttempted(true);
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      showNotice(t.checkFields, "error", { duration: 4500 });
      (form.elements.namedItem(Object.keys(invalid)[0]) as HTMLElement | null)?.focus();
      return;
    }
    const {
      planDetails,
      interestedPlan: _interestedPlan,
      ...values
    } = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError("");
    const toast = showNotice(t.sending, "info", { loading: true, duration: 0 });
    try {
      await axios.post(
        `${API_BASE_URL}/public/leads`,
        {
          ...values,
          message: [planDetails, values.message].filter(Boolean).join("\n\n"),
          studentCount: values.studentCount ? String(Number(values.studentCount)) : undefined,
          district: values.district || undefined,
          consent: values.consent === "on",
          ...attribution,
        },
        { timeout: 20000 },
      );
      useToastStore
        .getState()
        .update(toast, { message: t.submitted, type: "success", loading: false, duration: 5000 });
      onSuccess();
    } catch (err) {
      let message = t.requestFailed;
      if (axios.isAxiosError(err)) {
        const status = err.response?.status;
        if (err.code === "ECONNABORTED" || err.code === "ETIMEDOUT") message = t.requestTimeout;
        else if (!err.response) message = t.requestConnection;
        else if (status === 429) message = t.requestLimited;
        else if (status === 400 || status === 422) {
          message = t.requestInvalid;
          // The server re-checks phone and email (incl. whether the email's
          // domain can receive mail): show its verdict on the field itself.
          const codes = (err.response?.data as { errors?: Record<string, string[]> } | undefined)?.errors;
          const fieldMessages: Record<string, string> = {};
          const emailCode = codes?.email?.[0];
          if (emailCode)
            fieldMessages.email = emailCode.startsWith("typo:")
              ? t.emailTypo(emailCode.slice(5))
              : emailCode === "no_mail"
                ? t.emailNoMail
                : t.emailInvalid;
          if (codes?.phone) fieldMessages.phone = t.phoneInvalid;
          if (Object.keys(fieldMessages).length) {
            message = t.checkFields;
            setErrors(fieldMessages);
            (form.elements.namedItem(Object.keys(fieldMessages)[0]) as HTMLElement | null)?.focus();
          }
        }
        else if (status && status >= 500) message = t.requestUnavailable;
      }
      setError(message);
      useToastStore
        .getState()
        .update(toast, { message, type: "error", loading: false, duration: 6000 });
    } finally {
      setBusy(false);
    }
  }
  // Shown with a one-tap fix when the email's domain is a known typo.
  const emailSuggestion =
    errors.email && emailInput.current ? suggestEmailFix(emailInput.current.value.trim()) : null;
  return (
    <form
      id="demo-form"
      noValidate
      onSubmit={submit}
      onChangeCapture={(event) => updateField(event.target)}
      className="space-y-4"
    >
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <label className="text-base font-medium text-slate-700">
          {say("আপনার নাম", "Your name")}
          <RequiredMark />
          <input
            autoComplete="name"
            name="name"
            required
            minLength={2}
            maxLength={100}
            placeholder={say("সম্পূর্ণ নাম", "Full name")}
            className={fieldClass("name")}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "demo-name-error" : undefined}
          />
          <FieldError name="name" message={errors.name} />
        </label>
        <label className="text-base font-medium text-slate-700">
          {t.fields.phone}
          <RequiredMark />
          <input
            autoComplete="tel"
            inputMode="tel"
            name="phone"
            required
            maxLength={40}
            placeholder="01XXXXXXXXX"
            className={fieldClass("phone")}
            aria-invalid={!!errors.phone}
            aria-describedby={errors.phone ? "demo-phone-error" : undefined}
          />
          <FieldError name="phone" message={errors.phone} />
        </label>
      </div>
      <label className="block text-base font-medium text-slate-700">
        {t.fields.email}
        <RequiredMark />
        <input
          type="email"
          autoComplete="email"
          inputMode="email"
          ref={emailInput}
          name="email"
          required
          onBlur={(event) => {
            // Point out a misspelt domain as soon as the visitor leaves the field.
            const fix = suggestEmailFix(event.currentTarget.value.trim());
            if (fix) setErrors((current) => ({ ...current, email: t.emailTypo(fix) }));
          }}
          maxLength={200}
          dir="ltr"
          placeholder={t.emailPlaceholder}
          className={fieldClass("email") + " text-start"}
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? "demo-email-error" : "demo-email-hint"}
        />
        {errors.email ? (
          <>
            <FieldError name="email" message={errors.email} />
            {emailSuggestion && (
              <button
                type="button"
                onClick={() => {
                  if (emailInput.current) emailInput.current.value = emailSuggestion;
                  setErrors(({ email: _fixed, ...rest }) => rest);
                  setError("");
                  emailInput.current?.focus();
                }}
                className="mt-1.5 inline-flex items-center rounded-lg bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-100"
              >
                {t.emailFix}
              </button>
            )}
          </>
        ) : (
          <FieldHint id="demo-email-hint" icon="mail" text={t.emailHint} />
        )}
      </label>
      <label className="block text-base font-medium text-slate-700">
        {say("প্রতিষ্ঠানের নাম", "Institution name")}
        <RequiredMark />
        <input
          autoComplete="organization"
          name="institution"
          required
          minLength={2}
          maxLength={180}
          placeholder={say("আপনার প্রতিষ্ঠানের নাম লিখুন", "Enter your institution name")}
          className={fieldClass("institution")}
          aria-invalid={!!errors.institution}
          aria-describedby={errors.institution ? "demo-institution-error" : undefined}
        />
        <FieldError name="institution" message={errors.institution} />
      </label>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <label className="block text-base font-medium text-slate-700">
          {say("প্রতিষ্ঠানের ধরন", "Institution type")}
          <RequiredMark />
          <select
            name="institutionType"
            required
            defaultValue=""
            className={fieldClass("institutionType")}
            aria-invalid={!!errors.institutionType}
            aria-describedby={
              errors.institutionType ? "demo-institutionType-error" : undefined
            }
          >
            <option value="" disabled>
              {say("বেছে নিন", "Select type")}
            </option>
            {[
              ["madrasa", "মাদরাসা", "Madrasa"],
              ["school", "স্কুল", "School"],
              ["college", "কলেজ", "College"],
              ["kindergarten", "কিন্ডারগার্টেন", "Kindergarten"],
              ["other", "অন্যান্য", "Other"],
            ].map(([v, b, e]) => (
              <option key={v} value={v}>
                {say(b, e)}
              </option>
            ))}
          </select>
          <FieldError name="institutionType" message={errors.institutionType} />
        </label>
        <label className="block text-base font-medium text-slate-700">
          {say("জেলা", "District")}{" "}
          <span className="text-sm font-normal text-slate-400">{say("(ঐচ্ছিক)", "(optional)")}</span>
          <select name="district" defaultValue="" autoComplete="address-level2" className={fieldClass("district")}>
            <option value="">{say("জেলা বেছে নিন", "Select district")}</option>
            {DISTRICTS.map((d) => (
              <option key={d.id} value={d.bn_name}>
                {say(d.bn_name, d.name)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <DemoPlanFields
        inputClass={inputClass}
        errors={errors}
        onPlanValidityChange={planValidityChanged}
      />
      <label className="block text-base font-medium text-slate-700">
        {say("কী জানতে চান? (ঐচ্ছিক)", "Anything you'd like us to know? (optional)")}
        <textarea
          name="message"
          maxLength={1500}
          rows={2}
          className={fieldClass("message")}
          aria-invalid={!!errors.message}
          aria-describedby={errors.message ? "demo-message-error" : undefined}
          placeholder={say(
            "আপনার প্রয়োজন সংক্ষেপে লিখুন",
            "Tell us what your team needs",
          )}
        />
        <FieldError name="message" message={errors.message} />
      </label>
      <div className="hidden" aria-hidden="true">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <label
        className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm leading-5 ${errors.consent ? "border-rose-500 bg-rose-50 text-rose-700" : "border-transparent text-slate-500"}`}
      >
        <input
          name="consent"
          type="checkbox"
          required
          aria-invalid={!!errors.consent}
          aria-describedby={errors.consent ? "demo-consent-error" : undefined}
          className="mt-1 accent-emerald-600"
        />
        <span>
          {say(
            "ডেমো ও EMS সেবা সম্পর্কে আমার দেওয়া নম্বর ও ইমেইলে যোগাযোগ করতে সম্মতি দিচ্ছি।",
            "I agree to be contacted at my number and email about this demo and EMS services.",
          )}
          <RequiredMark />
          <FieldError name="consent" message={errors.consent} />
        </span>
      </label>
      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 p-3 text-base text-rose-700">
          {error}
        </p>
      )}
      <button
        disabled={busy}
        className="flex w-full items-center justify-center gap-3 rounded-xl bg-emerald-600 px-5 py-4 font-bold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700 disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="animate-spin" size={20} />
        ) : (
          <>
            {say("আমার ফ্রি ডেমো বুক করুন", "Book my free demo")}
            <ArrowRight size={19} className="rtl:rotate-180" />
          </>
        )}
      </button>
      <p className="flex items-center justify-center gap-1.5 text-center text-sm text-slate-500">
        <Lock size={13} aria-hidden="true" />
        {say(
          "আপনার তথ্য শুধু ডেমোর জন্য যোগাযোগে ব্যবহার হবে।",
          "Your details are only used to contact you about the demo.",
        )}
      </p>
    </form>
  );
}
