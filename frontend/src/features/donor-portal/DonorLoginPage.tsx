import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import {
  CircleHelp,
  Eye,
  EyeOff,
  HandCoins,
  Heart,
  History,
  KeyRound,
  LockKeyhole,
  MapPin,
  Phone,
  ReceiptText,
  Smartphone,
  Timer,
  Wallet,
} from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import TenantBlockedScreen, {
  type TenantBlockInfo,
  tenantBlockFromError,
} from "@madrasha/shared-ui/src/components/ui/TenantBlockedScreen";
import { LanguageSwitcher, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useTenantSlug } from "../../utils/useTenantSlug";
import { useGuardianBrand } from "../guardian/useGuardianBrand";
import { useGuardianLightTheme } from "../guardian/useGuardianLightTheme";
import { useLoginCooldown } from "../guardian/useLoginCooldown";
import { formatLoginCountdown } from "../guardian/loginCooldown";
import { DONOR_TENANT_BLOCK_STORAGE_KEY, donorPortalApi } from "./donorPortalApi";
import { loginPasswordMemory, useDonorSession, useDonorSessionStore } from "./donorPortalSession";
import { donorPortalText } from "./donorPortal.text";
import { useDonorConfig } from "./donorPortalHooks";
import { donorBase, getDonorLoginRetrySeconds, normalizeDonorPhone, validateDonorLogin } from "./donorPortalUtils";
import "../guardian/guardian.css";

