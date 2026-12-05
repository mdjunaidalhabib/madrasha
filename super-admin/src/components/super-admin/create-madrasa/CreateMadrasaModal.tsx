import { useState, useEffect, useCallback, useMemo, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { Link } from "react-router-dom";
import { Globe2, ExternalLink, Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import BasicInfoSection from "./BasicInfoSection";
import PlanSection, { RegBlockPreviewRow } from "./PlanSection";
import DefaultUsersSection from "./DefaultUsersSection";
import { CreateMadrasaPayload } from "./types";
import { Plan } from "../../../features/super-admin/madrasa-management/SuperAdminMadrasasPage";
import adminApi, { cachedGet } from "../../../services/adminApi";
import {
  commonText,
  defaultLanguageForInstitution,
  formatNumber,
  INSTITUTION_TYPE_LABELS,
  LANGUAGE_LABELS,
  useLang,
  useText,
  type InstitutionType,
} from "@madrasha/shared-ui/src/i18n";
import { createMadrasaText } from "./createMadrasa.text";
import InstitutionSection, { normalizeDefaultLanguage, type DefaultLanguageValue } from "./InstitutionSection";

import DivisionsSection from "./DivisionsSection";
import ToggleSection from "./ToggleSection";
import ServicePackageSection, { WebsiteOnlySetupSummary } from "./ServicePackageSection";
import ServicePackageBadge from "../ServicePackageBadge";
import { plansForPackage, servicePackageText } from "../servicePackage.text";
import type { ServicePackage } from "../../../services/superAdminApi";

type Props = {
  plans: Plan[];
  onClose: () => void;
  onSubmit: (payload: CreateMadrasaPayload) => Promise<void>;
};

type Item = {
  key: string;
  label: string;
};

/** Catalogue division row, tagged with the institution type it belongs to. */
type DivisionItem = Item & { institutionType: InstitutionType };

type DefaultUser = {
  role: "muhtamim" | "talimat" | "accountant";
  enabled: boolean;
  name: string;
  email: string;
  password: string;
};

/** Wizard steps; "academic" is skipped for WEBSITE_ONLY (nothing academic is seeded). */
type StepKey = "package" | "basic" | "plan" | "academic" | "login" | "summary";
const ALL_STEPS: StepKey[] = ["package", "basic", "plan", "academic", "login", "summary"];

export default function CreateMadrasaModal({ plans, onClose, onSubmit }: Props) {
  const t = useText(createMadrasaText);
  const c = useText(commonText);
  const sp = useText(servicePackageText);
  const lang = useLang();
  const [form, setForm] = useState({
    name: "",
    address: "",
    phone: "",
  });
  // The server assigns the login code itself; this is only a preview.
  const [nextCode, setNextCode] = useState("");

  const [servicePackage, setServicePackage] = useState<ServicePackage>("FULL");
  const websiteOnly = servicePackage === "WEBSITE_ONLY";
  const [institutionType, setInstitutionType] = useState<InstitutionType>("MADRASA");
  const [defaultLanguage, setDefaultLanguage] = useState<DefaultLanguageValue>("");

  const [planId, setPlanId] = useState("");
  const [studentLimit, setStudentLimit] = useState(100);
  const [userLimit, setUserLimit] = useState(5);
  const [durationDays, setDurationDays] = useState(365);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));

  // ===== master data =====
  const [allDivisionItems, setAllDivisionItems] = useState<DivisionItem[]>([]);
  const [moduleItems, setModuleItems] = useState<Item[]>([]);
  const [allClasses, setAllClasses] = useState<any[]>([]);
  const [allBooks, setAllBooks] = useState<any[]>([]);

  // ===== selected =====
  const [divisions, setDivisions] = useState<string[]>([]);
  const [modules, setModules] = useState<string[]>([]);

  // তালিমাত/অ্যাকাউন্টেন্ট রোলের ডিফল্ট লগইন এখানে আর বানানো হয় না - মুহতামিম
  // নিজেই dynamic Users/Roles সেটিংস থেকে যেকোনো রোলের স্টাফ তৈরি করতে পারেন।
  // মুহতামিমের অ্যাকাউন্টটাই একমাত্র bootstrap করা জরুরি।
  const [defaultUsers, setDefaultUsers] = useState<DefaultUser[]>([
    { role: "muhtamim", enabled: true, name: "", email: "", password: "" },
  ]);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const steps = useMemo(() => (websiteOnly ? ALL_STEPS.filter((s) => s !== "academic") : ALL_STEPS), [websiteOnly]);
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const isLast = stepIndex >= steps.length - 1;

  /* =========================
  Automatic login code (preview)
  ========================= */
  useEffect(() => {
    // Plain get, not cachedGet: the number moves with every new institution.
    adminApi
      .get("/super/madrasas/next-code")
      .then((res) => setNextCode(String(res.data?.data?.code || "")))
      .catch(() => setNextCode(""));
  }, []);

  /* =========================
  Fetch ALL Data
  ========================= */
  useEffect(() => {
    const fetchData = async () => {
      const [divRes, modRes, classRes, bookRes] = await Promise.all([
        cachedGet("/super/divisions"),
        cachedGet("/super/modules"),
        cachedGet("/super/classes"),
        cachedGet("/super/books"),
      ]);

      const divData: DivisionItem[] = (divRes.data?.data || []).map((r: any) => ({
        key: String(r.id),
        label: r.label || r.name,
        institutionType: (r.institution_type || "MADRASA") as InstitutionType,
      }));

      const modData = (modRes.data?.data || []).map((r: any) => ({
        key: String(r.id),
        label: r.label || r.name,
      }));

      setAllDivisionItems(divData);
      setModuleItems(modData);
      setAllClasses(classRes.data?.data || []);
      setAllBooks(bookRes.data?.data || []);

      // Default: every catalogue division of the (initial) institution type.
      setDivisions(divData.filter((d) => d.institutionType === "MADRASA").map((d) => d.key));
      setModules(modData.map((m: Item) => m.key));
    };

    fetchData();
  }, []);

  // Only the catalogue divisions of the selected institution type are offered
  // (classes/books follow their division).
  const divisionItems = useMemo<Item[]>(
    () => allDivisionItems.filter((d) => d.institutionType === institutionType),
    [allDivisionItems, institutionType],
  );

  const handleTypeChange = (type: InstitutionType) => {
    setInstitutionType(type);
    setDefaultLanguage((prev) => normalizeDefaultLanguage(type, prev));
    // A new institution starts with the whole catalogue of its type selected,
    // so switching type swaps the selection to that type's divisions.
    setDivisions(allDivisionItems.filter((d) => d.institutionType === type).map((d) => d.key));
  };

  // Classes and books have no UI: every class of the selected divisions and
  // every book of those classes is linked.
  const classes = useMemo(
    () => allClasses.filter((cls) => divisions.includes(String(cls.division_id))).map((cls) => String(cls.id)),
    [allClasses, divisions],
  );
  const books = useMemo(
    () => allBooks.filter((b) => classes.includes(String(b.class_id))).map((b) => String(b.id)),
    [allBooks, classes],
  );

  /* =========================
  Plan Logic — only the plans of the chosen package are ever offered.
  ========================= */
  const packagePlans = useMemo(() => plansForPackage(plans, servicePackage), [plans, servicePackage]);

  const handlePlanChange = useCallback(
    (id: string) => {
      setPlanId(id);
      const plan = plans.find((p) => String(p.id) === id);
      if (!plan) return;

      setStudentLimit(plan.studentLimit);
      setUserLimit(Number(plan.userLimit ?? 0));
      setDurationDays(plan.durationDays);
    },
    [plans]
  );

  // A new package (or freshly loaded plans) starts on that package's first plan.
  useEffect(() => {
    if (packagePlans.some((p) => String(p.id) === planId)) return;
    handlePlanChange(packagePlans[0] ? String(packagePlans[0].id) : "");
  }, [packagePlans, planId, handlePlanChange]);

  /* Preview of the registration-number blocks the backend will lay out on
     creation (assignMissingRegistrationBlocksOnTx): selected বিভাগ in catalog
     order, each class a block of the plan's size, back to back from 1. */
  const regBlockPreview = useMemo<RegBlockPreviewRow[]>(() => {
    const plan = plans.find((p) => String(p.id) === planId);
    const sizes = new Map((plan?.regBlocks || []).map((b) => [String(b.divisionId), b.blockSize]));
    const selectedClasses = new Set(classes);
    let cursor = 0;
    return divisionItems
      .filter((d) => divisions.includes(d.key))
      .map((d) => {
        const classCount = allClasses.filter(
          (cls) => String(cls.division_id) === d.key && selectedClasses.has(String(cls.id)),
        ).length;
        const size = sizes.get(d.key) ?? 0;
        const total = size * classCount;
        const row = {
          label: d.label,
          classCount,
          size,
          start: total ? cursor + 1 : null,
          end: total ? cursor + total : null,
        };
        cursor += total;
        return row;
      });
  }, [plans, planId, divisionItems, divisions, allClasses, classes]);

  const selectedPlan = packagePlans.find((p) => String(p.id) === planId);
  const selectedPlanName = selectedPlan ? (lang === "bn" ? selectedPlan.nameBn || selectedPlan.name : selectedPlan.name) : "";
  // Academic default users (Talimat/Accountant) make no sense for a website-only tenant.
  const visibleDefaultUsers = websiteOnly ? defaultUsers.filter((u) => u.role === "muhtamim") : defaultUsers;
  // Edits made through the filtered list must keep the hidden rows intact.
  const setVisibleDefaultUsers: Dispatch<SetStateAction<DefaultUser[]>> = (action) =>
    setDefaultUsers((prev) => {
      if (!websiteOnly) return typeof action === "function" ? action(prev) : action;
      const visible = prev.filter((u) => u.role === "muhtamim");
      const next = typeof action === "function" ? action(visible) : action;
      return [...next, ...prev.filter((u) => u.role !== "muhtamim")];
    });

  /* =========================
  Validation (per step)
  ========================= */
  const stepErrors = (key: StepKey) => {
    const newErrors: Record<string, string> = {};

    if (key === "basic" && !form.name.trim()) newErrors.name = t.errInstitutionName;

    if (key === "plan" && !selectedPlan) newErrors.plan = t.errPlanRequired;

    if (key === "academic" && !websiteOnly) {
      if (divisionItems.length && !divisions.length) newErrors.divisions = t.errDivisionsRequired;
      if (moduleItems.length && !modules.length) newErrors.modules = t.errModulesRequired;
    }

    if (key === "login") {
      visibleDefaultUsers.forEach((u) => {
        if (!u.enabled) return;
        if (!u.name.trim()) newErrors[u.role + "_name"] = t.errName;
        if (!u.email.trim()) newErrors[u.role + "_email"] = t.errEmail;
        if (!u.password.trim()) newErrors[u.role + "_password"] = t.errPassword;
        if (u.password.length < 6) newErrors[u.role + "_password"] = t.errPasswordMin;
      });
    }

    return newErrors;
  };

  /** Moves to `target`; going forward validates every step on the way and
   * stops at the first one with errors. */
  const goTo = (target: number) => {
    if (target <= stepIndex) {
      setErrors({});
      setStepIndex(target);
      return;
    }
    for (let i = stepIndex; i < target; i++) {
      const errs = stepErrors(steps[i]);
      if (Object.keys(errs).length) {
        setErrors(errs);
        setStepIndex(i);
        return;
      }
    }
    setErrors({});
    setStepIndex(target);
  };

  /* =========================
  Submit
  ========================= */
  const handleSubmit = async () => {
    // Re-check every step: a step may have been skipped back over.
    const firstInvalid = steps.findIndex((key) => Object.keys(stepErrors(key)).length > 0);
    if (firstInvalid >= 0) {
      setErrors(stepErrors(steps[firstInvalid]));
      setStepIndex(firstInvalid);
      return;
    }

    setSaving(true);

    try {
      const payload: CreateMadrasaPayload = {
        ...form,
        institution_type: institutionType,
        default_language: defaultLanguage || null,
        service_package: servicePackage,
        plan_id: Number(planId),
        student_limit: studentLimit,
        user_limit: userLimit,
        duration_days: durationDays,
        start_date: startDate,

        // WEBSITE_ONLY: the backend links no catalogue and forces the
        // dashboard/settings/website modules itself.
        divisions: websiteOnly ? [] : divisions.map(Number),
        classes: websiteOnly ? [] : classes.map(Number),
        books: websiteOnly ? [] : books.map(Number),
        modules: websiteOnly ? [] : modules.map(Number),

        default_users: visibleDefaultUsers
          .filter((u) => u.enabled)
          .map((u) => ({
            role: u.role,
            name: u.name,
            email: u.email,
            password: u.password,
          })),
      };

      await onSubmit(payload);
    } finally {
      setSaving(false);
    }
  };

  const stepLabel: Record<StepKey, string> = {
    package: t.stepPackage,
    basic: t.stepBasic,
    plan: t.stepPlan,
    academic: t.stepAcademic,
    login: t.stepLogin,
    summary: t.stepSummary,
  };
  const num = (n: number) => formatNumber(n, lang);
  const head = visibleDefaultUsers.find((u) => u.role === "muhtamim");
  const languageLabel = defaultLanguage
    ? LANGUAGE_LABELS[defaultLanguage]
    : t.typeDefault(LANGUAGE_LABELS[defaultLanguageForInstitution(institutionType)]);
  const blockingError = errors.plan || errors.divisions || errors.modules;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-institution-title"
        className="relative flex max-h-[95dvh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-xl dark:bg-slate-900 dark:text-slate-100 sm:max-h-[90vh]"
      >
        {/* Header + step indicator */}
        <div className="shrink-0 border-b border-slate-200 px-4 pb-3 pt-4 dark:border-slate-800 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="create-institution-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">{t.newInstitution}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.stepCounter(num(stepIndex + 1), num(steps.length))} · {stepLabel[step]}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label={c.cancel}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X size={19} />
            </button>
          </div>
          <ol aria-label={t.stepsLabel} className="mt-3 flex items-center gap-1 overflow-x-auto pb-1">
            {steps.map((key, index) => {
              const done = index < stepIndex;
              const current = index === stepIndex;
              return (
                <li key={key} className="flex shrink-0 items-center gap-1">
                  {index > 0 && <span aria-hidden="true" className={`h-px w-3 sm:w-5 ${done || current ? "bg-teal-500" : "bg-slate-200 dark:bg-slate-700"}`} />}
                  <button
                    type="button"
                    onClick={() => goTo(index)}
                    disabled={saving}
                    aria-current={current ? "step" : undefined}
                    className={`flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                      current
                        ? "bg-teal-600 text-white"
                        : done
                          ? "bg-teal-50 text-teal-700 hover:bg-teal-100 dark:bg-teal-950/40 dark:text-teal-300"
                          : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${
                        current ? "bg-white/20" : done ? "bg-teal-600 text-white" : "border border-slate-300 dark:border-slate-600"
                      }`}
                    >
                      {done ? <Check size={12} strokeWidth={3} /> : num(index + 1)}
                    </span>
                    {/* Small screens: only the current step is named. */}
                    <span className={current ? "inline" : "hidden sm:inline"}>{stepLabel[key]}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Step body */}
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
          {step === "package" && (
            <>
              <ServicePackageSection value={servicePackage} onChange={setServicePackage} />
              <div className="flex gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4 dark:border-teal-900 dark:bg-teal-950/30">
                <Globe2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                <div>
                  <h4 className="font-semibold text-teal-900 dark:text-teal-200">{t.websiteDemoTitle}</h4>
                  <p className="mt-1 text-sm text-teal-800 dark:text-teal-300">{t.websiteDemoHint}</p>
                  <Link to="/websites" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 underline underline-offset-4 hover:text-teal-900 dark:text-teal-300">
                    {t.websiteDemoSetup}<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </>
          )}

          {step === "basic" && (
            <>
              <BasicInfoSection
                data={form}
                nextCode={nextCode}
                errors={errors}
                onChange={(field, value) => setForm((prev) => ({ ...prev, [field]: value }))}
              />
              <div className="space-y-3">
                <h4 className="font-semibold text-gray-700 dark:text-slate-200">{t.typeAndLanguage}</h4>
                <InstitutionSection
                  institutionType={institutionType}
                  defaultLanguage={defaultLanguage}
                  onTypeChange={handleTypeChange}
                  onLanguageChange={setDefaultLanguage}
                  // WEBSITE_ONLY: the type stays editable until the upgrade.
                  typeHint={websiteOnly ? sp.typeWebsiteHint : t.typeHint}
                />
              </div>
            </>
          )}

          {step === "plan" && (
            <PlanSection
              plans={packagePlans}
              servicePackage={servicePackage}
              plan_id={planId}
              student_limit={studentLimit}
              duration_days={durationDays}
              start_date={startDate}
              onPlanChange={handlePlanChange}
              onStartDateChange={setStartDate}
              regBlockPreview={websiteOnly ? [] : regBlockPreview}
            />
          )}

          {step === "academic" && !websiteOnly && (
            <>
              <DivisionsSection items={divisionItems} divisions={divisions} setDivisions={setDivisions} />
              {!divisionItems.length && allDivisionItems.length > 0 && (
                <p className="-mt-4 text-xs text-amber-600 dark:text-amber-400">{t.noDivisionsForType}</p>
              )}
              {/* Classes and books are linked automatically from the selected divisions. */}
              <ToggleSection title={t.modules} items={moduleItems} selected={modules} setSelected={setModules} />
            </>
          )}

          {step === "login" && (
            <>
              {websiteOnly && <WebsiteOnlySetupSummary />}
              <DefaultUsersSection defaultUsers={visibleDefaultUsers} setDefaultUsers={setVisibleDefaultUsers} errors={errors} />
            </>
          )}

          {step === "summary" && (
            <div className="space-y-4">
              <div>
                <h4 className="font-semibold text-gray-700 dark:text-slate-200">{t.summaryTitle}</h4>
                <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">{t.summaryHint}</p>
              </div>
              <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm dark:divide-slate-800 dark:border-slate-700">
                <SummaryRow label={sp.sectionTitle} onEdit={() => goTo(steps.indexOf("package"))}>
                  <span className="inline-flex flex-wrap items-center gap-2">
                    {websiteOnly ? sp.websiteTitle : sp.fullTitle}
                    <ServicePackageBadge value={servicePackage} />
                  </span>
                </SummaryRow>
                <SummaryRow label={t.sumName} onEdit={() => goTo(steps.indexOf("basic"))}>{form.name || t.notGiven}</SummaryRow>
                <SummaryRow label={t.loginCode}>{nextCode || t.loginCodeAuto}</SummaryRow>
                <SummaryRow label={t.sumAddress}>{form.address || t.notGiven}</SummaryRow>
                <SummaryRow label={t.sumPhone}>{form.phone || t.notGiven}</SummaryRow>
                <SummaryRow label={t.institutionType}>{INSTITUTION_TYPE_LABELS[institutionType][lang]}</SummaryRow>
                <SummaryRow label={t.defaultLanguage}>{languageLabel}</SummaryRow>
                <SummaryRow label={t.plan} onEdit={() => goTo(steps.indexOf("plan"))}>
                  {selectedPlan ? `${selectedPlanName} · ৳${num(Number(selectedPlan.price ?? 0))}` : t.errPlanRequired}
                </SummaryRow>
                <SummaryRow label={t.sumPlanStart}>{startDate} · {num(durationDays)} {t.durationDays}</SummaryRow>
                {!websiteOnly && (
                  <>
                    <SummaryRow label={t.divisions} onEdit={() => goTo(steps.indexOf("academic"))}>
                      {divisionItems.filter((d) => divisions.includes(d.key)).map((d) => d.label).join(", ") || t.notGiven}
                    </SummaryRow>
                    <SummaryRow label={t.modules}>{t.countItems(num(modules.length))}</SummaryRow>
                  </>
                )}
                <SummaryRow label={t.sumHeadLogin} onEdit={() => goTo(steps.indexOf("login"))}>
                  {head ? `${head.name || t.notGiven} · ${head.email || t.notGiven}` : t.notGiven}
                </SummaryRow>
              </dl>
            </div>
          )}

          {blockingError && (
            <p role="alert" className="text-sm font-medium text-rose-600 dark:text-rose-400">{blockingError}</p>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 gap-3 border-t border-slate-200 px-4 py-3 dark:border-slate-800 sm:justify-end sm:px-6">
          {stepIndex === 0 ? (
            <Button variant="secondary" className="flex-1 sm:flex-none" onClick={onClose} disabled={saving}>
              {c.cancel}
            </Button>
          ) : (
            <Button variant="secondary" className="flex-1 sm:flex-none" onClick={() => goTo(stepIndex - 1)} disabled={saving}>
              <ChevronLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
              {t.back}
            </Button>
          )}

          {isLast ? (
            // No plan of this package = nothing valid to create.
            <Button className="flex-1 sm:flex-none" onClick={handleSubmit} disabled={saving || !selectedPlan}>
              {saving ? t.creating : c.create}
            </Button>
          ) : (
            <Button
              className="flex-1 sm:flex-none"
              onClick={() => goTo(stepIndex + 1)}
              disabled={saving || (step === "plan" && !packagePlans.length)}
            >
              {t.next}
              <ChevronRight size={16} aria-hidden="true" className="rtl:rotate-180" />
            </Button>
          )}
        </div>
      </div>

      {saving && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-white/30 backdrop-blur-sm dark:bg-slate-950/40">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-600 border-t-transparent" />
        </div>
      )}
    </div>
  );
}

function SummaryRow({ label, children, onEdit }: { label: string; children: ReactNode; onEdit?: () => void }) {
  const c = useText(commonText);
  return (
    <div className="grid grid-cols-1 gap-1 px-4 py-2.5 sm:grid-cols-[180px_minmax(0,1fr)_auto] sm:items-center sm:gap-3">
      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-slate-800 dark:text-slate-100">{children}</dd>
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className="justify-self-start text-xs font-semibold text-teal-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:text-teal-300 sm:justify-self-end"
        >
          {c.edit}
        </button>
      ) : (
        <span className="hidden sm:block" />
      )}
    </div>
  );
}
