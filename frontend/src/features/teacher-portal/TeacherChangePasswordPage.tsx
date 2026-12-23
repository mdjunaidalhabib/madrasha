import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import teacherPortalApi, { unwrap } from "../../services/teacherPortalApi";
import { useTeacherAuthStore } from "../../store/teacherAuthStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import { getTenantTeacherBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { useGuardianLightTheme } from "../guardian/useGuardianLightTheme";
import { teacherPortalText } from "./teacherPortal.text";
import "../guardian/guardian.css";

const MIN_LENGTH = 6;

function PasswordField({
  id,
  label,
  value,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  error: string | null;
  onChange: (value: string) => void;
}) {
  const t = useText(teacherPortalText);
  const [show, setShow] = useState(false);
  return (
    <>
      <label className="guardian-login-label" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          required
          minLength={MIN_LENGTH}
          type={show ? "text" : "password"}
          autoComplete="new-password"
          placeholder={label}
          value={value}
          invalid={!!error}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => onChange(e.target.value)}
          className="pe-11 dark:border-slate-200 dark:bg-white dark:text-slate-900 dark:placeholder:text-slate-400 dark:hover:border-slate-300"
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? t.hidePassword : t.showPassword}
          aria-pressed={show}
          aria-controls={id}
          className="absolute inset-y-0 end-0 flex items-center rounded-lg px-3 text-slate-500 hover:text-emerald-700"
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} className="guardian-login-field-error">
          {error}
        </p>
      )}
    </>
  );
}

export default function TeacherChangePasswordPage() {
  useGuardianLightTheme();
  const t = useText(teacherPortalText);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ password: string | null; confirm: string | null }>({ password: null, confirm: null });
  const token = useTeacherAuthStore((s) => s.token);
  const markPasswordChanged = useTeacherAuthStore((s) => s.markPasswordChanged);
  const toast = useToastStore();
  const nav = useNavigate();
  const base = getTenantTeacherBase(useTenantSlug());

  if (!token) return <Navigate to={`${base}/login`} replace />;

  const handleSubmit = async () => {
    if (loading) return;
    const nextErrors = {
      password: !newPassword.trim() ? t.newPasswordRequired : newPassword.length < MIN_LENGTH ? t.passwordTooShort : null,
      confirm: !confirmPassword.trim() ? t.confirmPasswordRequired : newPassword !== confirmPassword ? t.passwordMismatch : null,
    };
    setErrors(nextErrors);
    if (nextErrors.password || nextErrors.confirm) {
      toast.push("error", (nextErrors.password || nextErrors.confirm)!);
      document.getElementById(nextErrors.password ? "teacher-new-password" : "teacher-confirm-password")?.focus();
      return;
    }
    setLoading(true);
    try {
      const res = await teacherPortalApi.post("/teacher-portal/change-password", { new_password: newPassword });
      const nextToken = unwrap<{ token?: string }>(res)?.token ?? res.data?.token;
      if (nextToken) useTeacherAuthStore.setState({ token: nextToken });
      markPasswordChanged();
      toast.push("success", t.passwordChanged);
      nav(`${base}/dashboard`);
    } catch {
      // handled by the teacherPortalApi interceptor
    } finally {
      setLoading(false);
    }
  };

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
        <span className="guardian-password-icon">
          <ShieldCheck size={30} strokeWidth={1.5} />
        </span>
        <div className="guardian-login-heading">
          <h2>{t.setNewPassword}</h2>
        </div>
        <p className="guardian-login-help">{t.mustChangeHint}</p>
        <PasswordField
          id="teacher-new-password"
          label={t.newPassword}
          value={newPassword}
          error={errors.password}
          onChange={(v) => {
            setNewPassword(v);
            setErrors((p) => ({ ...p, password: null }));
          }}
        />
        <PasswordField
          id="teacher-confirm-password"
          label={t.retypePassword}
          value={confirmPassword}
          error={errors.confirm}
          onChange={(v) => {
            setConfirmPassword(v);
            setErrors((p) => ({ ...p, confirm: null }));
          }}
        />
        <Button type="submit" disabled={loading} className="guardian-login-submit mt-6 w-full">
          {loading ? t.saving : t.savePassword}
        </Button>
      </form>
    </div>
  );
}
