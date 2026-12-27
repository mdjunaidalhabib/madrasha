import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

const InlineSectionContext = createContext(false);
import { Link } from "react-router-dom";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { commonText, formatDate, formatNumber, getLang, useText, type InstitutionType } from "@madrasha/shared-ui/src/i18n";
import adminApi, { cachedGet } from "../../../services/adminApi";
import { getMadrasa, normalizeServicePackage, type ServicePackage } from "../../../services/superAdminApi";
import ServicePackageSection, {
  WebsiteOnlySetupSummary,
} from "../../../components/super-admin/create-madrasa/ServicePackageSection";
import { plansForPackage, servicePackageText } from "../../../components/super-admin/servicePackage.text";
import DivisionsSection from "../../../components/super-admin/create-madrasa/DivisionsSection";
import ToggleSection from "../../../components/super-admin/create-madrasa/ToggleSection";
import MadrasaUsersSection from "../../../components/super-admin/create-madrasa/MadrasaUsersSection";
import InstitutionSection, {
  normalizeDefaultLanguage,
  type DefaultLanguageValue,
} from "../../../components/super-admin/create-madrasa/InstitutionSection";
import { createMadrasaText } from "../../../components/super-admin/create-madrasa/createMadrasa.text";
import { planToolsText } from "../subscriptions/plan-tools.text";
import { Building2, X, Globe2, Settings2, CreditCard, Save, Package, Undo2, AlertTriangle, ArrowUpCircle, ArrowRight } from "lucide-react";
import { madrasasText } from "./madrasas.text";
import type { Madrasa, Plan } from "./madrasa.types";
import { groupPlans, planGroupName } from "@madrasha/shared-ui/src/components/plans/planGroups";

/** yyyy-mm-dd for a <input type="date">, defaulting to today when the
 * madrasa has no subscription yet (e.g. plan not assigned). */
function toDateInputValue(value?: string | null) {
  const date = value ? new Date(value) : new Date();
  const base = Number.isNaN(date.getTime()) ? new Date() : date;
  return base.toISOString().slice(0, 10);
}

const DAY = 86_400_000;
const MAX_TERM_DAYS = 3650;
/** Days after which a renewal starts today instead of after the old term (backend RENEWAL_GRACE_DAYS). */
const RENEWAL_GRACE_DAYS = 60;
const addDays = (day: string, days: number) => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);

/** The saved term as the form edits it: start day + number of days. */
function savedTerm(madrasa: Madrasa) {
  const start = toDateInputValue(madrasa.start_date);
  const days =
    madrasa.start_date && madrasa.end_date
      ? String(Math.round((Date.parse(toDateInputValue(madrasa.end_date)) - Date.parse(start)) / DAY) + 1)
      : "";
  return { start_date: start, term_days: days };
}

/** Which part of the institution the modal edits; omitted = everything. */
export type EditSection = "package" | "basic" | "plan" | "website" | "setup" | "users";

