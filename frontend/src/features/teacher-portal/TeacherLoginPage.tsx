import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CircleHelp,
  ClipboardPen,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  LockKeyhole,
  MapPin,
  Phone,
  Timer,
  Wallet,
} from "lucide-react";
import teacherPortalApi, { TEACHER_TENANT_BLOCK_STORAGE_KEY, unwrap } from "../../services/teacherPortalApi";
import { useTeacherAuthStore, type TeacherAuthPayload } from "../../store/teacherAuthStore";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import TenantBlockedScreen, {
  type TenantBlockInfo,
  tenantBlockFromError,
} from "@madrasha/shared-ui/src/components/ui/TenantBlockedScreen";
import { getTenantTeacherBase } from "../../utils/tenantSlug";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { LanguageSwitcher, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useGuardianBrand } from "../guardian/useGuardianBrand";
import { useGuardianLightTheme } from "../guardian/useGuardianLightTheme";
import { normalizeGuardianPhone, validateGuardianLogin } from "../guardian/guardianLoginValidation";
import { useLoginCooldown } from "../guardian/useLoginCooldown";
import { formatLoginCountdown, getLoginRetrySeconds } from "../guardian/loginCooldown";
import { teacherPortalText } from "./teacherPortal.text";
import GuardianAppInstall from "../guardian/GuardianAppInstall";
import "../guardian/guardian.css";

