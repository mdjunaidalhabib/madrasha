import { useRef, useState, type FormEvent } from "react";
import axios from "axios";
import { ArrowRight, Loader2, Lock } from "lucide-react";
import { useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { API_BASE_URL } from "@madrasha/shared-ui/src/services/apiConfig";
import { useDemoPlanStore } from "./demo-plan.store";
import { useToastStore, type ToastOptions, type ToastType } from "@madrasha/shared-ui/src/store/toastStore";
import { demoPlanText } from "./demo-plan.text";
import { suggestEmailFix } from "./emailTypos";
import { FieldError, FieldHint, RequiredMark, invalidFieldClass } from "./DemoFormFeedback";
import { campaignAttribution } from "./campaignAttribution";
import { EMAIL_MAX, INSTITUTION_MAX, NAME_MAX, isValidBdPhone, isValidEmail, normalizeBdPhone } from "./demoFormRules";

const inputClass =
  "mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10";

type FieldName = "name" | "phone" | "institution" | "email" | "consent";
const FIELD_ORDER: FieldName[] = ["name", "phone", "institution", "email", "consent"];

/** The short demo-request form: name, mobile/WhatsApp, institution (+ optional
 * email, consent). The page around it decides what happens after the server
 * accepts it (DemoBookingPage moves to the thank-you page, which counts the
 * Lead). Nothing here talks to the Pixel. */
export default function DemoBookingForm({ onSuccess }: { onSuccess: (withEmail: boolean) => void }) {
  const t = useText(demoPlanText);
  const bn = useLang() === "bn";
  const say = (bnText: string, enText: string) => (bn ? bnText : enText);
  const [attribution] = useState(campaignAttribution);
  const [busy, setBusy] = useState(false);
  // A ref, not state: two taps in the same frame must not both get through.
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [attempted, setAttempted] = useState(false);
  const notice = useRef<string | null>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  // Chosen on the pricing page (?plan=…&students=…): sent along, never asked.
  const intent = useDemoPlanStore((s) => s.intent);

  function showNotice(message: string, type: ToastType, options?: ToastOptions) {
    const store = useToastStore.getState();
    if (notice.current) store.remove(notice.current);
    notice.current = store.show(message, type, options);
    return notice.current;
  }
  const fieldClass = (name: FieldName) => inputClass + (errors[name] ? invalidFieldClass : "");

  function fieldError(form: HTMLFormElement, name: FieldName): string {
    const field = form.elements.namedItem(name) as HTMLInputElement | null;
    if (!field) return "";
    if (name === "consent") return field.checked ? "" : t.consentRequired;
    const value = field.value.trim();
    if (name === "email") {
      if (!value) return "";
      if (!isValidEmail(value)) return t.emailInvalid;
      const fix = suggestEmailFix(value);
      return fix ? t.emailTypo(fix) : "";
    }
    if (!value) return t.requiredField(t.fields[name]);
    if (name === "phone") return isValidBdPhone(value) ? "" : t.phoneInvalid;
    return value.length < 2 ? t.shortName : "";
  }

  function recheck(form: HTMLFormElement, target: EventTarget) {
    if (!(target instanceof HTMLInputElement)) return;
    const name = target.name as FieldName;
    if (!FIELD_ORDER.includes(name)) return;
    setError("");
    if (!attempted && !errors[name]) return;
    const message = fieldError(form, name);
    setErrors((current) => {
      const next = { ...current };
      if (message) next[name] = message;
      else delete next[name];
      return next;
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const invalid: Partial<Record<FieldName, string>> = {};
    for (const name of FIELD_ORDER) {
      const message = fieldError(form, name);
      if (message) invalid[name] = message;
    }
    setAttempted(true);
    setErrors(invalid);
    const firstInvalid = FIELD_ORDER.find((name) => invalid[name]);
    if (firstInvalid) {
      showNotice(t.checkFields, "error", { duration: 4500 });
      (form.elements.namedItem(firstInvalid) as HTMLElement | null)?.focus();
      return;
    }
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const email = (values.email || "").trim();
    const planNote = intent?.custom
      ? "Demo plan: Custom (price to be discussed)"
      : intent?.planId != null
        ? `Demo plan: #${intent.planId}`
        : "";
    submitting.current = true;
    setBusy(true);
    setError("");
    const toast = showNotice(t.sending, "info", { loading: true, duration: 0 });
    try {
      await axios.post(
        `${API_BASE_URL}/public/leads`,
        {
          name: values.name.trim(),
          phone: normalizeBdPhone(values.phone),
          institution: values.institution.trim(),
          ...(email ? { email } : {}),
          ...(intent?.studentCount ? { studentCount: String(intent.studentCount) } : {}),
          ...(planNote ? { message: planNote } : {}),
          consent: values.consent === "on",
          website: values.website ?? "",
          ...attribution,
        },
        { timeout: 20000 },
      );
      useToastStore
        .getState()
        .update(toast, { message: t.submitted, type: "success", loading: false, duration: 5000 });
      // Stays locked: the page moves on to the thank-you page.
      onSuccess(Boolean(email));
      return;
    } catch (err) {
      let message = t.requestFailed;
      if (axios.isAxiosError(err)) {
        const status = err.response?.status;
        if (err.code === "ECONNABORTED" || err.code === "ETIMEDOUT") message = t.requestTimeout;
        else if (!err.response) message = t.requestConnection;
        else if (status === 429) message = t.requestLimited;
        else if (status === 400 || status === 422) {
          message = t.requestInvalid;
          // The server re-checks every field (and whether the email's domain
          // can receive mail): show its verdict on the field itself.
          const codes = (err.response?.data as { errors?: Record<string, string[]> } | undefined)?.errors;
          const fieldMessages: Partial<Record<FieldName, string>> = {};
          const emailCode = codes?.email?.[0];
          if (emailCode)
            fieldMessages.email = emailCode.startsWith("typo:")
              ? t.emailTypo(emailCode.slice(5))
              : emailCode === "no_mail"
                ? t.emailNoMail
                : t.emailInvalid;
          if (codes?.phone) fieldMessages.phone = t.phoneInvalid;
          if (codes?.name) fieldMessages.name = t.shortName;
          if (codes?.institution) fieldMessages.institution = t.shortName;
          const first = FIELD_ORDER.find((name) => fieldMessages[name]);
          if (first) {
            message = t.checkFields;
            setErrors(fieldMessages);
            (form.elements.namedItem(first) as HTMLElement | null)?.focus();
          }
        } else if (status && status >= 500) message = t.requestUnavailable;
      }
      setError(message);
      useToastStore
        .getState()
        .update(toast, { message, type: "error", loading: false, duration: 6000 });
    }
    submitting.current = false;
    setBusy(false);
  }

  // Shown with a one-tap fix when the email's domain is a known typo.
  const emailSuggestion =
    errors.email && emailInput.current ? suggestEmailFix(emailInput.current.value.trim()) : null;

  return (
    <form
      id="demo-form"
      noValidate
      onSubmit={submit}
      onChangeCapture={(event) => recheck(event.currentTarget, event.target)}
      className="space-y-4"
    >
      <label className="block text-base font-medium text-slate-700">
        {t.fields.name}
        <RequiredMark />
        <input
          autoComplete="name"
          name="name"
          required
          minLength={2}
          maxLength={NAME_MAX}
          enterKeyHint="next"
          placeholder={say("সম্পূর্ণ নাম", "Full name")}
          className={fieldClass("name")}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? "demo-name-error" : undefined}
        />
        <FieldError name="name" message={errors.name} />
      </label>
      <label className="block text-base font-medium text-slate-700">
        {t.fields.phone}
        <RequiredMark />
        <input
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          name="phone"
          required
          maxLength={40}
          enterKeyHint="next"
          dir="ltr"
          placeholder="01XXXXXXXXX"
          onBlur={(event) => {
            // Show the number the way it will be saved.
            const input = event.currentTarget;
            if (isValidBdPhone(input.value)) input.value = normalizeBdPhone(input.value);
          }}
          className={fieldClass("phone") + " text-start"}
          aria-invalid={!!errors.phone}
          aria-describedby={errors.phone ? "demo-phone-error" : undefined}
        />
        <FieldError name="phone" message={errors.phone} />
      </label>
      <label className="block text-base font-medium text-slate-700">
        {t.fields.institution}
        <RequiredMark />
        <input
          autoComplete="organization"
          name="institution"
          required
          minLength={2}
          maxLength={INSTITUTION_MAX}
          enterKeyHint="next"
          placeholder={say("আপনার প্রতিষ্ঠানের নাম লিখুন", "Enter your institution name")}
          className={fieldClass("institution")}
          aria-invalid={!!errors.institution}
          aria-describedby={errors.institution ? "demo-institution-error" : undefined}
        />
        <FieldError name="institution" message={errors.institution} />
      </label>
      <label className="block text-base font-medium text-slate-700">
        {t.fields.email}
        <input
          type="email"
          autoComplete="email"
          inputMode="email"
          ref={emailInput}
          name="email"
          onBlur={(event) => {
            // Point out a misspelt domain as soon as the visitor leaves the field.
            const fix = suggestEmailFix(event.currentTarget.value.trim());
            if (fix) setErrors((current) => ({ ...current, email: t.emailTypo(fix) }));
          }}
          maxLength={EMAIL_MAX}
          enterKeyHint="done"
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
      {/* Spam trap: people never see or fill it; the server rejects any value. */}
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
          className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-600"
        />
        <span>
          {t.consentLabel}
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
        type="submit"
        disabled={busy}
        aria-busy={busy}
        className="flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-emerald-600 px-5 py-4 font-bold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700 disabled:opacity-60"
      >
        {busy ? (
          <>
            <Loader2 className="animate-spin" size={20} aria-hidden="true" />
            <span className="sr-only">{t.sending}</span>
          </>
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