export default function EditMadrasaModal({
  section,
  inline = false,
  madrasa,
  plans,
  busy,
  onClose,
  onSubmit,
}: {
  section?: EditSection;
  /** Render in place of a page card (no overlay) - the read/edit card flow. */
  inline?: boolean;
  madrasa: Madrasa;
  plans: Plan[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: Partial<Madrasa> & Record<string, unknown>) => Promise<void>;
}) {
  const t = useText(madrasasText);
  const tc = useText(createMadrasaText);
  const pt = useText(planToolsText);
  const c = useText(commonText);
  const sp = useText(servicePackageText);

  // Saved package (detail endpoint wins over the list row) vs the one being edited.
  const [savedPackage, setSavedPackage] = useState<ServicePackage>(normalizeServicePackage(madrasa.service_package));
  const [servicePackage, setServicePackage] = useState<ServicePackage>(savedPackage);
  const websiteOnly = servicePackage === "WEBSITE_ONLY";
  const upgrading = savedPackage === "WEBSITE_ONLY" && servicePackage === "FULL";
  const downgrading = savedPackage === "FULL" && servicePackage === "WEBSITE_ONLY";

  const show = (k: EditSection) => !section || section === k;

  // Institution type + raw default-language override (detail endpoint; "" = type default).
  const [institutionType, setInstitutionType] = useState<InstitutionType>(madrasa.institution_type ?? "MADRASA");
  const [defaultLanguage, setDefaultLanguage] = useState<DefaultLanguageValue>("");

  const [form, setForm] = useState({
    name: madrasa.name || "",
    slug: madrasa.slug || "",
    address: madrasa.address || "",
    phone: madrasa.phone || "",
    student_limit: Number(madrasa.student_limit || 0),
    user_limit: Number(madrasa.user_limit || 0),
    is_active: Number(madrasa.is_active || 0),
    website_status: madrasa.website_status || "active",
    plan_id: madrasa.plan_id ? String(madrasa.plan_id) : "",
    ...savedTerm(madrasa),
    discount: madrasa.term_discount ? String(madrasa.term_discount) : "",
    paid_now: "",
  });

  const update = (key: keyof typeof form, value: string | number) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const [codeAvailability, setCodeAvailability] = useState<"idle" | "checking" | "available" | "taken" | "invalid">("idle");
  const codeCheckRequest = useRef(0);
  useEffect(() => {
    const code = String(form.slug || "").trim();
    const requestId = ++codeCheckRequest.current;
    if (!code) {
      setCodeAvailability("idle");
      return;
    }
    setCodeAvailability("checking");
    const timer = window.setTimeout(() => {
      adminApi.get("/super/madrasas/check-code", { params: { code, excludeId: madrasa.id } })
        .then((res) => {
          if (requestId !== codeCheckRequest.current) return;
          const result = res.data?.data;
          setCodeAvailability(!result?.valid ? "invalid" : result.available ? "available" : "taken");
        })
        .catch(() => {
          if (requestId === codeCheckRequest.current) setCodeAvailability("idle");
        });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [form.slug, madrasa.id]);

  // প্ল্যান বাছলে সেই প্ল্যানের নিজের student/user limit দিয়ে ফিল্ড সাথে সাথে
  // ওভাররাইট হবে (Create Madrasa-র handlePlanChange-এর সাথে consistent) - এতে
  // সেভ করার আগেই সুপার অ্যাডমিন আসল ভ্যালু দেখতে পান, ব্যাকএন্ড এমনিতেও প্ল্যান
  // পাঠানো হলে limit ওভাররাইট করে দেয় (updateMadrasaLimitsOnTx)। "No change"
  // বাছলে আগের/ম্যানুয়াল ভ্যালুই থাকে, editable থাকে।
  const handlePlanChange = (id: string) => {
    setForm((prev) => {
      // A new plan starts without a discount; the current one shows its own.
      const isCurrent = !id || id === String(madrasa.plan_id ?? "");
      prev = { ...prev, discount: isCurrent && madrasa.term_discount ? String(madrasa.term_discount) : "", paid_now: "" };
      if (!id) return { ...prev, ...savedTerm(madrasa), plan_id: id };
      const plan = plans.find((p) => String(p.id) === id);
      // The current plan again: its own saved term.
      const samePlan = id === String(madrasa.plan_id ?? "");
      let term = samePlan ? savedTerm(madrasa) : { start_date: prev.start_date, term_days: prev.term_days };
      if (!plan) return { ...prev, ...term, plan_id: id };
      if (!samePlan) {
        // A new plan starts where the backend would start it: right after the
        // current term, or today for a package switch / a long expired term.
        const today = toDateInputValue();
        const end = madrasa.end_date ? toDateInputValue(madrasa.end_date) : "";
        const continues = end && (plan.servicePackage ?? "FULL") === savedPackage && addDays(end, RENEWAL_GRACE_DAYS) >= today;
        term = { start_date: continues ? addDays(end, 1) : today, term_days: String(plan.durationDays || 365) };
      }
      return {
        ...prev,
        ...term,
        plan_id: id,
        student_limit: plan.studentLimit,
        user_limit: Number(plan.userLimit ?? 0),
      };
    });
  };

  // Only the plans of the package being edited are offered; a package switch
  // (upgrade/downgrade) needs a plan of the new package in the same save.
  const packagePlans = useMemo(() => plansForPackage(plans, servicePackage), [plans, servicePackage]);
  const switchingPackage = upgrading || downgrading;
  const switchPlanMissing = switchingPackage && !packagePlans.some((p) => String(p.id) === form.plan_id);
  // The type only shapes a WEBSITE_ONLY site's wording, so it stays editable
  // while the saved package is WEBSITE_ONLY - including the upgrading save,
  // whose academic catalogue then follows the new type. FULL: locked.
  const typeEditable = savedPackage === "WEBSITE_ONLY";

  /* =========================
  System Setup (same fields as Create Madrasa)
  ========================= */
  type Item = { key: string; label: string };
  type DivisionItem = Item & { institutionType: InstitutionType };

  const [allDivisionItems, setAllDivisionItems] = useState<DivisionItem[]>([]);
  const [moduleItems, setModuleItems] = useState<Item[]>([]);
  const [allClasses, setAllClasses] = useState<any[]>([]);
  const [allBooks, setAllBooks] = useState<any[]>([]);

  const [divisions, setDivisions] = useState<string[]>([]);
  const [modules, setModules] = useState<string[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [books, setBooks] = useState<string[]>([]);

  const [loadingSetup, setLoadingSetup] = useState(true);
  const [setupError, setSetupError] = useState(false);

  // Load master data + this madrasa's currently active divisions/modules
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoadingSetup(true);
      setSetupError(false);
      try {
        const [divRes, modRes, classRes, bookRes, detailRes] = await Promise.all([
          cachedGet("/super/divisions"),
          cachedGet("/super/modules"),
          cachedGet("/super/classes"),
          cachedGet("/super/books"),
          getMadrasa(madrasa.id),
        ]);

        if (cancelled) return;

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

        const detail = detailRes?.data || {};
        const detailType: InstitutionType = detail.institution_type || madrasa.institution_type || "MADRASA";
        setInstitutionType(detailType);
        setDefaultLanguage(normalizeDefaultLanguage(detailType, detail.default_language || ""));
        setDivisions((detail.divisions || []).map((id: number) => String(id)));
        setModules((detail.modules || []).map((id: number) => String(id)));
        const detailPackage = normalizeServicePackage(detail.service_package ?? madrasa.service_package);
        setSavedPackage(detailPackage);
        setServicePackage(detailPackage);
      } catch (err) {
        if (!cancelled) setSetupError(true);
        logger.error("Failed to load madrasa setup data:", err);
      } finally {
        if (!cancelled) setLoadingSetup(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [madrasa.id]);

  // Only the catalogue divisions of the selected institution type are offered.
  const divisionItems = useMemo<Item[]>(
    () => allDivisionItems.filter((d) => d.institutionType === institutionType),
    [allDivisionItems, institutionType],
  );

  const applyPackage = (pkg: ServicePackage) => {
    setServicePackage(pkg);
    // A switch starts on the new package's first plan (changeable in the
    // upgrade/downgrade panel) - the old package's plan can't be kept.
    const first = plansForPackage(plans, pkg)[0];
    handlePlanChange(first ? String(first.id) : "");
    // Upgrading a website-only tenant: start from the whole catalogue of its
    // type when nothing of that type is linked yet, and every module (only the
    // 3 website modules were on) - same defaults as Create; still editable below.
    if (pkg === "FULL" && savedPackage === "WEBSITE_ONLY") {
      setDivisions((prev) => {
        const ofType = prev.filter((key) => divisionItems.some((d) => d.key === key));
        return ofType.length ? ofType : divisionItems.map((d) => d.key);
      });
      setModules(moduleItems.map((m) => m.key));
    }
  };

  /** Back to the saved package: its own plan and limits again. */
  const revertPackage = () => {
    setServicePackage(savedPackage);
    setForm((prev) => ({
      ...prev,
      plan_id: madrasa.plan_id ? String(madrasa.plan_id) : "",
      student_limit: Number(madrasa.student_limit || 0),
      user_limit: Number(madrasa.user_limit || 0),
      ...savedTerm(madrasa),
    }));
  };

  // Only reachable while the saved package is WEBSITE_ONLY (typeEditable).
  const handleTypeChange = (type: InstitutionType) => {
    setInstitutionType(type);
    setDefaultLanguage((prev) => normalizeDefaultLanguage(type, prev));
    // The division list follows the type (used by an upgrade).
    setDivisions(allDivisionItems.filter((d) => d.institutionType === type).map((d) => d.key));
  };

  const handlePackageChange = (pkg: ServicePackage) => {
    // Going back to the saved package needs no confirmation.
    if (pkg === savedPackage) {
      revertPackage();
      return;
    }
    const upgrade = pkg === "FULL";
    useConfirmStore.getState().show({
      title: upgrade ? sp.upgradeTitle : sp.downgradeTitle,
      message: upgrade ? sp.upgradeMessage : sp.downgradeMessage,
      confirmText: upgrade ? sp.upgradeConfirm : sp.downgradeConfirm,
      danger: !upgrade,
      onConfirm: () => applyPackage(pkg),
    });
  };

  // The term is start day + number of days; the end date is only shown. A new
  // plan is a purchase whose term then follows the same two fields.
  const initialTerm = savedTerm(madrasa);
  const newPlan = form.plan_id !== String(madrasa.plan_id ?? "");
  const termChanged =
    show("plan") &&
    !!form.plan_id &&
    (newPlan || form.start_date !== initialTerm.start_date || form.term_days !== initialTerm.term_days);
  const termDays = Number(form.term_days);
  const termValid = !!form.start_date && Number.isInteger(termDays) && termDays >= 1 && termDays <= MAX_TERM_DAYS;
  const termInvalid = termChanged && !termValid;
  const termEnd = termValid ? addDays(form.start_date, termDays - 1) : "";
  const termPast = termChanged && termValid && termEnd < toDateInputValue();

  // Discount: the plan price stays, the term's total is what is left of it.
  const wholeAmount = (v: string) => /^\d{1,8}$/.test(v.trim());
  const money = (v: number) => `৳${formatNumber(v, getLang())}`;
  const feePlan = plans.find((p) => String(p.id) === form.plan_id);
  const renews = !!madrasa.plan_id && (feePlan?.servicePackage ?? "FULL") === savedPackage;
  const planFee = newPlan
    ? feePlan
      ? Number((renews ? feePlan.renewalPrice : null) ?? feePlan.price ?? 0)
      : null
    : madrasa.term_base_fee ?? null;
  const discountText = String(form.discount).trim();
  const editsFee = show("plan") && !!form.plan_id;
  const discountChanged = editsFee && Number(discountText || 0) !== (newPlan ? 0 : madrasa.term_discount ?? 0);
  const maxDiscount = Math.max(0, (planFee ?? 0) - (newPlan ? 0 : Number(madrasa.term_paid ?? 0)));
  const discountError = !discountChanged
    ? ""
    : discountText && !wholeAmount(discountText)
      ? t.discountInvalid
      : Number(discountText || 0) > maxDiscount
        ? t.discountTooBig(money(maxDiscount))
        : "";
  const discountValue = discountError ? 0 : Number(discountText || 0);
  // Untouched, the current term keeps the total it was saved with.
  const netFee = !newPlan && !discountChanged ? madrasa.term_fee ?? planFee : planFee == null ? null : planFee - discountValue;
  const paidText = String(form.paid_now).trim();
  const paidNow = editsFee && newPlan && paidText !== "";
  const paidError =
    paidNow && (!wholeAmount(paidText) || Number(paidText) > (netFee ?? Infinity));

  const upgradeIncomplete = upgrading && (!divisions.length || !modules.length);

  const editLabelClass = "mb-1 block text-sm font-semibold dark:text-slate-200";
  const editFieldClass = "w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
  // FULL: read-only (grading, language, session and the academic catalogue
  // all depend on the type; the backend rejects a change too).
  const institutionSection = (
    <InstitutionSection
      institutionType={institutionType}
      defaultLanguage={defaultLanguage}
      onTypeChange={typeEditable ? handleTypeChange : undefined}
      onLanguageChange={setDefaultLanguage}
      typeHint={typeEditable ? (upgrading ? sp.upgradeTypeWarning : sp.typeWebsiteHint) : sp.typeFullHint}
      labelClassName={editLabelClass}
      selectClassName={editFieldClass}
    />
  );
  const planName = (p: Plan) => (getLang() === "bn" ? p.nameBn || p.name : p.name);

  // Classes are hidden from the UI (same as Create) — auto-select ALL
  // classes under the selected divisions.
  useEffect(() => {
    if (!divisions.length) {
      setClasses([]);
      return;
    }
    const validKeys = allClasses
      .filter((c) => divisions.includes(String(c.division_id)))
      .map((c) => String(c.id));
    setClasses(validKeys);
  }, [divisions, allClasses]);

  // Books are hidden too — auto-select ALL books under the auto-selected classes.
  useEffect(() => {
    if (!classes.length) {
      setBooks([]);
      return;
    }
    const validKeys = allBooks
      .filter((b) => classes.includes(String(b.class_id)))
      .map((b) => String(b.id));
    setBooks(validKeys);
  }, [classes, allBooks]);

  // A package upgrade also needs its divisions/modules, so the setup block
  // follows the package editor while upgrading.
  const showSetup = show("setup") || (section === "package" && upgrading);
  const sectionTitles: Record<EditSection, string> = {
    package: sp.sectionTitle,
    basic: t.basicSection,
    plan: t.planSection,
    website: t.webSection,
    setup: t.academicSection,
    users: t.usersSection,
  };
  /** Only the edited section's own fields; the full modal sends all of them. */
  const buildPayload = (): Partial<Madrasa> & Record<string, unknown> => {
    // The backend clears address/phone when they are missing, so the saved
    // values always go along unless this section edits them.
    const payload: Record<string, unknown> = { address: madrasa.address || "", phone: madrasa.phone || "" };
    if (show("basic")) {
      Object.assign(payload, { name: form.name, slug: form.slug, address: form.address, phone: form.phone });
    }
    // The upgrade panel shows the type/language pickers too.
    if (show("basic") || (show("package") && upgrading)) {
      payload.default_language = defaultLanguage || null;
      // Only a WEBSITE_ONLY institution (or its upgrading save) may change type.
      if (typeEditable) payload.institution_type = institutionType;
    }
    if (show("plan") || (show("package") && switchingPackage)) {
      payload.student_limit = form.student_limit;
      payload.user_limit = form.user_limit;
      // A package switch always carries the new package's plan (the backend
      // requires it); otherwise only a changed plan is sent.
      if (form.plan_id && (switchingPackage || form.plan_id !== String(madrasa.plan_id ?? ""))) {
        payload.plan_id = Number(form.plan_id);
      }
      if (form.plan_id) payload.start_date = form.start_date;
      if (discountChanged) payload.discount_amount = Number(discountText || 0);
      if (paidNow) payload.amount_paid = Number(paidText);
      if (termChanged) payload.subscription_term = { start_date: form.start_date, days: termDays };
    }
    if (show("plan")) payload.is_active = form.is_active;
    // Domains are saved on the domain settings page only.
    if (show("website")) payload.website_status = form.website_status;
    if (show("package")) payload.service_package = servicePackage;
    // WEBSITE_ONLY: leave the academic links untouched - the backend forces the
    // website modules, and an upgrade later sends the real selection.
    if (showSetup && !websiteOnly) {
      Object.assign(payload, {
        divisions: divisions.map(Number),
        modules: modules.map(Number),
        classes: classes.map(Number),
        books: books.map(Number),
      });
    }
    return payload as Partial<Madrasa> & Record<string, unknown>;
  };
  // Users save themselves inside MadrasaUsersSection - no form Save there.
  const usersOnly = section === "users";

  return (
    <InlineSectionContext.Provider value={inline && !!section}>
    <div className={inline ? "min-w-0" : "fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2 backdrop-blur-sm sm:p-5"}>
      <div
        role={inline ? "region" : "dialog"}
        aria-modal={inline ? undefined : true}
        aria-labelledby="institution-edit-title"
        className={
          inline
            ? "flex h-full flex-col overflow-hidden rounded-xl border border-teal-300 bg-white shadow-sm ring-4 ring-teal-500/10 dark:border-teal-800 dark:bg-slate-900"
            : "institution-edit-dialog flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-slate-900"
        }
      >
        {inline ? (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
            <h2 id="institution-edit-title" className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-teal-500" />
              <span className="truncate">{section ? t.editSectionTitle(sectionTitles[section]) : t.editTitle}</span>
            </h2>
            <button type="button" onClick={onClose} disabled={busy} aria-label={c.cancel} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"><X size={17} /></button>
          </div>
        ) : (
        <div className="institution-edit-header flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 p-5 dark:border-slate-800 sm:px-7">
          <div className="flex min-w-0 items-start gap-3">
            <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300"><Building2 size={24} /></span>
            <div className="min-w-0">
              <h2 id="institution-edit-title" className="text-xl font-bold text-slate-900 dark:text-slate-100">{section ? t.editSectionTitle(sectionTitles[section]) : t.editTitle}</h2>
              <p className="mt-1 break-words text-sm text-slate-500 dark:text-slate-400">#{madrasa.madrasa_no ?? madrasa.id} · {madrasa.name}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label={c.cancel} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"><X size={21} /></button>
        </div>
        )}
        <div className={inline ? "institution-edit-inline flex-1 p-4" : "institution-edit-body min-h-0 flex-1 overflow-y-auto bg-slate-50 p-4 dark:bg-slate-950/40 sm:p-6"}>
        {setupError && <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">{t.setupFailed}</p>}
        {show("package") && <div className="institution-edit-section mb-5 space-y-4">
          <EditSectionHeading icon={<Package size={19} />} title={sp.sectionTitle} hint={sp.sectionHint} />
          <ServicePackageSection
            hideHeading
            value={servicePackage}
            current={savedPackage}
            disabled={loadingSetup || setupError}
            onChange={handlePackageChange}
          />
          {(upgrading || downgrading) && (
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-sm ${
                upgrading
                  ? "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200"
                  : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
              }`}
            >
              <span className="flex min-w-0 items-start gap-2">
                {upgrading ? (
                  <ArrowUpCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                )}
                {upgrading ? sp.pendingUpgrade : sp.pendingDowngrade}
              </span>
              <button
                type="button"
                onClick={revertPackage}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
              >
                <Undo2 size={15} aria-hidden="true" />
                {sp.undoChange}
              </button>
            </div>
          )}
          {switchingPackage && (
            // Everything the switch needs in one place: the new type (upgrade
            // only), a plan of the new package; divisions/modules follow below.
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
              <h4 className="font-semibold text-slate-800 dark:text-slate-100">{sp.upgradeSetupTitle}</h4>
              {upgrading && institutionSection}
              <div>
                <label htmlFor="switch-plan" className={editLabelClass}>
                  {upgrading ? sp.upgradePlanLabel : sp.downgradePlanLabel}
                </label>
                {packagePlans.length ? (
                  <select
                    id="switch-plan"
                    className={editFieldClass}
                    value={packagePlans.some((p) => String(p.id) === form.plan_id) ? form.plan_id : ""}
                    onChange={(e) => handlePlanChange(e.target.value)}
                  >
                    <option value="" disabled>{sp.selectPlan}</option>
                    {/* 50-student step plans, listed under their group. */}
                    {groupPlans(packagePlans).map(({ group, plans: groupItems }) => {
                      const options = groupItems.map((p) => (
                        <option key={p.id} value={String(p.id)}>
                          {planName(p)} · ৳{formatNumber(Number(p.price ?? 0), getLang())}
                        </option>
                      ));
                      return group ? (
                        <optgroup key={group.id} label={planGroupName(group, getLang())}>
                          {options}
                        </optgroup>
                      ) : (
                        options
                      );
                    })}
                  </select>
                ) : (
                  <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    {sp.noPlanForPackage}{" "}
                    <Link to="/plans" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4">
                      {sp.goToPlans}
                    </Link>
                  </p>
                )}
                {switchPlanMissing && packagePlans.length > 0 && (
                  <p role="alert" className="mt-1 text-sm font-medium text-rose-600 dark:text-rose-400">
                    {upgrading ? sp.upgradeNeedsPlan : sp.downgradeNeedsPlan}
                  </p>
                )}
              </div>
              {upgrading && (
                <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  {sp.upgradeTypeWarning}
                </p>
              )}
            </div>
          )}
        </div>}
        {(show("basic") || show("plan") || show("website")) && <div className="institution-edit-section grid gap-5 md:grid-cols-2">
          {show("basic") && <>
          <EditSectionHeading icon={<Building2 size={19} />} title={t.basicSection} hint={t.basicHint} />
          <div>
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">{t.name}</label>
            <input
              className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">{t.slug}</label>
            <input
              className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              value={form.slug}
              // The slug is the login code: keep it in the exact form login
              // looks it up in (lowercase a-z, 0-9, "-").
              onChange={(e) => update("slug", e.target.value.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, ""))}
              autoCapitalize="off"
              spellCheck={false}
            />
            {codeAvailability !== "idle" && <p aria-live="polite" className={`mt-1.5 text-xs font-medium ${codeAvailability === "taken" || codeAvailability === "invalid" ? "text-rose-600 dark:text-rose-400" : codeAvailability === "available" ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500 dark:text-slate-400"}`}>
              {codeAvailability === "taken" ? tc.loginCodeTaken : codeAvailability === "invalid" ? tc.loginCodeInvalid : codeAvailability === "available" ? tc.loginCodeAvailable : tc.loginCodeChecking}
            </p>}
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">{t.address}</label>
            <input
              className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              value={form.address || ""}
              onChange={(e) => update("address", e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">{t.phone}</label>
            <input
              className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              value={form.phone || ""}
              onChange={(e) => update("phone", e.target.value)}
            />
          </div>
          {/* While upgrading, the type picker lives in the upgrade panel above. */}
          {!upgrading && <div className="md:col-span-2">{institutionSection}</div>}
          </>}
          {show("plan") && <>
          <EditSectionHeading icon={<CreditCard size={19} />} title={t.planSection} hint={t.planHint} divider={!section} />
          <div className={`grid grid-cols-1 gap-4 md:col-span-2 ${websiteOnly ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
            {/* A package switch picks its plan in the panel above. */}
            {!switchingPackage && (
              <div>
                <label htmlFor="edit-plan" className={editLabelClass}>{t.plan}</label>
                <select
                  id="edit-plan"
                  className={editFieldClass}
                  value={form.plan_id}
                  onChange={(e) => handlePlanChange(e.target.value)}
                >
                  <option value="">{t.noChange}</option>
                  {/* An older plan of the other package stays visible as the current one. */}
                  {madrasa.plan_id && !packagePlans.some((p) => p.id === madrasa.plan_id) && (
                    <option value={String(madrasa.plan_id)}>{madrasa.plan_name || `#${madrasa.plan_id}`}</option>
                  )}
                  {packagePlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {planName(p)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {websiteOnly ? (
              <p className="self-end rounded-lg bg-cyan-50 p-3 text-xs text-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-200">{sp.websitePlanNoLimits}</p>
            ) : (
              <>
                <div>
                  <label className={editLabelClass}>{t.studentLimit}</label>
                  <input
                    type="number"
                    disabled={!!form.plan_id}
                    className="w-full rounded border px-3 py-2 disabled:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-800/60"
                    value={form.student_limit}
                    onChange={(e) => update("student_limit", Number(e.target.value))}
                  />
                </div>
                <p className="self-end rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{pt.unlimited}</p>
              </>
            )}
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">
              {t.planStartDate}
            </label>
            <input
              type="date"
              className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              value={form.start_date}
              disabled={!form.plan_id}
              onChange={(e) => update("start_date", e.target.value)}
            />
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              {!form.plan_id ? t.startDateHint : newPlan ? t.termNewPlanHint : t.termHint}
            </p>
          </div>
          <div>
            <label htmlFor="edit-term-days" className={editLabelClass}>{t.termDaysLabel}</label>
            <input
              id="edit-term-days"
              type="number"
              min={1}
              max={MAX_TERM_DAYS}
              step={1}
              className={editFieldClass}
              value={form.term_days}
              disabled={!form.plan_id}
              aria-invalid={termInvalid || undefined}
              onChange={(e) => update("term_days", e.target.value)}
            />
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {[30, 180, 365].map((days) => (
                <button
                  key={days}
                  type="button"
                  disabled={!form.plan_id}
                  onClick={() => update("term_days", String(days))}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {t.daysCount(formatNumber(days, getLang()))}
                </button>
              ))}
            </div>
            {termEnd && form.plan_id && (
              <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                {t.termEndsOn(formatDate(termEnd, getLang(), { day: "numeric", month: "short", year: "numeric" }))}
              </p>
            )}
            {termInvalid && <p role="alert" className="mt-1 text-sm font-medium text-rose-600 dark:text-rose-400">{t.termInvalid}</p>}
            {termPast && <p role="status" className="mt-1 text-sm font-medium text-amber-700 dark:text-amber-300">{t.termPastWarning}</p>}
          </div>
          {form.plan_id && (
            <div>
              <label htmlFor="edit-discount" className={editLabelClass}>{t.discountInput}</label>
              <input
                id="edit-discount"
                type="number"
                min={0}
                max={maxDiscount}
                step={1}
                className={editFieldClass}
                value={form.discount}
                placeholder="0"
                aria-invalid={!!discountError || undefined}
                onChange={(e) => update("discount", e.target.value)}
              />
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">{t.discountHint}</p>
              {discountError && <p role="alert" className="mt-1 text-sm font-medium text-rose-600 dark:text-rose-400">{discountError}</p>}
              {planFee != null && netFee != null && (
                <dl className="mt-2 space-y-1 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
                  <div className="flex justify-between gap-3"><dt>{t.planFee}</dt><dd className="font-semibold tabular-nums">{money(planFee)}</dd></div>
                  <div className="flex justify-between gap-3"><dt>{t.discount}</dt><dd className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">− {money(discountValue)}</dd></div>
                  <div className="flex justify-between gap-3 border-t border-slate-200 pt-1 dark:border-slate-700"><dt>{t.netFee}</dt><dd className="font-bold tabular-nums">{money(netFee)}</dd></div>
                </dl>
              )}
            </div>
          )}
          {form.plan_id && newPlan && (
            <div>
              <label htmlFor="edit-paid-now" className={editLabelClass}>{t.paidNow}</label>
              <input
                id="edit-paid-now"
                type="number"
                min={0}
                step={1}
                className={editFieldClass}
                value={form.paid_now}
                aria-invalid={paidError || undefined}
                onChange={(e) => update("paid_now", e.target.value)}
              />
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">{t.paidNowHint}</p>
              {paidError && <p role="alert" className="mt-1 text-sm font-medium text-rose-600 dark:text-rose-400">{t.paidNowInvalid}</p>}
            </div>
          )}
          <div>
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">{t.institutionStatus}</label>
            <select
              className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              value={form.is_active}
              onChange={(e) => update("is_active", Number(e.target.value))}
            >
              <option value={1}>{c.active}</option>
              <option value={0}>{c.inactive}</option>
            </select>
          </div>
          </>}
          {show("website") && <>
          <EditSectionHeading icon={<Globe2 size={19} />} title={t.webSection} hint={t.webHint} divider={!section} />
          <div>
            <label className="mb-1 block text-sm font-semibold dark:text-slate-200">{t.websiteStatus}</label>
            <select
              className="w-full rounded border px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              value={form.website_status}
              onChange={(e) => update("website_status", e.target.value)}
            >
              <option value="active">{t.websiteActive}</option>
              <option value="limited">{t.websiteLimited}</option>
              <option value="disabled">{t.websiteDisabled}</option>
            </select>
          </div>
          {/* Domains have their own page (DNS -> Coolify -> SSL verify flow +
              domain add-on billing); this form never saves them. */}
          <Link
            to={`/madrasas/${madrasa.id}/domain`}
            className="flex items-center justify-between gap-3 self-end rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-semibold text-teal-800 transition hover:bg-teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200"
          >
            <span className="flex items-center gap-2"><Globe2 size={17} aria-hidden="true" />{t.openDomainSettings}</span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
          </>}
        </div>}

        {/* System Setup — same as Create Madrasa (Classes/Books stay hidden and auto-derive) */}
        {(showSetup || show("users")) && <div className={`institution-edit-section space-y-4 ${section ? "" : "mt-5"}`}>
          {showSetup && <EditSectionHeading icon={<Settings2 size={19} />} title={section ? t.academicSection : t.setupSection} hint={t.setupHint} />}
          {loadingSetup ? (
            <p className="text-sm text-gray-500 dark:text-slate-400">{t.loadingSetup}</p>
          ) : (
            <>
              {!showSetup ? null : websiteOnly ? (
                <WebsiteOnlySetupSummary />
              ) : (
                <>
                  <DivisionsSection items={divisionItems} divisions={divisions} setDivisions={setDivisions} />
                  {!divisionItems.length && allDivisionItems.length > 0 && (
                    <p className="-mt-2 text-xs text-amber-600 dark:text-amber-400">{tc.noDivisionsForType}</p>
                  )}

                  <ToggleSection
                    title={tc.modules}
                    items={moduleItems}
                    selected={modules}
                    setSelected={setModules}
                  />
                  {upgradeIncomplete && (
                    <p role="alert" className="text-sm font-medium text-rose-600 dark:text-rose-400">{sp.upgradeNeedsSetup}</p>
                  )}
                </>
              )}

              {show("users") && <MadrasaUsersSection madrasaId={madrasa.id} />}
            </>
          )}
        </div>}
        </div>

        <div className={`flex shrink-0 gap-2 border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 sm:justify-end ${inline ? "px-4 py-3" : "gap-3 px-4 py-4 sm:px-6"}`}>
          <Button variant="secondary" className="flex-1 sm:flex-none" onClick={onClose} disabled={busy}>
            {usersOnly ? c.close : c.cancel}
          </Button>
          {!usersOnly && <Button
            className="flex-1 sm:flex-none"
            onClick={() =>
              onSubmit(buildPayload())
            }
            disabled={busy || loadingSetup || setupError || termInvalid || !!discountError || paidError || upgradeIncomplete || switchPlanMissing || codeAvailability === "taken" || codeAvailability === "invalid"}
          >
            <Save size={17} aria-hidden="true" />
            {busy ? c.saving : t.saveChanges}
          </Button>}
        </div>
      </div>
    </div>
    </InlineSectionContext.Provider>
  );
}

function EditSectionHeading({ icon, title, hint, divider = false }: { icon: React.ReactNode; title: string; hint: string; divider?: boolean }) {
  // Inline single-section edit already titles the card; keep only the hint.
  if (useContext(InlineSectionContext)) {
    return <p className="text-sm text-slate-500 md:col-span-2 dark:text-slate-400">{hint}</p>;
  }
  return (
    <div className={`flex items-start gap-3 md:col-span-2 ${divider ? "mt-2 border-t border-slate-200 pt-6 dark:border-slate-800" : ""}`}>
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300">{icon}</span>
      <div><h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{hint}</p></div>
    </div>
  );
}