export default function TeacherLoginPage() {
  useGuardianLightTheme();
  const t = useText(teacherPortalText);
  const lang = useLang();
  const toast = useToastStore((state) => state.push);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [attempts, setAttempts] = useState<{ slug: string; phone: string; remaining: number } | null>(null);
  const [errors, setErrors] = useState<{ phone: string | null; password: string | null }>({ phone: null, password: null });
  const [tenantBlock, setTenantBlock] = useState<TenantBlockInfo | null>(null);

  const setAuth = useTeacherAuthStore((s) => s.setAuth);
  const nav = useNavigate();
  const madrasaSlug = useTenantSlug();
  const cooldown = useLoginCooldown(madrasaSlug, "teacher");
  const countdown = localizeDigits(formatLoginCountdown(cooldown.remaining), lang);
  const brand = useGuardianBrand(madrasaSlug);
  const base = getTenantTeacherBase(madrasaSlug);
  const remainingAttempts =
    attempts?.slug === madrasaSlug && attempts.phone === normalizeGuardianPhone(phone) ? attempts.remaining : null;

  useEffect(() => {
    try {
      const stashed = window.sessionStorage.getItem(TEACHER_TENANT_BLOCK_STORAGE_KEY);
      if (stashed) {
        window.sessionStorage.removeItem(TEACHER_TENANT_BLOCK_STORAGE_KEY);
        setTenantBlock(JSON.parse(stashed));
      }
    } catch {
      // storage is optional
    }
  }, []);

  const handleLogin = async () => {
    if (loading || cooldown.isBlocked()) return;
    const validation = validateGuardianLogin(phone, password);
    const nextErrors = {
      phone: validation.phone ? t[validation.phone] : null,
      password: validation.password ? t[validation.password] : null,
    };
    setErrors(nextErrors);
    if (nextErrors.phone || nextErrors.password) {
      toast("error", (nextErrors.phone || nextErrors.password)!);
      document.getElementById(nextErrors.phone ? "teacher-phone" : "teacher-password")?.focus();
      return;
    }
    setLoading(true);
    try {
      const res = await teacherPortalApi.post("/teacher-portal/login", {
        phone: normalizeGuardianPhone(phone),
        password,
      });
      const payload = unwrap<TeacherAuthPayload>(res);
      setAuth({ token: payload.token, teacher: payload.teacher });
      toast("success", t.loginSuccess);
      nav(payload.teacher?.mustChangePassword ? `${base}/change-password` : `${base}/dashboard`);
    } catch (err: any) {
      cooldown.start(getLoginRetrySeconds(err?.response, "TEACHER_LOGIN_LOCKED"));
      const failure = err?.response?.data;
      setAttempts(
        failure?.code === "TEACHER_LOGIN_INVALID" && Number.isInteger(failure.remainingAttempts) && failure.remainingAttempts > 0
          ? { slug: madrasaSlug, phone: normalizeGuardianPhone(phone), remaining: failure.remainingAttempts }
          : null,
      );
      const block = tenantBlockFromError(err);
      if (block) setTenantBlock(block);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="guardian-login">
      <section className="guardian-login-story">
        <div className="guardian-login-brand">
          <span className="guardian-login-brand-mark">
            {brand?.logo_url ? (
              <img className="guardian-institution-logo" src={brand.logo_url} alt="" />
            ) : (
              <BookOpen size={28} strokeWidth={1.5} />
            )}
          </span>
          <div>
            <strong>{brand?.name || t.panelTitle}</strong>
            <span>{t.panelTitle}</span>
          </div>
        </div>
        <div className="guardian-login-message">
          <p>{t.sidebarNoteTitle}</p>
          <h1>{t.loginWelcome}</h1>
          <p>{t.loginDescription}</p>
          <div className="guardian-login-features">
            <span>
              <ClipboardPen size={19} />
              {t.nav.marks}
            </span>
            <span>
              <CalendarDays size={19} />
              {t.nav.routine}
            </span>
            <span>
              <CalendarCheck size={19} />
              {t.nav.attendance}
            </span>
            <span>
              <Wallet size={19} />
              {t.nav.payslips}
            </span>
          </div>
        </div>
        <p className="guardian-login-tagline">{t.portalTagline}</p>
      </section>
      <div className="guardian-login-form-area">
        <div className="guardian-login-card text-slate-900">
          {!tenantBlock && (
            <div className="guardian-login-identity">
              <div className="guardian-login-toolbar">
                <LanguageSwitcher />
              </div>
              <div className="guardian-login-logo-seal">
                {brand?.logo_url ? <img src={brand.logo_url} alt={brand.name} /> : <GraduationCap size={32} strokeWidth={1.5} />}
              </div>
              <div className="guardian-login-school-details">
                <h1 className="guardian-login-school-name">{brand?.name || t.panelTitle}</h1>
                {brand?.address?.trim() && (
                  <p className="guardian-login-address">
                    <MapPin size={16} strokeWidth={1.6} aria-hidden="true" />
                    <span>{brand.address}</span>
                  </p>
                )}
                <span className="guardian-login-portal-label">{t.panelTitle}</span>
              </div>
            </div>
          )}

          {tenantBlock && (
            <TenantBlockedScreen {...tenantBlock} audience="guardian" onBack={() => setTenantBlock(null)} backLabel={t.tryAgain} />
          )}

          {!tenantBlock && (
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void handleLogin();
              }}
              className="guardian-login-form"
            >
              <div className="guardian-login-heading">
                <span className="guardian-login-heading-icon" aria-hidden="true">
                  <LockKeyhole size={19} strokeWidth={1.6} />
                </span>
                <div>
                  <h2>{t.loginTitle}</h2>
                  <p>{t.loginHint}</p>
                </div>
              </div>
              <label className="guardian-login-label" htmlFor="teacher-phone">
                {t.mobileNumber}
              </label>
              <div className="guardian-login-field">
                <Phone className="guardian-login-field-icon" size={18} strokeWidth={1.6} aria-hidden="true" />
                <Input
                  id="teacher-phone"
                  type="tel"
                  inputMode="tel"
                  enterKeyHint="next"
                  autoComplete="tel"
                  required
                  placeholder="01XXXXXXXXX"
                  value={phone}
                  invalid={!!errors.phone}
                  aria-invalid={!!errors.phone}
                  aria-describedby={errors.phone ? "teacher-phone-error" : undefined}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setErrors((previous) => ({ ...previous, phone: null }));
                  }}
                  className="dark:border-slate-200 dark:bg-white dark:text-slate-900 dark:placeholder:text-slate-400 dark:hover:border-slate-300"
                />
              </div>
              {errors.phone && (
                <p id="teacher-phone-error" className="guardian-login-field-error">
                  {errors.phone}
                </p>
              )}

              <label className="guardian-login-label" htmlFor="teacher-password">
                {t.password}
              </label>
              <div className="guardian-login-field guardian-login-password-field">
                <LockKeyhole className="guardian-login-field-icon" size={18} strokeWidth={1.6} aria-hidden="true" />
                <Input
                  id="teacher-password"
                  autoComplete="current-password"
                  enterKeyHint="go"
                  required
                  type={showPassword ? "text" : "password"}
                  placeholder={t.password}
                  value={password}
                  invalid={!!errors.password}
                  aria-invalid={!!errors.password}
                  aria-describedby={errors.password ? "teacher-password-error" : undefined}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrors((previous) => ({ ...previous, password: null }));
                  }}
                  className="pe-10 dark:border-slate-200 dark:bg-white dark:text-slate-900 dark:placeholder:text-slate-400 dark:hover:border-slate-300"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 end-0 flex items-center px-3 text-gray-500 hover:text-gray-700"
                  aria-label={showPassword ? t.hidePassword : t.showPassword}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {errors.password && (
                <p id="teacher-password-error" className="guardian-login-field-error">
                  {errors.password}
                </p>
              )}

              {remainingAttempts !== null && cooldown.remaining === 0 && (
                <p id="teacher-login-attempts" className="guardian-login-attempts" role="status">
                  {t.attemptsRemaining(localizeDigits(remainingAttempts, lang))}
                </p>
              )}
              {cooldown.remaining > 0 && (
                <div id="teacher-login-cooldown" className="guardian-login-cooldown">
                  <Timer size={16} aria-hidden="true" />
                  <span role="timer" aria-live="off">
                    {t.retryIn(countdown)}
                  </span>
                </div>
              )}
              <Button
                type="submit"
                disabled={loading || cooldown.remaining > 0}
                aria-describedby={
                  cooldown.remaining > 0 ? "teacher-login-cooldown" : remainingAttempts !== null ? "teacher-login-attempts" : undefined
                }
                className="guardian-login-submit w-full"
              >
                {loading ? t.loggingIn : t.login}
              </Button>
            </form>
          )}
          {!tenantBlock && (
            <div className="guardian-login-support">
              <p className="guardian-login-help">
                <KeyRound size={18} aria-hidden="true" />
                <span>{t.firstLoginHint}</span>
              </p>
              <p className="guardian-login-help">
                <CircleHelp size={18} aria-hidden="true" />
                <span>{t.forgotPasswordHint}</span>
              </p>
            </div>
          )}
          {!tenantBlock && <GuardianAppInstall slug={madrasaSlug} portal="teacher" />}
        </div>
      </div>
    </div>
  );
}
