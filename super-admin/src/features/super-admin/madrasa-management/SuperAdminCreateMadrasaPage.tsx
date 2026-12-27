import { useState, useEffect, useCallback, useMemo, useRef, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  ExternalLink,
  Globe2,
  GraduationCap,
  KeyRound,
  Megaphone,
  Package,
  Pencil,
  Rocket,
  type LucideIcon,
} from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import ProgressOverlay from "@madrasha/shared-ui/src/components/ui/ProgressOverlay";
import { useProgressTask } from "@madrasha/shared-ui/src/components/ui/useProgressTask";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import {
  commonText,
  defaultLanguageForInstitution,
  formatNumber,
  getText,
  INSTITUTION_TYPE_LABELS,
  LANGUAGE_LABELS,
  useLang,
  useText,
  type InstitutionType,
} from "@madrasha/shared-ui/src/i18n";
import SaPageHeader from "../../../components/ui/SaPageHeader";
import BasicInfoSection from "../../../components/super-admin/create-madrasa/BasicInfoSection";
import PlanSection, { type RegBlockPreviewRow } from "../../../components/super-admin/create-madrasa/PlanSection";
import DefaultUsersSection from "../../../components/super-admin/create-madrasa/DefaultUsersSection";
import DivisionsSection from "../../../components/super-admin/create-madrasa/DivisionsSection";
import ToggleSection from "../../../components/super-admin/create-madrasa/ToggleSection";
import InstitutionSection, {
  normalizeDefaultLanguage,
  type DefaultLanguageValue,
} from "../../../components/super-admin/create-madrasa/InstitutionSection";
import ServicePackageSection, { WebsiteOnlySetupSummary } from "../../../components/super-admin/create-madrasa/ServicePackageSection";
import { controlCls, FormGroup, labelCls } from "../../../components/super-admin/create-madrasa/formUi";
import { createMadrasaText } from "../../../components/super-admin/create-madrasa/createMadrasa.text";
import type { CreateMadrasaPayload } from "../../../components/super-admin/create-madrasa/types";
import ServicePackageBadge from "../../../components/super-admin/ServicePackageBadge";
import { plansForPackage, servicePackageText } from "../../../components/super-admin/servicePackage.text";
import adminApi, { cachedGet } from "../../../services/adminApi";
import { createMadrasa, listPlans, type ServicePackage } from "../../../services/superAdminApi";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { madrasasProgressText } from "./madrasas.progress.text";
import type { Plan } from "./SuperAdminMadrasasPage";

type Item = { key: string; label: string };

/** Catalogue division row, tagged with the institution type it belongs to. */
type DivisionItem = Item & { institutionType: InstitutionType };

/** The bits of a lead (GET /super/leads/:id) this wizard prefills from. */
type SourceLead = {
  id: number;
  name: string;
  phone: string;
  institution: string;
  institutionType: string;
  convertedMadrasa?: { id: number; name: string; slug: string } | null;
};

/** Lead form's free-text type -> platform institution type (unknown = leave as is). */
const LEAD_TYPE_MAP: Record<string, InstitutionType> = {
  madrasa: "MADRASA",
  school: "SCHOOL",
  college: "COLLEGE",
  kindergarten: "KINDERGARTEN",
  kg: "KINDERGARTEN",
};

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

const STEP_ICONS: Record<StepKey, LucideIcon> = {
  package: Package,
  basic: Building2,
  plan: CreditCard,
  academic: GraduationCap,
  login: KeyRound,
  summary: ClipboardCheck,
};

/**
 * "New institution" as its own page: a step-wise wizard. Desktop (lg+) shows a
 * side rail of steps with a live preview; phones/tablets get a compact
 * progress strip and a sticky action bar.
 */
