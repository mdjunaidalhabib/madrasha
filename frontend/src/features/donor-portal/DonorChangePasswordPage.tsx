import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff, ShieldCheck } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { useGuardianLightTheme } from "../guardian/useGuardianLightTheme";
import { donorPortalApi } from "./donorPortalApi";
import { loginPasswordMemory, useDonorSession, useDonorSessionStore } from "./donorPortalSession";
import { donorPortalText } from "./donorPortal.text";
import { donorBase, lastFour } from "./donorPortalUtils";
import "../guardian/guardian.css";

type Field = "current" | "password" | "confirm";

export default function DonorChangePasswordPage() {
  useGuardianLightTheme();
  const t = useText(donorPortalText);
  const toast = useToastStore((s) => s.push);
  const nav = useNavigate();
  const slug = useTenantSlug();
  const base = donorBase(slug);
  const session = useDonorSession(slug);
  const setSession = useDonorSessionStore((s) => s.setSession);
  // Right after a forced first login we still know the default password.
  const remembered = session.mustChangePassword ? loginPasswordMemory.get(slug) : undefined;

  const [current, setCurrent] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState<Record<Field, boolean>>({ current: false, password: false, confirm: false });
  const [errors, setErrors] = useState<Record<Field, string | null>>({ current: null, password: null, confirm: null });
  const [loading, setLoading] = useState(false);

  if (!session.token) return <Navigate to={`${base}/login`} replace />;

  const handleSubmit = async () => {
    if (loading) return;
    const currentPassword = remembered ?? current;
    const defaultPassword = lastFour(session.phone);
    const next: Record<Field, string | null> = {
      current: !currentPassword.trim() ? t.currentPasswordRequired : null,
      password: !newPassword.trim()
        ? t.newPasswordRequired
        : newPassword.length < 6
          ? t.passwordTooShort
          : defaultPassword && newPassword === defaultPassword
            ? t.passwordIsDefault
            : newPassword === currentPassword
              ? t.passwordSameAsCurrent
              : null,
      confirm: !confirm.trim() ? t.confirmPasswordRequired : confirm !== newPassword ? t.passwordMismatch : null,
    };
    setErrors(next);
    const first = (["current", "password", "confirm"] as Field[]).find((key) => next[key]);
    if (first) {
      toast("error", next[first]!);
      document.getElementById(`donor-${first}-password`)?.focus();
      return;
    }
    setLoading(true);
    try {
      const result = await donorPortalApi.changePassword(currentPassword, newPassword);
      loginPasswordMemory.delete(slug);
      setSession(slug, { ...session, token: result?.token || session.token, mustChangePassword: false });
      toast("success", t.passwordChanged);
      nav(base, { replace: true });
    } catch {
      // The interceptor already showed the server message.
    } finally {
      setLoading(false);
    }
  };

  const field = (key: Field, label: string, value: string, onChange: (v: string) => void, autoComplete: string) => (
    <>
      <label className="guardian-login-label" htmlFor={`donor-${key}-password`}>{label}</label>
      <div className="relative">
        <Input
          id={`donor-${key}-password`}
          required
          type={show[key] ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={label}
          value={value}
          invalid={!!errors[key]}
          aria-invalid={!!errors[key]}
          aria-describedby={errors[key] ? `donor-${key}-error` : undefined}
          onChange={(e) => {
            onChange(e.target.value);
            setErrors((p) => ({ ...p, [key]: null }));
          }}
          className="pe-11 dark:border-slate-200 dark:bg-white dark:text-slate-900 dark:placeholder:text-slate-400"
        />
        <button
          type="button"
          onClick={() => setShow((p) => ({ ...p, [key]: !p[key] }))}
          aria-label={show[key] ? t.hidePassword : t.showPassword}
          aria-pressed={show[key]}
          className="absolute inset-y-0 end-0 flex items-center rounded-lg px-3 text-slate-500 hover:text-emerald-700"
        >
          {show[key] ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {errors[key] && <p id={`donor-${key}-error`} className="guardian-login-field-error">{errors[key]}</p>}
    </>
  );

  return (
    <div className="guardian-password-screen">
      <form
        noValidate
        className="guardian-login-card guardian-login-form"
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
      >
        {!session.mustChangePassword && (
          <Link to={base} className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-emerald-700">
            <ArrowLeft size={16} />{t.back}
          </Link>
        )}
        <span className="guardian-password-icon">
          <ShieldCheck size={30} strokeWidth={1.5} />
        </span>
        <div className="guardian-login-heading">
          <h2>{session.mustChangePassword ? t.setNewPassword : t.changePassword}</h2>
        </div>
        <p className="guardian-login-help">{session.mustChangePassword ? t.mustChangeHint : t.changeHint}</p>

        {remembered === undefined && field("current", t.currentPassword, current, setCurrent, "current-password")}
        {field("password", t.newPassword, newPassword, setNewPassword, "new-password")}
        {field("confirm", t.retypePassword, confirm, setConfirm, "new-password")}

        <Button type="submit" disabled={loading} className="guardian-login-submit mt-6 w-full">
          {loading ? t.saving : t.savePassword}
        </Button>
      </form>
    </div>
  );
}