export default function DonorLoginPage() {
  useGuardianLightTheme();
  const t = useText(donorPortalText);
  const lang = useLang();
  const toast = useToastStore((state) => state.push);
  const nav = useNavigate();
  const slug = useTenantSlug();
  const base = donorBase(slug);
  const brand = useGuardianBrand(slug);
  const config = useDonorConfig();
  const session = useDonorSession(slug);
  const setSession = useDonorSessionStore((s) => s.setSession);
  const setMembers = useDonorSessionStore((s) => s.setMembers);
  // Own cooldown key, separate from the guardian login of the same institution.
  const cooldown = useLoginCooldown(`donor:${slug}`);
  const countdown = localizeDigits(formatLoginCountdown(cooldown.remaining), lang);

  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [attempts, setAttempts] = useState<{ phone: string; remaining: number } | null>(null);
  const [errors, setErrors] = useState<{ phone: string | null; password: string | null }>({ phone: null, password: null });
  const [tenantBlock, setTenantBlock] = useState<TenantBlockInfo | null>(null);

  const name = brand?.name || config?.madrasa?.name || t.panelTitle;
  const logo = brand?.logo_url || config?.madrasa?.logoUrl || null;
  const remainingAttempts = attempts && attempts.phone === normalizeDonorPhone(phone) ? attempts.remaining : null;

  useEffect(() => {
    try {
      const stashed = window.sessionStorage.getItem(DONOR_TENANT_BLOCK_STORAGE_KEY);
      if (stashed) {
        window.sessionStorage.removeItem(DONOR_TENANT_BLOCK_STORAGE_KEY);
        setTenantBlock(JSON.parse(stashed));
      }
    } catch {
      // ignore storage/parse errors
    }
  }, []);

  if (session.token && !loading) {
    return <Navigate to={session.mustChangePassword ? `${base}/change-password` : base} replace />;
  }

  const handleLogin = async () => {
    if (loading || cooldown.isBlocked()) return;
    const validation = validateDonorLogin(phone, password);
    const nextErrors = {
      phone: validation.phone ? t[validation.phone] : null,
      password: validation.password ? t[validation.password] : null,
    };
    setErrors(nextErrors);
    if (nextErrors.phone || nextErrors.password) {
      toast("error", (nextErrors.phone || nextErrors.password)!);
      document.getElementById(nextErrors.phone ? "donor-phone" : "donor-password")?.focus();
      return;
    }
    setLoading(true);
    try {
      const result = await donorPortalApi.login(normalizeDonorPhone(phone), password);
      const mustChange = result.mustChangePassword === true;
      if (mustChange) loginPasswordMemory.set(slug, password);
      setSession(slug, { token: result.token, phone: result.phone || normalizeDonorPhone(phone), mustChangePassword: mustChange });
      if (Array.isArray(result.members)) setMembers(slug, result.members);
      toast("success", t.loginSuccess);
      nav(mustChange ? `${base}/change-password` : base, { replace: true });
    } catch (err: any) {
      cooldown.start(getDonorLoginRetrySeconds(err?.response));
      const failure = err?.response?.data;
      setAttempts(
        String(failure?.code || "").endsWith("LOGIN_INVALID") && Number.isInteger(failure.remainingAttempts) && failure.remainingAttempts > 0
          ? { phone: normalizeDonorPhone(phone), remaining: failure.remainingAttempts }
          : null,
      );
      const block = tenantBlockFromError(err);
      if (block) setTenantBlock(block);
      // Other errors: the donor API interceptor already showed a toast.
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="guardian-login">
      <section className="guardian-login-story">
        <div className="guardian-login-brand">
          <span className="guardian-login-brand-mark">
            {logo ? <img className="guardian-institution-logo" src={logo} alt="" /> : <Heart size={28} strokeWidth={1.5} />}
          </span>
          <div>
            <strong>{name}</strong>
            <span>{t.panelTitle}</span>
          </div>
        </div>
        <div className="guardian-login-message">
          <p>{t.panelTitle}</p>
          <h1>{t.loginWelcome}</h1>
          <p>{t.loginDescription}</p>
          <div className="guardian-login-features">
            <span><Wallet size={19} />{t.featureDue}</span>
            <span><History size={19} />{t.featureHistory}</span>
            <span><ReceiptText size={19} />{t.featureReceipt}</span>
            <span><Smartphone size={19} />{t.featureOnline}</span>
          </div>
        </div>
        <p className="guardian-login-tagline">{t.portalTagline}</p>
      </section>
      <div className="guardian-login-form-area">
        <div className="guardian-login-card text-slate-900">
          {!tenantBlock && (
            <div className="guardian-login-identity">
              <div className="guardian-login-toolbar"><LanguageSwitcher /></div>
              <div className="guardian-login-logo-seal">
                {logo ? <img src={logo} alt={name} /> : <HandCoins size={32} strokeWidth={1.5} />}
              </div>
              <div className="guardian-login-school-details">
                <h1 className="guardian-login-school-name">{name}</h1>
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
              className="guardian-login-form"
              onSubmit={(event) => {
                event.preventDefault();
                void handleLogin();
              }}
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
              <label className="guardian-login-label" htmlFor="donor-phone">{t.mobileNumber}</label>
              <div className="guardian-login-field">
                <Phone className="guardian-login-field-icon" size={18} strokeWidth={1.6} aria-hidden="true" />
                <Input
                  id="donor-phone"
                  type="tel"
                  inputMode="tel"
                  enterKeyHint="next"
                  autoComplete="tel"
                  required
                  placeholder="01XXXXXXXXX"
                  value={phone}
                  invalid={!!errors.phone}
                  aria-invalid={!!errors.phone}
                  aria-describedby={errors.phone ? "donor-phone-error" : undefined}
                  onChange={(e) => { setPhone(e.target.value); setErrors((p) => ({ ...p, phone: null })); }}
                  className="dark:border-slate-200 dark:bg-white dark:text-slate-900 dark:placeholder:text-slate-400"
                />
              </div>
              {errors.phone && <p id="donor-phone-error" className="guardian-login-field-error">{errors.phone}</p>}

              <label className="guardian-login-label" htmlFor="donor-password">{t.password}</label>
              <div className="guardian-login-field guardian-login-password-field">
                <LockKeyhole className="guardian-login-field-icon" size={18} strokeWidth={1.6} aria-hidden="true" />
                <Input
                  id="donor-password"
                  autoComplete="current-password"
                  enterKeyHint="go"
                  required
                  type={showPassword ? "text" : "password"}
                  placeholder={t.password}
                  value={password}
                  invalid={!!errors.password}
                  aria-invalid={!!errors.password}
                  aria-describedby={errors.password ? "donor-password-error" : "donor-first-login"}
                  onChange={(e) => { setPassword(e.target.value); setErrors((p) => ({ ...p, password: null })); }}
                  className="pe-10 dark:border-slate-200 dark:bg-white dark:text-slate-900 dark:placeholder:text-slate-400"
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
              {errors.password && <p id="donor-password-error" className="guardian-login-field-error">{errors.password}</p>}

              {remainingAttempts !== null && cooldown.remaining === 0 && (
                <p id="donor-login-attempts" className="guardian-login-attempts" role="status">
                  {t.attemptsRemaining(localizeDigits(remainingAttempts, lang))}
                </p>
              )}
              {cooldown.remaining > 0 && (
                <div id="donor-login-cooldown" className="guardian-login-cooldown">
                  <Timer size={16} aria-hidden="true" />
                  <span role="timer" aria-live="off">{t.retryIn(countdown)}</span>
                </div>
              )}
              <Button type="submit" disabled={loading || cooldown.remaining > 0} className="guardian-login-submit w-full">
                {loading ? t.loggingIn : t.login}
              </Button>
            </form>
          )}
          {!tenantBlock && (
            <div className="guardian-login-support">
              <p id="donor-first-login" className="guardian-login-help"><KeyRound size={18} aria-hidden="true" /><span>{t.firstLoginHint}</span></p>
              <p className="guardian-login-help"><CircleHelp size={18} aria-hidden="true" /><span>{t.forgotPasswordHint}</span></p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