export default function SuperAdminCreateMadrasaPage() {
  const t = useText(createMadrasaText);
  const c = useText(commonText);
  const sp = useText(servicePackageText);
  const lang = useLang();
  const navigate = useNavigate();
  const progressTask = useProgressTask();
  const { show } = useToastStore();
  const [searchParams] = useSearchParams();
  const fromLeadParam = Number(searchParams.get("fromLead"));
  const fromLeadId = Number.isInteger(fromLeadParam) && fromLeadParam > 0 ? fromLeadParam : null;
  const [sourceLead, setSourceLead] = useState<SourceLead | null>(null);
  const [leadLoadFailed, setLeadLoadFailed] = useState(false);
  /** Lead's institution type, applied once the catalogue divisions are known. */
  const [leadType, setLeadType] = useState<InstitutionType | null>(null);

  const [form, setForm] = useState({ name: "", address: "", phone: "", loginCode: "" });
  const [codeAvailability, setCodeAvailability] = useState<"idle" | "checking" | "available" | "taken" | "invalid">("idle");
  const codeCheckRequest = useRef(0);

  const [servicePackage, setServicePackage] = useState<ServicePackage>("FULL");
  const websiteOnly = servicePackage === "WEBSITE_ONLY";
  const [institutionType, setInstitutionType] = useState<InstitutionType>("MADRASA");
  const [defaultLanguage, setDefaultLanguage] = useState<DefaultLanguageValue>("");

  const [plans, setPlans] = useState<Plan[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [planId, setPlanId] = useState("");
  const [studentLimit, setStudentLimit] = useState(100);
  const [userLimit, setUserLimit] = useState(5);
  const [durationDays, setDurationDays] = useState(365);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [amountPaid, setAmountPaid] = useState("");
  const [discountInput, setDiscountInput] = useState("");

  // ===== master data =====
  const [allDivisionItems, setAllDivisionItems] = useState<DivisionItem[]>([]);
  const [moduleItems, setModuleItems] = useState<Item[]>([]);
  const [allClasses, setAllClasses] = useState<any[]>([]);
  const [allBooks, setAllBooks] = useState<any[]>([]);

  // ===== selected =====
  const [divisions, setDivisions] = useState<string[]>([]);
  const [modules, setModules] = useState<string[]>([]);

  // Only the institution head's login is bootstrapped; the head creates every
  // other staff account from the dynamic Users/Roles settings.
  const [defaultUsers, setDefaultUsers] = useState<DefaultUser[]>([
    { role: "muhtamim", enabled: true, name: "", email: "", password: "" },
  ]);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const steps = useMemo(() => (websiteOnly ? ALL_STEPS.filter((s) => s !== "academic") : ALL_STEPS), [websiteOnly]);
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const isLast = stepIndex >= steps.length - 1;

  // Each new step starts at its top (Next is pressed at the bottom of a long step).
  const topRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    // Desktop: the step body is its own scroller inside the one-screen layout.
    bodyRef.current?.scrollTo({ top: 0 });
    const el = topRef.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [step]);

  // Half-filled form: warn before a reload / tab close throws it away.
  const dirty = !!(form.name || form.address || form.phone || defaultUsers.some((u) => u.name || u.email || u.password));
  useEffect(() => {
    if (!dirty || saving) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty, saving]);

  /* ========================= Data ========================= */
  useEffect(() => {
    // Plain get, not cachedGet: the number moves with every new institution.
    adminApi
      .get("/super/madrasas/next-code")
      .then((res) => setForm((prev) => ({ ...prev, loginCode: String(res.data?.data?.code || "") })))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const code = form.loginCode.trim();
    const requestId = ++codeCheckRequest.current;
    if (!code) {
      setCodeAvailability("idle");
      return;
    }
    setCodeAvailability("checking");
    const timer = window.setTimeout(() => {
      adminApi.get("/super/madrasas/check-code", { params: { code } })
        .then((res) => {
          if (requestId === codeCheckRequest.current) {
            const result = res.data?.data;
            setCodeAvailability(!result?.valid ? "invalid" : result.available ? "available" : "taken");
          }
        })
        .catch(() => {
          if (requestId === codeCheckRequest.current) setCodeAvailability("idle");
        });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [form.loginCode]);

  useEffect(() => {
    listPlans()
      .then((data: any) => {
        const rows: Plan[] = Array.isArray(data) ? data : (data?.data ?? []);
        setPlans([...rows].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));
      })
      .catch((err) => logger.error("Failed to fetch plans:", err))
      .finally(() => setPlansLoading(false));
  }, []);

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
      const modData: Item[] = (modRes.data?.data || []).map((r: any) => ({ key: String(r.id), label: r.label || r.name }));

      setAllDivisionItems(divData);
      setModuleItems(modData);
      setAllClasses(classRes.data?.data || []);
      setAllBooks(bookRes.data?.data || []);

      // Default: every catalogue division of the (initial) institution type.
      setDivisions(divData.filter((d) => d.institutionType === "MADRASA").map((d) => d.key));
      setModules(modData.map((m) => m.key));
    };

    fetchData().catch((err) => logger.error("Failed to fetch catalogue:", err));
  }, []);

  /* ========================= Prefill from a lead (?fromLead=<id>) ========================= */
  useEffect(() => {
    if (!fromLeadId) return;
    const controller = new AbortController();
    setLeadLoadFailed(false);
    adminApi
      .get(`/super/leads/${fromLeadId}`, { signal: controller.signal })
      .then((res) => {
        const lead = res.data?.data as SourceLead | undefined;
        if (!lead) return;
        setSourceLead(lead);
        // Never overwrite what the operator already typed.
        setForm((prev) => ({ ...prev, name: prev.name || lead.institution || "", phone: prev.phone || lead.phone || "" }));
        setDefaultUsers((prev) => prev.map((u) => (u.role === "muhtamim" && !u.name ? { ...u, name: lead.name || "" } : u)));
        const mapped = LEAD_TYPE_MAP[String(lead.institutionType || "").trim().toLowerCase()];
        if (mapped) setLeadType(mapped);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        logger.error("Failed to load source lead:", err);
        setLeadLoadFailed(true);
      });
    return () => controller.abort();
  }, [fromLeadId]);

  // Apply the lead's type; its divisions follow once the catalogue has loaded
  // (the catalogue load itself defaults to the MADRASA divisions).
  useEffect(() => {
    if (!leadType) return;
    setInstitutionType(leadType);
    setDefaultLanguage((prev) => normalizeDefaultLanguage(leadType, prev));
    if (!allDivisionItems.length) return;
    setDivisions(allDivisionItems.filter((d) => d.institutionType === leadType).map((d) => d.key));
    setLeadType(null);
  }, [leadType, allDivisionItems]);

  // Only the catalogue divisions of the selected institution type are offered.
  const divisionItems = useMemo<Item[]>(
    () => allDivisionItems.filter((d) => d.institutionType === institutionType),
    [allDivisionItems, institutionType],
  );

  const handleTypeChange = (type: InstitutionType) => {
    setInstitutionType(type);
    setDefaultLanguage((prev) => normalizeDefaultLanguage(type, prev));
    // Switching type swaps the selection to that type's whole catalogue.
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

  /* ========================= Plan — only the chosen package's plans ========================= */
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
    [plans],
  );

  // A new package (or freshly loaded plans) starts on that package's first plan.
  useEffect(() => {
    if (packagePlans.some((p) => String(p.id) === planId)) return;
    handlePlanChange(packagePlans[0] ? String(packagePlans[0].id) : "");
  }, [packagePlans, planId, handlePlanChange]);

  /* Preview of the registration-number blocks the backend lays out on
     creation: selected বিভাগ in catalogue order, each class a block of the
     plan's size, back to back from 1. */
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
        const row = { label: d.label, classCount, size, start: total ? cursor + 1 : null, end: total ? cursor + total : null };
        cursor += total;
        return row;
      });
  }, [plans, planId, divisionItems, divisions, allClasses, classes]);

  const selectedPlan = packagePlans.find((p) => String(p.id) === planId);
  // The plan price for the chosen number of days (as the backend works it
  // out); a negotiated discount is taken off it.
  const regularFee = selectedPlan ? Math.ceil((Number(selectedPlan.price ?? 0) * durationDays) / (selectedPlan.durationDays || 365)) : 0;
  const discount = Number(discountInput || 0);
  const termFee = Math.max(0, regularFee - discount);
  const amountsValid =
    Number.isInteger(discount) && discount >= 0 && discount <= regularFee &&
    (amountPaid === "" || (Number(amountPaid) >= 0 && Number(amountPaid) <= termFee));
  const selectedPlanName = selectedPlan ? (lang === "bn" ? selectedPlan.nameBn || selectedPlan.name : selectedPlan.name) : "";
  // Academic default users make no sense for a website-only tenant.
  const visibleDefaultUsers = websiteOnly ? defaultUsers.filter((u) => u.role === "muhtamim") : defaultUsers;
  // Edits made through the filtered list must keep the hidden rows intact.
  const setVisibleDefaultUsers: Dispatch<SetStateAction<DefaultUser[]>> = (action) =>
    setDefaultUsers((prev) => {
      if (!websiteOnly) return typeof action === "function" ? action(prev) : action;
      const visible = prev.filter((u) => u.role === "muhtamim");
      const next = typeof action === "function" ? action(visible) : action;
      return [...next, ...prev.filter((u) => u.role !== "muhtamim")];
    });

  /* ========================= Validation (per step) ========================= */
  const stepErrors = (key: StepKey) => {
    const e: Record<string, string> = {};
    if (key === "basic" && !form.name.trim()) e.name = t.errInstitutionName;
    if (key === "basic" && !form.loginCode.trim()) e.loginCode = t.errLoginCode;
    if (key === "basic" && codeAvailability === "taken") e.loginCode = t.loginCodeTaken;
    if (key === "basic" && codeAvailability === "invalid") e.loginCode = t.loginCodeInvalid;
    if (key === "plan" && !selectedPlan) e.plan = t.errPlanRequired;
    if (key === "plan" && (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650)) e.durationDays = t.errDuration;
    if (key === "plan" && !amountsValid)
      e.amounts = lang === "bn" ? "ছাড় পূর্ণ সংখ্যায় দিন, যা প্ল্যানের মূল্যের বেশি হবে না। জমাও মোট ফির বেশি হবে না।" : "Enter the discount as a whole number, at most the plan price. The amount paid cannot exceed the total fee.";
    if (key === "academic" && !websiteOnly) {
      if (divisionItems.length && !divisions.length) e.divisions = t.errDivisionsRequired;
      if (moduleItems.length && !modules.length) e.modules = t.errModulesRequired;
    }
    if (key === "login") {
      visibleDefaultUsers.forEach((u) => {
        if (!u.enabled) return;
        if (!u.name.trim()) e[u.role + "_name"] = t.errName;
        if (!u.email.trim()) e[u.role + "_email"] = t.errEmail;
        if (!u.password.trim()) e[u.role + "_password"] = t.errPassword;
        if (u.password.length < 6) e[u.role + "_password"] = t.errPasswordMin;
      });
    }
    return e;
  };

  /** Moves to `target`; going forward validates every step on the way and
   * stops at the first one with errors. */
  const goTo = (target: number) => {
    if (target < 0) return;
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

  /* ========================= Submit ========================= */
  const handleCreate = async () => {
    // Re-check every step: a step may have been skipped back over.
    const firstInvalid = steps.findIndex((key) => Object.keys(stepErrors(key)).length > 0);
    if (firstInvalid >= 0) {
      setErrors(stepErrors(steps[firstInvalid]));
      setStepIndex(firstInvalid);
      return;
    }

    const payload: CreateMadrasaPayload = {
      name: form.name,
      address: form.address,
      phone: form.phone,
      slug: form.loginCode.trim(),
      institution_type: institutionType,
      default_language: defaultLanguage || null,
      service_package: servicePackage,
      plan_id: Number(planId),
      student_limit: studentLimit,
      user_limit: userLimit,
      duration_days: durationDays,
      start_date: startDate,
      amount_paid: amountPaid === "" ? undefined : Number(amountPaid),
      discount_amount: discount > 0 ? discount : undefined,
      // WEBSITE_ONLY: the backend links no catalogue and forces the
      // dashboard/settings/website modules itself.
      divisions: websiteOnly ? [] : divisions.map(Number),
      classes: websiteOnly ? [] : classes.map(Number),
      books: websiteOnly ? [] : books.map(Number),
      modules: websiteOnly ? [] : modules.map(Number),
      default_users: visibleDefaultUsers
        .filter((u) => u.enabled)
        .map((u) => ({ role: u.role, name: u.name, email: u.email, password: u.password })),
    };

    const p = getText(madrasasProgressText);
    setSaving(true);
    try {
      const result = await progressTask.run(
        {
          title: p.createTitle,
          estimate: { msPerStep: 1300 },
          steps: [p.createStepValidate, p.createStepInstitution, p.createStepPlan, p.createStepSetup, p.createStepUsers],
        },
        () => createMadrasa(payload),
      );
      // Created from a lead: mark it converted. A failure here must never
      // block the success flow - it can still be linked from the lead later.
      const newMadrasaId = Number(result?.madrasa_id);
      if (fromLeadId && !sourceLead?.convertedMadrasa && Number.isInteger(newMadrasaId) && newMadrasaId > 0) {
        const leadNo = formatNumber(fromLeadId, lang);
        try {
          await adminApi.post(`/super/leads/${fromLeadId}/convert`, { madrasaId: newMadrasaId });
          show(lang === "bn" ? `লিড #${leadNo} গ্রাহক হিসেবে চিহ্নিত হয়েছে` : `Lead #${leadNo} marked as converted`, "success");
        } catch (convertErr) {
          logger.error("Lead convert failed:", convertErr);
          show(
            lang === "bn"
              ? `প্রতিষ্ঠান তৈরি হয়েছে, কিন্তু লিড #${leadNo} গ্রাহক হিসেবে চিহ্নিত করা যায়নি। লিড পেজ থেকে আপডেট করুন।`
              : `Institution created, but lead #${leadNo} could not be marked converted. Update it from the leads page.`,
            "info",
            { duration: 8000 },
          );
        }
      }
      // The list opens on page 1, where the new institution comes first.
      navigate("/madrasas");
    } catch (err) {
      logger.error("Create madrasa failed:", err);
      setSaving(false);
    }
  };

  // Enter in a field = Next (or Create on the last step).
  const onFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (isLast) handleCreate();
    else goTo(stepIndex + 1);
  };

  /* ========================= Labels ========================= */
  const stepLabel: Record<StepKey, string> = {
    package: t.stepPackage,
    basic: t.stepBasic,
    plan: t.stepPlan,
    academic: t.stepAcademic,
    login: t.stepLogin,
    summary: t.stepSummary,
  };
  const stepTitle: Record<StepKey, string> = {
    package: t.stepPackageTitle,
    basic: t.stepBasicTitle,
    plan: t.stepPlanTitle,
    academic: t.stepAcademicTitle,
    login: t.stepLoginTitle,
    summary: t.stepSummaryTitle,
  };
  const stepDesc: Record<StepKey, string> = {
    package: t.stepPackageDesc,
    basic: t.stepBasicDesc,
    plan: t.stepPlanDesc,
    academic: t.stepAcademicDesc,
    login: t.stepLoginDesc,
    summary: t.stepSummaryDesc,
  };
  const num = (n: number) => formatNumber(n, lang);
  const head = visibleDefaultUsers.find((u) => u.role === "muhtamim");
  const languageLabel = defaultLanguage
    ? LANGUAGE_LABELS[defaultLanguage]
    : t.typeDefault(LANGUAGE_LABELS[defaultLanguageForInstitution(institutionType)]);
  const blockingError = errors.plan || errors.durationDays || errors.amounts || errors.divisions || errors.modules;
  const counter = t.stepCounter(num(stepIndex + 1), num(steps.length));
  const StepIcon = STEP_ICONS[step];
  const editStep = (key: StepKey) => () => goTo(steps.indexOf(key));

  return (
    // lg+: the whole wizard fits one screen (viewport − 4rem topbar − 3.5rem
    // main padding); only the step body scrolls if a step is taller.
    <div className="mx-auto max-w-7xl lg:flex lg:h-[calc(100dvh-7.5rem)] lg:flex-col">
      {/* Phones/tablets: the usual page header. Desktop: title lives in the rail. */}
      <div className="lg:hidden">
        <SaPageHeader
          title={t.newInstitution}
          subtitle={t.wizardSubtitle}
          icon={Building2}
          actions={
            <Link
              to="/madrasas"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
              {c.cancel}
            </Link>
          }
        />
      </div>

      {fromLeadId && (
        <div
          role="status"
          className={`mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-2.5 text-sm lg:shrink-0 ${
            leadLoadFailed || sourceLead?.convertedMadrasa
              ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
              : "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200"
          }`}
        >
          <Megaphone size={16} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 flex-1">
            {lang === "bn" ? `লিড #${num(fromLeadId)} থেকে তৈরি হচ্ছে` : `Creating from lead #${fromLeadId}`}
            {sourceLead?.institution && (
              <>
                {" — "}
                <strong className="font-semibold">{sourceLead.institution}</strong>
              </>
            )}
            {leadLoadFailed && (lang === "bn" ? " (লিডের তথ্য লোড করা যায়নি)" : " (could not load the lead)")}
            {sourceLead?.convertedMadrasa &&
              (lang === "bn"
                ? ` · এই লিড আগেই "${sourceLead.convertedMadrasa.name}"-এ গ্রাহক হয়েছে`
                : ` · already converted to "${sourceLead.convertedMadrasa.name}"`)}
          </span>
          <Link
            to={`/leads?search=${encodeURIComponent(sourceLead?.phone || String(fromLeadId))}`}
            className="shrink-0 font-semibold underline-offset-4 hover:underline"
          >
            {lang === "bn" ? "লিডে ফিরে যান" : "Back to lead"}
          </Link>
        </div>
      )}

      <div ref={topRef} className="scroll-mt-4 lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[264px_minmax(0,1fr)] lg:gap-5">
        {/* ===== Side rail (lg+): title, steps, live preview ===== */}
        <aside className="hidden lg:flex lg:min-h-0 lg:flex-col lg:gap-3 lg:overflow-y-auto">
          <div className="flex items-start gap-3 px-1">
            <button
              type="button"
              onClick={() => (stepIndex > 0 ? goTo(stepIndex - 1) : navigate("/madrasas"))}
              aria-label={stepIndex > 0 ? t.back : c.cancel}
              title={stepIndex > 0 ? t.back : c.cancel}
              disabled={saving}
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-bold leading-tight text-slate-900 dark:text-slate-50">{t.newInstitution}</h1>
              <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{t.wizardSubtitle}</p>
            </div>
          </div>

          <nav aria-label={t.stepsLabel} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <ol>
              {steps.map((key, index) => {
                const done = index < stepIndex;
                const current = index === stepIndex;
                const last = index === steps.length - 1;
                return (
                  <li key={key} className="relative">
                    {!last && (
                      <span
                        aria-hidden="true"
                        className={`absolute start-[23.5px] top-[2.875rem] h-[calc(100%-2.25rem)] w-px ${done ? "bg-indigo-400" : "bg-slate-200 dark:bg-slate-700"}`}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => goTo(index)}
                      disabled={saving}
                      aria-current={current ? "step" : undefined}
                      className={`relative flex w-full items-start gap-3 rounded-xl px-2 py-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        current ? "bg-indigo-50 dark:bg-indigo-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                          current
                            ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                            : done
                              ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-200"
                              : "border border-slate-300 bg-white text-slate-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-400"
                        }`}
                      >
                        {done ? <Check size={15} strokeWidth={3} /> : num(index + 1)}
                      </span>
                      <span className="min-w-0 pt-0.5">
                        <span className={`block text-sm font-semibold ${current ? "text-indigo-700 dark:text-indigo-200" : "text-slate-800 dark:text-slate-200"}`}>
                          {stepLabel[key]}
                        </span>
                        <span className="mt-0.5 block text-xs leading-5 text-slate-500 dark:text-slate-400">{stepDesc[key]}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          {/* Live preview of what is being created. */}
          <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:to-slate-900 [@media(max-height:640px)]:hidden">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-700">
                <Building2 size={20} />
              </span>
              <div className="min-w-0">
                <p className={`truncate text-sm font-semibold ${form.name ? "text-slate-900 dark:text-slate-100" : "text-slate-400"}`}>
                  {form.name || t.namePlaceholder}
                </p>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">#{form.loginCode || "…"}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-3 dark:border-slate-800">
              <ServicePackageBadge value={servicePackage} />
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {INSTITUTION_TYPE_LABELS[institutionType][lang]}
              </span>
              {selectedPlan && (
                <span className="max-w-full truncate rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {selectedPlanName}
                </span>
              )}
            </div>
          </div>
        </aside>

        {/* ===== Main column ===== */}
        <div className="min-w-0 lg:flex lg:min-h-0 lg:flex-col">
          {/* Phones/tablets: progress strip instead of the rail. */}
          <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:hidden">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-semibold text-indigo-700 dark:text-indigo-300">{counter}</span>
              <span className="truncate text-slate-500 dark:text-slate-400">
                {steps[stepIndex + 1] ? `${t.next}: ${stepLabel[steps[stepIndex + 1]]}` : ""}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={t.stepsLabel}
              aria-valuemin={1}
              aria-valuemax={steps.length}
              aria-valuenow={stepIndex + 1}
              aria-valuetext={`${counter} · ${stepLabel[step]}`}
              className="mt-2 flex gap-1"
            >
              {steps.map((key, index) => (
                <span key={key} className={`h-1.5 flex-1 rounded-full transition-colors ${index <= stepIndex ? "bg-indigo-600" : "bg-slate-200 dark:bg-slate-700"}`} />
              ))}
            </div>
            {/* sm–lg: tappable chips fit; phones move with Back/Next and the review's Edit buttons. */}
            <ol aria-label={t.stepsLabel} className="mt-3 hidden flex-wrap gap-1.5 sm:flex">
              {steps.map((key, index) => {
                const done = index < stepIndex;
                const current = index === stepIndex;
                return (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => goTo(index)}
                      disabled={saving}
                      aria-current={current ? "step" : undefined}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        current
                          ? "bg-indigo-600 text-white"
                          : done
                            ? "bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300"
                            : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                      }`}
                    >
                      {done ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : <span aria-hidden="true">{num(index + 1)}</span>}
                      {stepLabel[key]}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          <form
            noValidate
            onSubmit={onFormSubmit}
            className="rounded-2xl border border-slate-200 bg-slate-50/60 shadow-sm dark:border-slate-800 dark:bg-slate-950/40 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col"
          >
            {/* Step header */}
            <div className="flex shrink-0 items-start gap-3 rounded-t-2xl border-b border-slate-200 bg-white px-4 py-4 dark:border-slate-800 dark:bg-slate-900 sm:gap-4 sm:px-6 sm:py-5">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md shadow-indigo-600/25 sm:h-11 sm:w-11">
                <StepIcon size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-indigo-600 dark:text-indigo-300">{counter}</p>
                <h2 className="mt-0.5 text-lg font-bold leading-snug text-slate-900 dark:text-slate-50 sm:text-xl">{stepTitle[step]}</h2>
                <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{stepDesc[step]}</p>
              </div>
              {step === "plan" && <ServicePackageBadge value={servicePackage} className="mt-1 shrink-0" />}
            </div>

            {/* Step body */}
            <div ref={bodyRef} className="space-y-5 p-4 sm:p-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
              {step === "package" && (
                <>
                  <ServicePackageSection value={servicePackage} onChange={setServicePackage} hideHeading />
                  <div className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/80 dark:bg-slate-900">
                    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">
                      <Globe2 size={18} />
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.websiteDemoTitle}</h4>
                      <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-400">{t.websiteDemoHint}</p>
                      <Link
                        to="/websites"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 underline-offset-4 hover:underline dark:text-indigo-300"
                      >
                        {t.websiteDemoSetup}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </>
              )}

              {step === "basic" && (
                <>
                  <BasicInfoSection
                    data={form}
                    errors={errors}
                    codeAvailability={codeAvailability}
                    onChange={(field, value) => setForm((prev) => ({ ...prev, [field]: value }))}
                  />
                  <FormGroup title={t.typeAndLanguage}>
                    <InstitutionSection
                      institutionType={institutionType}
                      defaultLanguage={defaultLanguage}
                      onTypeChange={handleTypeChange}
                      onLanguageChange={setDefaultLanguage}
                      // WEBSITE_ONLY: the type stays editable until the upgrade.
                      typeHint={websiteOnly ? sp.typeWebsiteHint : t.typeHint}
                      labelClassName={labelCls}
                      selectClassName={controlCls}
                    />
                  </FormGroup>
                </>
              )}

              {step === "plan" &&
                (plansLoading ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-busy="true">
                    {[0, 1].map((i) => (
                      <div key={i} className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900" />
                    ))}
                  </div>
                ) : (
                  <>
                  <PlanSection
                    plans={packagePlans}
                    servicePackage={servicePackage}
                    plan_id={planId}
                    student_limit={studentLimit}
                    duration_days={durationDays}
                    onDurationDaysChange={setDurationDays}
                    start_date={startDate}
                    onPlanChange={handlePlanChange}
                    onStartDateChange={setStartDate}
                    regBlockPreview={websiteOnly ? [] : regBlockPreview}
                  />
                  <div className="mt-4 max-w-md rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                    <label htmlFor="initial-discount" className="text-sm font-semibold text-slate-800 dark:text-slate-100">{lang === "bn" ? "ছাড় (৳), ঐচ্ছিক" : "Discount (৳), optional"}</label>
                    <input id="initial-discount" type="number" min="0" max={regularFee} step="1" value={discountInput} onChange={(e) => setDiscountInput(e.target.value)} placeholder="0" className="mt-2 h-10 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-sm dark:border-slate-600" />
                    <p className="mb-4 mt-1 text-xs text-slate-500">
                      {lang === "bn" ? `প্ল্যানের মূল্য ৳${num(regularFee)} · ছাড় ৳${num(discount)} · মোট ফি ৳${num(termFee)}` : `Plan price ৳${num(regularFee)} · Discount ৳${num(discount)} · Total fee ৳${num(termFee)}`}
                    </p>
                    <label htmlFor="initial-amount-paid" className="text-sm font-semibold text-slate-800 dark:text-slate-100">{lang === "bn" ? "এখন জমা (৳)" : "Paid now (৳)"}</label>
                    <input id="initial-amount-paid" type="number" min="0" max={termFee} value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)} placeholder={String(termFee)} className="mt-2 h-10 w-full rounded-lg border border-slate-300 bg-transparent px-3 text-sm dark:border-slate-600" />
                    <p className="mt-1 text-xs text-slate-500">{lang === "bn" ? `মোট ৳${num(termFee)} · বাকি ৳${num(amountPaid === "" ? 0 : Math.max(0, termFee - Number(amountPaid)))}` : `Total ৳${num(termFee)} · Due ৳${num(amountPaid === "" ? 0 : Math.max(0, termFee - Number(amountPaid)))}`}</p>
                  </div>
                  </>
                ))}

              {step === "academic" && !websiteOnly && (
                <>
                  <DivisionsSection items={divisionItems} divisions={divisions} setDivisions={setDivisions} />
                  {!divisionItems.length && allDivisionItems.length > 0 && (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                      {t.noDivisionsForType}
                    </p>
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
                  <p className="text-sm text-slate-500 dark:text-slate-400">{t.summaryHint}</p>

                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                    <SummaryCard title={t.sumInstitution} icon={Building2} onEdit={editStep("basic")} disabled={saving}>
                      <SummaryRow label={t.sumName}>{form.name || <Missing>{t.notGiven}</Missing>}</SummaryRow>
                      <SummaryRow label={t.loginCode}>
                        <span className="font-mono font-bold tracking-wider">{form.loginCode || t.loginCodeAuto}</span>
                      </SummaryRow>
                      <SummaryRow label={t.sumPhone}>{form.phone || <Missing>{t.notGiven}</Missing>}</SummaryRow>
                      <SummaryRow label={t.sumAddress}>{form.address || <Missing>{t.notGiven}</Missing>}</SummaryRow>
                      <SummaryRow label={t.institutionType}>{INSTITUTION_TYPE_LABELS[institutionType][lang]}</SummaryRow>
                      <SummaryRow label={t.defaultLanguage}>{languageLabel}</SummaryRow>
                    </SummaryCard>

                    <SummaryCard title={t.sumSubscription} icon={CreditCard} onEdit={editStep("plan")} disabled={saving}>
                      <SummaryRow label={sp.sectionTitle}>
                        <span className="inline-flex flex-wrap items-center gap-2">
                          {websiteOnly ? sp.websiteTitle : sp.fullTitle}
                          <ServicePackageBadge value={servicePackage} />
                        </span>
                      </SummaryRow>
                      <SummaryRow label={t.plan}>
                        {selectedPlan ? (
                          <>
                            {selectedPlanName} · <span className="tabular-nums">৳{num(regularFee)}</span>
                            {discount > 0 && <span className="tabular-nums"> · {lang === "bn" ? "ছাড়" : "Discount"} ৳{num(discount)} · {lang === "bn" ? "মোট ফি" : "Total fee"} ৳{num(termFee)}</span>}
                          </>
                        ) : (
                          <span className="text-rose-600 dark:text-rose-400">{t.errPlanRequired}</span>
                        )}
                      </SummaryRow>
                      <SummaryRow label={t.sumPlanStart}>
                        <span className="tabular-nums">{startDate}</span> · {num(durationDays)} {t.durationDays}
                      </SummaryRow>
                      {!websiteOnly && selectedPlan && <SummaryRow label={t.studentLimit}>{num(studentLimit)}</SummaryRow>}
                    </SummaryCard>

                    {!websiteOnly && (
                      <SummaryCard title={t.stepAcademic} icon={GraduationCap} onEdit={editStep("academic")} disabled={saving}>
                        <SummaryRow label={t.divisions}>
                          {divisionItems.filter((d) => divisions.includes(d.key)).map((d) => d.label).join(", ") || <Missing>{t.notGiven}</Missing>}
                        </SummaryRow>
                        <SummaryRow label={t.modules}>{t.countItems(num(modules.length))}</SummaryRow>
                      </SummaryCard>
                    )}

                    <SummaryCard title={t.sumHeadLogin} icon={KeyRound} onEdit={editStep("login")} disabled={saving}>
                      <SummaryRow label={t.name}>{head?.name || <Missing>{t.notGiven}</Missing>}</SummaryRow>
                      <SummaryRow label={t.email}>
                        <span className="break-all">{head?.email || <Missing>{t.notGiven}</Missing>}</span>
                      </SummaryRow>
                      <SummaryRow label={t.password}>{head?.password ? "••••••••" : <Missing>{t.notGiven}</Missing>}</SummaryRow>
                    </SummaryCard>
                  </div>
                </div>
              )}

              {blockingError && (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {blockingError}
                </p>
              )}
            </div>

            {/* Actions: sticky to the viewport bottom on phones, part of the card on desktop. */}
            <div className="sticky bottom-0 z-10 flex items-center gap-3 rounded-b-2xl border-t border-slate-200 bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur supports-[backdrop-filter]:bg-white/80 dark:border-slate-800 dark:bg-slate-900/95 sm:static sm:px-6 sm:py-4 sm:backdrop-blur-none lg:shrink-0">
              <span className="me-auto hidden text-xs text-slate-500 dark:text-slate-400 sm:block">{counter}</span>
              {stepIndex === 0 ? (
                <Button type="button" variant="secondary" className="min-h-11 flex-1 sm:flex-none" onClick={() => navigate("/madrasas")} disabled={saving}>
                  {c.cancel}
                </Button>
              ) : (
                <Button type="button" variant="secondary" className="min-h-11 flex-1 sm:flex-none" onClick={() => goTo(stepIndex - 1)} disabled={saving}>
                  <ChevronLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
                  {t.back}
                </Button>
              )}

              {isLast ? (
                // No plan of this package = nothing valid to create.
                <Button type="submit" className="min-h-11 flex-1 sm:min-w-40 sm:flex-none" disabled={saving || !selectedPlan}>
                  <Rocket size={16} aria-hidden="true" />
                  {saving ? t.creating : c.create}
                </Button>
              ) : (
                <Button
                  type="submit"
                  className="min-h-11 flex-1 sm:min-w-32 sm:flex-none"
                  disabled={saving || (step === "plan" && (plansLoading || !packagePlans.length))}
                >
                  {t.next}
                  <ChevronRight size={16} aria-hidden="true" className="rtl:rotate-180" />
                </Button>
              )}
            </div>
          </form>
        </div>
      </div>

      <ProgressOverlay {...progressTask.overlayProps} />
    </div>
  );
}

function SummaryCard({
  title,
  icon: Icon,
  onEdit,
  disabled,
  children,
}: {
  title: string;
  icon: LucideIcon;
  onEdit?: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const c = useText(commonText);
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700/80 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
        <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Icon size={16} aria-hidden="true" className="shrink-0 text-indigo-500" />
          <span className="truncate">{title}</span>
        </h3>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            disabled={disabled}
            className="-me-2 inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
          >
            <Pencil size={13} aria-hidden="true" />
            {c.edit}
          </button>
        )}
      </div>
      <dl className="divide-y divide-slate-100 text-sm dark:divide-slate-800">{children}</dl>
    </section>
  );
}

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-0.5 px-4 py-2.5 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3">
      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400 sm:pt-0.5">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-slate-800 dark:text-slate-100">{children}</dd>
    </div>
  );
}

function Missing({ children }: { children: ReactNode }) {
  return <span className="font-normal italic text-slate-400 dark:text-slate-500">{children}</span>;
}
