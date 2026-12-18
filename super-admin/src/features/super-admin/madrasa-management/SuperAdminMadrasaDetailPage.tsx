import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CirclePause,
  CirclePlay,
  CalendarDays,
  CreditCard,
  Package,
  Settings2,
  Eraser,
  Globe2,
  GraduationCap,
  KeyRound,
  Pencil,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import ProgressOverlay from "@madrasha/shared-ui/src/components/ui/ProgressOverlay";
import { useProgressTask } from "@madrasha/shared-ui/src/components/ui/useProgressTask";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import {
  commonText,
  defaultLanguageForInstitution,
  formatDate,
  formatNumber,
  getText,
  formatDateTime,
  useLang,
  useText,
} from "@madrasha/shared-ui/src/i18n";
import {
  activateMadrasa,
  cleanMadrasaData,
  getMadrasa,
  listPlans,
  suspendMadrasa,
  trashMadrasa,
  updateMadrasa,
  getMadrasaAdminOverview,
  type MadrasaCleanPayload,
  type SuspensionReason,
} from "../../../services/superAdminApi";
import SuspendMadrasaModal from "../../../components/super-admin/SuspendMadrasaModal";
import { suspendText } from "../../../components/super-admin/suspend.text";
import SaPageHeader from "../../../components/ui/SaPageHeader";
import InstitutionTypeBadge, { LanguageChip } from "../../../components/super-admin/InstitutionTypeBadge";
import ServicePackageBadge from "../../../components/super-admin/ServicePackageBadge";
import InstitutionWebsiteLink from "../../../components/super-admin/InstitutionWebsiteLink";
import CleanMadrasaModal from "../../../components/super-admin/CleanMadrasaModal";
import { superAdminText } from "../../../components/super-admin/superAdmin.text";
import MadrasaSubscriptionCard from "../subscriptions/MadrasaSubscriptionCard";
import EditMadrasaModal, { type EditSection } from "./EditMadrasaModal";
import StudentLimitPanel from "./StudentLimitPanel";
import { madrasasText } from "./madrasas.text";
import { madrasasProgressText } from "./madrasas.progress.text";
import type { Madrasa, MadrasaDetail, Plan } from "./madrasa.types";
import "./institutions.css";

type Tone = "teal" | "indigo" | "amber" | "violet" | "emerald" | "rose";
const TONES: Record<Tone, string> = {
  teal: "bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300",
  indigo: "bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300",
  amber: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  violet: "bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300",
  emerald: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  rose: "bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300",
};

const sectionLinkCls =
  "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white";

const card = "rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5";

/** One institution: people counts, info, website/domains and every action. */
export default function SuperAdminMadrasaDetailPage() {
  const { id: idParam } = useParams();
  const id = Number(idParam);
  const navigate = useNavigate();
  const t = useText(madrasasText);
  const ts = useText(superAdminText);
  const c = useText(commonText);
  const lang = useLang();
  const progressTask = useProgressTask();

  const [data, setData] = useState<MadrasaDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"failed" | "notFound" | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<EditSection | "all" | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [cleanBusy, setCleanBusy] = useState(false);
  const [suspending, setSuspending] = useState(false);
  const [subVersion, setSubVersion] = useState(0);
  const [adminOverview, setAdminOverview] = useState<any>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [activityPage, setActivityPage] = useState(1);
  const sxt = useText(suspendText);

  const load = useCallback(async () => {
    if (!id) {
      setError("notFound");
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const res = await getMadrasa(id);
      setData(res?.data ?? null);
      if (!res?.data) setError("notFound");
    } catch (err: any) {
      logger.error("Load madrasa detail failed:", err);
      setError(err?.response?.status === 404 ? "notFound" : "failed");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  useEffect(() => {
    listPlans()
      .then((res) => {
        const rows: Plan[] = Array.isArray(res) ? res : (res.data ?? []);
        setPlans([...rows].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));
      })
      .catch((err) => logger.error("Failed to fetch plans:", err));
  }, []);

  useEffect(() => {
    if (!id) return;
    setOverviewLoading(true);
    getMadrasaAdminOverview(id, activityPage)
      .then(setAdminOverview)
      .catch((err) => logger.error("Load institution admin overview failed:", err))
      .finally(() => setOverviewLoading(false));
  }, [id, activityPage]);

  const n = (v: number | undefined | null) => formatNumber(v ?? 0, lang);
  const date = (v?: string | null) => (v ? formatDate(v, lang, { day: "numeric", month: "short", year: "numeric" }) : "—");

  if (loading && !data) {
    return (
      <div className="institutions-page space-y-5" aria-busy="true">
        <div className="h-28 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-32 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800" />)}
        </div>
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="institutions-page space-y-4">
        <BackButton label={t.backToList} onClick={() => navigate("/madrasas")} />
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          <span>{error === "notFound" ? t.notFound : t.detailLoadFailed}</span>
          {error !== "notFound" && <Button variant="secondary" onClick={load}>{t.retry}</Button>}
        </div>
      </div>
    );
  }

  const m = data;
  const active = !!m.is_active;
  const websiteOnly = m.service_package === "WEBSITE_ONLY";
  const sub = m.subscription;
  const planName = sub ? (lang === "bn" ? sub.plan_name_bn || sub.plan_name : sub.plan_name) : null;
  // The plan snapshot's limit wins; the madrasa row is the fallback.
  const planPrice = sub?.plan_name ? sub.price ?? sub.price_paid : null;
  const renewalFee = sub?.plan_name ? sub.next_renewal_price ?? sub.renewal_price : null;
  const planStudentLimit = Number(sub?.student_limit || m.student_limit || 0);
  const planStudentsUsed = Number(sub?.usage?.students ?? m.stats.students.active ?? 0);
  const subExpired = sub?.days_since_expiry != null;
  const subLow = !subExpired && sub?.days_remaining != null && sub.days_remaining <= 30;
  const subStatus = subExpired ? t.subExpired : sub?.plan_status === "active" ? t.activeLabel : t.subSuspended;
  const subDays = subExpired
    ? t.daysAgo(n(sub?.days_since_expiry))
    : sub?.days_remaining != null
      ? t.daysLeft(n(sub.days_remaining))
      : "";
  const subTone: Tone = subExpired || sub?.plan_status !== "active" ? "rose" : subLow ? "amber" : "emerald";
  let termPct: number | null = null;
  let termDays: number | null = null;
  if (sub?.start_date && sub?.end_date) {
    const st = new Date(sub.start_date).getTime();
    const en = new Date(sub.end_date).getTime();
    if (en > st) {
      termPct = Math.min(1, Math.max(0, (Date.now() - st) / (en - st)));
      termDays = Math.round((en - st) / 86_400_000);
    }
  }
  const effectiveLang = m.default_language || defaultLanguageForInstitution(m.institution_type ?? "MADRASA");

  // The edit modal works from the list-row shape.
  const asRow: Madrasa = {
    ...m,
    default_language: effectiveLang,
    plan_name: sub?.plan_name ?? null,
  };

  // Suspend asks for a reason (dialog); activate asks for a plain confirm.
  const onToggleActive = () => {
    if (active) {
      setSuspending(true);
      return;
    }
    const sx = getText(suspendText);
    useConfirmStore.getState().show({
      title: sx.activateTitle(m.name),
      message: sx.activateMessage,
      confirmText: ts.activate,
      onConfirm: async () => {
        setBusy(true);
        try {
          await activateMadrasa(m.id);
          useToastStore.getState().show(sx.activated, "success");
          await load();
        } catch (err: any) {
          logger.error("Activate failed:", err);
          useToastStore.getState().show(err?.response?.data?.message || sx.failed, "error");
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const onSuspendConfirm = async (input: { reason: SuspensionReason; note?: string }) => {
    const sx = getText(suspendText);
    setBusy(true);
    try {
      await suspendMadrasa(m.id, input);
      useToastStore.getState().show(sx.suspended, "success");
      setSuspending(false);
      await load();
    } catch (err: any) {
      logger.error("Suspend failed:", err);
      useToastStore.getState().show(err?.response?.data?.message || sx.failed, "error");
    } finally {
      setBusy(false);
    }
  };

  const onTrash = () => {
    const tx = getText(madrasasText);
    useConfirmStore.getState().show({
      title: tx.moveToTrash,
      message: tx.moveOneToTrash(m.name),
      confirmText: tx.moveToTrash,
      danger: true,
      onConfirm: async () => {
        setBusy(true);
        try {
          const p = getText(madrasasProgressText);
          await progressTask.run(
            { title: p.trashTitle, estimate: { msPerStep: 700 }, steps: [p.trashStepSuspend, p.trashStepMove] },
            () => trashMadrasa(m.id),
          );
          navigate("/madrasas");
        } catch (err) {
          logger.error("Delete madrasa failed:", err);
          setBusy(false);
        }
      },
    });
  };

  const onCleanConfirm = async (payload: MadrasaCleanPayload) => {
    setCleanBusy(true);
    try {
      const p = getText(madrasasProgressText);
      await progressTask.run(
        { title: p.cleanTitle, estimate: { msPerStep: 1500 }, steps: [p.cleanStepVerify, p.cleanStepWipe, p.cleanStepFinal] },
        () => cleanMadrasaData(m.id, payload),
      );
      useToastStore.getState().show(getText(madrasasText).cleanSuccess, "success");
      setCleaning(false);
      await load();
      setSubVersion((v) => v + 1);
    } catch (err: any) {
      logger.error("Clean madrasa data failed:", err);
      useToastStore.getState().show(err?.response?.data?.message || getText(madrasasText).cleanFailed, "error");
    } finally {
      setCleanBusy(false);
    }
  };

  const onEditSave = async (payload: Partial<Madrasa> & Record<string, unknown>) => {
    setBusy(true);
    try {
      await updateMadrasa(m.id, payload);
      setEditing(null);
      await load();
      setSubVersion((v) => v + 1);
    } finally {
      setBusy(false);
    }
  };

  const s = m.stats;

  /** The read card's place is taken by its inline editor while that section is edited. */
  const inlineEditor = (key: EditSection) =>
    editing === key ? (
      <div className={key === "setup" || key === "users" || key === "package" ? "lg:col-span-2" : ""}>
        <EditMadrasaModal inline section={key} madrasa={asRow} plans={plans} busy={busy} onClose={() => setEditing(null)} onSubmit={onEditSave} />
      </div>
    ) : null;
  const studentLimit = Number(m.student_limit || 0);

  return (
    <div className="institutions-page space-y-5">
      <SaPageHeader
        className="!mb-0"
        icon={Building2}
        title={m.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-1.5">
            <ServicePackageBadge value={m.service_package} />
            <InstitutionTypeBadge type={m.institution_type} />
            <LanguageChip lang={effectiveLang} />
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${active ? "bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400" : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400"}`}>
              {active ? c.active : c.inactive}
            </span>
            <span dir="ltr" className="text-xs text-slate-500 dark:text-slate-400">/{m.slug} · #{m.id}</span>
          </span>
        }
        actions={<BackButton label={t.backToList} onClick={() => navigate("/madrasas")} />}
      >
        {/* Management toolbar: everyday actions left, status + danger zone right. */}
        <div role="toolbar" aria-label={t.manageSection} className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <ToolButton tone="primary" icon={Pencil} label={c.edit} onClick={() => setEditing("all")} disabled={busy} />
            <ToolButton icon={ShieldCheck} label={ts.staffPermissions} onClick={() => navigate(`/madrasas/${m.id}/staff`)} disabled={busy} />
            <ToolButton icon={Globe2} label={t.openDomainSettings} onClick={() => navigate(`/madrasas/${m.id}/domain`)} disabled={busy} className="col-span-2 sm:col-span-1" />
          </div>
          <div className="grid grid-cols-3 gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800 sm:flex sm:flex-wrap lg:border-0 lg:pt-0">
            <ToolButton
              tone={active ? "warn" : "success"}
              icon={active ? CirclePause : CirclePlay}
              label={busy ? "..." : active ? ts.suspend : ts.activate}
              onClick={onToggleActive}
              disabled={busy}
            />
            <span aria-hidden="true" className="hidden w-px self-stretch bg-slate-200 dark:bg-slate-700 sm:block" />
            <ToolButton tone="danger" icon={Eraser} label={ts.cleanData} title={ts.cleanDataTitle} onClick={() => setCleaning(true)} disabled={busy} />
            <ToolButton tone="danger" icon={Trash2} label={ts.trash} onClick={onTrash} disabled={busy} />
          </div>
        </div>
      </SaPageHeader>

      {!active && (
        <section
          role="status"
          className="flex flex-wrap items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <CirclePause size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-semibold">
              {sxt.noticeTitle}
              {m.suspension?.reason && <> · {sxt.reasons[m.suspension.reason] ?? m.suspension.reason}</>}
              {m.suspension?.since && (
                <span className="font-normal text-amber-800 dark:text-amber-300"> · {sxt.noticeSince(date(m.suspension.since))}</span>
              )}
            </p>
            {m.suspension?.note && (
              <p className="whitespace-pre-line text-amber-900 dark:text-amber-200">
                <span className="font-medium">{sxt.noticeNote}:</span> {m.suspension.note}
              </p>
            )}
          </div>
          <Button onClick={onToggleActive} disabled={busy} className="!bg-emerald-600 hover:!bg-emerald-700">
            {ts.activate}
          </Button>
        </section>
      )}

      {!websiteOnly && <StudentLimitPanel madrasaId={m.id} capacity={sub?.student_capacity} onChanged={load} />}

      {/* People */}
      <section aria-label={t.peopleSection} className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <PeopleCard
          icon={GraduationCap}
          tone="teal"
          label={t.studentsCard}
          value={n(s.students.active)}
          progress={studentLimit > 0 && !websiteOnly ? s.students.active / studentLimit : undefined}
          rows={[
            [t.inactiveLabel, n(s.students.inactive)],
            [t.expelledLabel, n(s.students.expelled), s.students.expelled > 0 ? "danger" : undefined],
            [t.pendingLabel, n(s.students.pending)],
            ...(studentLimit > 0 && !websiteOnly ? [[t.limitLabel, n(studentLimit)] as [string, string]] : []),
          ]}
        />
        <PeopleCard
          icon={Users}
          tone="indigo"
          label={t.teachersCard}
          value={n(s.teachers.active)}
          rows={[
            [t.inactiveLabel, n(s.teachers.inactive)],
            [t.totalLabel, n(s.teachers.total)],
          ]}
        />
        <PeopleCard
          icon={UserCog}
          tone="amber"
          label={t.staffCard}
          value={n(s.staff.active)}
          rows={[
            [t.inactiveLabel, n(s.staff.inactive)],
            [t.totalLabel, n(s.staff.total)],
          ]}
        />
        <PeopleCard
          icon={KeyRound}
          tone="violet"
          label={t.usersCard}
          value={n(s.users.active)}
          rows={[
            [t.inactiveLabel, n(s.users.inactive)],
            [t.totalLabel, n(s.users.total)],
          ]}
        />
        <SubscriptionTile
          title={t.subscriptionSection}
          planName={planName || t.noPlan}
          hasPlan={!!sub?.plan_name}
          tone={subTone}
          status={subStatus}
          daysText={subDays}
          daysDanger={subExpired || subLow}
          start={date(sub?.start_date)}
          end={date(sub?.end_date)}
          progress={termPct}
          stats={[
            ...(termDays != null ? [{ label: t.termLabel, value: t.daysCount(n(termDays)) }] : []),
            ...(planPrice != null ? [{ label: t.priceLabel, value: `৳${n(planPrice)}` }] : []),
            ...(sub?.plan_name ? [{ label: t.renewalFee, value: renewalFee != null ? `৳${n(renewalFee)}` : "—" }] : []),
            ...(!websiteOnly && planStudentLimit > 0
              ? [{ label: t.colStudents, value: t.usageOf(n(planStudentsUsed), n(planStudentLimit)), danger: planStudentsUsed > planStudentLimit }]
              : []),
          ]}
          href="#sa-payments"
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Institution info */}
        {inlineEditor("basic") ?? (
          <SectionCard title={t.infoSection} icon={Building2} onEdit={() => setEditing("basic")} editLabel={c.edit} disabled={busy}>
            <Info label={t.name} value={m.name} />
            <Info label={t.loginCode} value={<span dir="ltr" className="font-mono">{m.slug}</span>} />
            <Info label={t.realId} value={<span dir="ltr">#{m.id}{m.madrasa_no ? ` · ${m.madrasa_no}` : ""}</span>} />
            <Info label={t.phone} value={m.phone ? <span dir="ltr">{m.phone}</span> : <Muted>—</Muted>} />
            <Info label={t.language} value={<LanguageChip lang={effectiveLang} />} />
            <Info label={t.address} value={m.address || <Muted>—</Muted>} />
            <Info label={t.createdAt} value={date(m.created_at)} />
          </SectionCard>
        )}

        {/* Package & plan */}
        {inlineEditor("plan") ?? inlineEditor("package") ?? (
          <SectionCard
            title={t.packageAndPlan}
            icon={CreditCard}
            onEdit={() => setEditing("plan")}
            editLabel={c.edit}
            disabled={busy}
            extra={
              <button type="button" onClick={() => setEditing("package")} disabled={busy} className={sectionLinkCls}>
                <Package size={14} aria-hidden="true" />
                {t.changePackage}
              </button>
            }
          >
            <Info label={t.packageLabel} value={<ServicePackageBadge value={m.service_package} />} />
            <Info label={t.plan} value={planName || <Muted>{t.noPlan}</Muted>} />
            <Info label={t.institutionStatus} value={<StatusDot on={active} label={active ? c.active : c.inactive} />} />
            <Info label={t.studentLimit} value={websiteOnly ? <Muted>—</Muted> : n(studentLimit)} />
            <Info label={t.planStarts} value={date(sub?.start_date)} />
            <Info label={t.planEnds} value={date(sub?.end_date)} />
          </SectionCard>
        )}

        {/* Website + domains */}
        {inlineEditor("website") ?? (
          <SectionCard
            title={t.websiteSection}
            icon={Globe2}
            onEdit={() => setEditing("website")}
            editLabel={c.edit}
            disabled={busy}
            extra={<InstitutionWebsiteLink slug={m.slug} iconOnly />}
          >
            <Info
              label={t.websiteStatus}
              value={active ? ts.websiteStatus[m.website_status || "active"] || m.website_status : ts.websiteOffSuspended}
            />
            <Info label={t.websiteDomain} value={m.custom_domain ? <span dir="ltr">{m.custom_domain}</span> : <Muted>{t.notConnected}</Muted>} />
            <Info label={t.adminPanelDomain} value={m.admin_domain ? <span dir="ltr">{m.admin_domain}</span> : <Muted>{t.notConnected}</Muted>} />
            <Info
              label={t.domainPageTitle}
              value={
                <Link to={`/madrasas/${m.id}/domain`} className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline dark:text-teal-300">
                  {t.openDomainSettings}
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              }
            />
          </SectionCard>
        )}

        {/* Academic setup + users */}
        {inlineEditor("setup") ?? inlineEditor("users") ?? (
          <SectionCard
            title={t.academicSection}
            icon={Settings2}
            onEdit={websiteOnly ? undefined : () => setEditing("setup")}
            editLabel={c.edit}
            disabled={busy}
            extra={
              <button type="button" onClick={() => setEditing("users")} disabled={busy} className={sectionLinkCls}>
                <KeyRound size={14} aria-hidden="true" />
                {t.manageUsers}
              </button>
            }
          >
            <Info label={t.divisionsCount} value={websiteOnly ? <Muted>—</Muted> : n(m.divisions?.length)} />
            <Info label={t.modulesCount} value={n(m.modules?.length)} />
            <Info label={t.usersSection} value={t.usageOf(n(s.users.active), n(s.users.total))} />
          </SectionCard>
        )}

        {/* Payments + refund (the subscription summary lives in the overview row) */}
        <div id="sa-payments" className="scroll-mt-24 lg:col-span-2">
          <MadrasaSubscriptionCard key={`pay-${subVersion}`} part="payments" madrasaId={m.id} initial={sub} onChanged={load} />
        </div>
      </div>

      {!websiteOnly && <AdminOverviewSection overview={adminOverview} loading={overviewLoading} onPageChange={setActivityPage} />}

      {editing === "all" && (
        <EditMadrasaModal madrasa={asRow} plans={plans} busy={busy} onClose={() => setEditing(null)} onSubmit={onEditSave} />
      )}

      {cleaning && (
        <CleanMadrasaModal
          madrasaId={m.id}
          madrasaName={m.name}
          busy={cleanBusy}
          onClose={() => !cleanBusy && setCleaning(false)}
          onConfirm={onCleanConfirm}
        />
      )}

      {suspending && (
        <SuspendMadrasaModal
          madrasaName={m.name}
          busy={busy}
          onClose={() => !busy && setSuspending(false)}
          onConfirm={onSuspendConfirm}
        />
      )}

      <ProgressOverlay {...progressTask.overlayProps} />
    </div>
  );
}

function AdminOverviewSection({ overview, loading, onPageChange }: { overview: any; loading: boolean; onPageChange: (page: number) => void }) {
  const lang = useLang();
  const blocks = Array.isArray(overview?.registrationBlocks) ? overview.registrationBlocks : [];
  const blockRows = blocks.flatMap((division: any) => (division.classes || []).map((cl: any) => {
    const hasBlock = cl.reg_no_start != null && cl.reg_no_end != null;
    const size = hasBlock ? cl.reg_no_end - cl.reg_no_start + 1 : null;
    return {
      key: cl.class_id,
      label: `${division.division_name_bn} · ${cl.class_name_bn}`,
      value: hasBlock ? (
        <span className="flex flex-wrap justify-end gap-x-3 gap-y-1 text-xs sm:text-sm">
          <span><span className="text-slate-500">শুরু </span>{formatNumber(cl.reg_no_start, "bn")}</span>
          <span><span className="text-slate-500">শেষ </span>{formatNumber(cl.reg_no_end, "bn")}</span>
          <span><span className="text-slate-500">ব্লক সাইজ </span>{formatNumber(size, "bn")}</span>
        </span>
      ) : "ব্লক নেই",
    };
  }));
  const logs = overview?.activity?.rows ?? [];
  return (
    <section className="space-y-4">
      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">প্রতিষ্ঠানের কার্যক্রম ও রেজিস্ট্রেশন নম্বর</h2>
      {loading && !overview ? <div className="h-32 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800" /> : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
          <SectionCard title="ইহতিমামের সাম্প্রতিক কার্যক্রম" icon={CalendarDays} editLabel="" contentAsList={false}>
            {logs.length ? (
              <div className="-mx-4 overflow-x-auto sm:mx-0">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5 text-start">ব্যবহারকারী</th>
                      <th className="px-4 py-2.5 text-start">কার্যক্রম</th>
                      <th className="px-4 py-2.5 text-start">বিস্তারিত</th>
                      <th className="px-4 py-2.5 text-end">সময়</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 dark:divide-slate-800 dark:text-slate-300">
                    {logs.map((row: any) => {
                      const kind = getActivityKind(row.entity, row.action);
                      const style = activityKindStyle(kind);
                      const detailLines = row.details ? activityDetailLines(row.details) : null;
                      return (
                        <tr key={row.id} className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{row.name || (row.user_id ? `সাবেক ব্যবহারকারী #${formatNumber(row.user_id, lang)}` : "স্বয়ংক্রিয় কার্যক্রম")}</div>
                            {row.role_name && <div className="text-xs text-slate-500 dark:text-slate-400">{row.role_name}</div>}
                          </td>
                          <td className="min-w-[180px] max-w-[260px] px-4 py-3">
                            <div className="flex items-start gap-2">
                              <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
                              <div className="min-w-0">
                                <div className={`font-medium leading-snug ${style.text}`}>{translateActivity(row.entity, row.action)}</div>
                                <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">{translateActivityEntity(row.entity)}</span>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[13px]">
                            {row.details ? detailLines ? <ul className="space-y-0.5">{detailLines.slice(0, 4).map((line: string, i: number) => <li key={i}>{line}</li>)}</ul> : row.details : "কোনো বিবরণ নেই"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-end text-xs text-slate-500 dark:text-slate-400">{formatDateTime(row.created_at, lang)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">গত ৩ দিনে কোনো কার্যক্রম নেই</div>}
            {!!overview?.activity?.total && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-2.5 text-sm dark:border-slate-700">
                <span className="text-slate-500 dark:text-slate-400">মোট {formatNumber(overview.activity.total, lang)}টি কার্যক্রম</span>
                <div className="flex items-center gap-2">
                  <button type="button" className={sectionLinkCls} disabled={overview.activity.page <= 1 || loading} onClick={() => onPageChange(Math.max(1, overview.activity.page - 1))}>আগের পৃষ্ঠা</button>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{formatNumber(overview.activity.page, lang)} / {formatNumber(Math.max(1, Math.ceil(overview.activity.total / overview.activity.limit)), lang)}</span>
                  <button type="button" className={sectionLinkCls} disabled={overview.activity.page * overview.activity.limit >= overview.activity.total || loading} onClick={() => onPageChange(overview.activity.page + 1)}>পরের পৃষ্ঠা</button>
                </div>
              </div>
            )}
          </SectionCard>
          </div>
          <SectionCard title="রেজিস্ট্রেশন নম্বরের ব্লক" icon={KeyRound} editLabel="">
            {blockRows.length ? blockRows.map((row: any) => <Info key={row.key} label={row.label} value={row.value} />) : <Info label="কোনো রেজিস্ট্রেশন নম্বরের ব্লক নেই" value="—" />}
          </SectionCard>
        </div>
      )}
    </section>
  );
}

type ActivityKind = "create" | "update" | "delete" | "security" | "danger";

function getActivityKind(entity: string, action: string): ActivityKind {
  const e = (entity || "").toLowerCase();
  const a = (action || "").toUpperCase();
  if (e === "security") return a === "LOGIN_FAILED" || a === "ACCOUNT_LOCKED" ? "danger" : "security";
  if (/DELETE|REFUNDED|CLEANED/.test(a) || /\/(delete|delete-teacher|clear|bulk-delete)$/.test(e)) return "delete";
  if (a === "REJECT") return "danger";
  if (/CREATE|CLONE|PURCHASED/.test(a) && !e.includes("/")) return "create";
  return "update";
}

function translateActivity(entity: string, action: string) {
  const noun = translateActivityEntity(entity);
  const a = (action || "").toUpperCase();
  if (/DELETE|REMOVE|TRASH/.test(a)) return `${noun} মুছে ফেলা হয়েছে`;
  if (/CREATE|ADD|CLONE/.test(a)) return `${noun} যোগ করা হয়েছে`;
  if (/LOGIN/.test(a)) return a === "LOGIN_FAILED" ? "প্রবেশের চেষ্টা ব্যর্থ হয়েছে" : "প্রবেশ করা হয়েছে";
  if (/LOGOUT/.test(a)) return "প্রস্থান করা হয়েছে";
  if (/SUSPEND/.test(a)) return "প্রতিষ্ঠান স্থগিত করা হয়েছে";
  if (/ACTIVATE|RESTORE/.test(a)) return `${noun} সক্রিয় করা হয়েছে`;
  if (/REJECT/.test(a)) return `${noun} প্রত্যাখ্যান করা হয়েছে`;
  if (/APPROVE/.test(a)) return `${noun} অনুমোদন করা হয়েছে`;
  if (/REFUND/.test(a)) return "ফেরত প্রদান করা হয়েছে";
  return `${noun} হালনাগাদ করা হয়েছে`;
}

function translateActivityEntity(entity: string) {
  const key = (entity || "").toLowerCase().split("/")[0];
  const names: Record<string, string> = {
    student: "শিক্ষার্থী", students: "শিক্ষার্থী", teacher: "শিক্ষক", teachers: "শিক্ষক",
    staff: "কর্মী", user: "ব্যবহারকারী", users: "ব্যবহারকারী", "madrasa-classes": "শ্রেণি",
    "madrasa-divisions": "বিভাগ", exams: "পরীক্ষা", results: "ফলাফল", attendance: "হাজিরা",
    fees: "ফি", accounts: "হিসাব", settings: "সেটিংস", madrasa: "প্রতিষ্ঠান", security: "নিরাপত্তা",
    auth: "প্রোফাইল", talimat: "তালিমাত", "class-routine": "শ্রেণির রুটিন", sessions: "শিক্ষাবর্ষ",
  };
  return names[key] || "কার্যক্রম";
}

function activityDetailLines(text: string): string[] | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const value = JSON.parse(trimmed);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const labels: Record<string, string> = {
      name: "নাম", nameBn: "বাংলা নাম", email: "ইমেইল", phone: "ফোন", user_id: "ব্যবহারকারী আইডি",
      from: "আগে", to: "পরে", reason: "কারণ", note: "মন্তব্য", action: "কার্যক্রম", sections: "নির্বাচিত অংশ",
      student_id: "শিক্ষার্থী আইডি", class_id: "শ্রেণি আইডি", registration_no: "রেজিস্ট্রেশন নম্বর",
    };
    return Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item == null || ["string", "number", "boolean"].includes(typeof item))
      .map(([key, item]) => `${labels[key] || "বিবরণ"}: ${item == null ? "—" : String(item)}`);
  } catch {
    return null;
  }
}

function activityKindStyle(kind: ActivityKind) {
  const styles = {
    create: { dot: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-400" },
    update: { dot: "bg-sky-500", text: "text-slate-800 dark:text-slate-100" },
    delete: { dot: "bg-rose-500", text: "text-rose-700 dark:text-rose-400" },
    security: { dot: "bg-amber-500", text: "text-amber-800 dark:text-amber-300" },
    danger: { dot: "bg-rose-600 ring-2 ring-rose-200 dark:ring-rose-900", text: "text-rose-700 dark:text-rose-400" },
  };
  return styles[kind];
}

const TOOL_TONES = {
  neutral:
    "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800",
  primary:
    "border-teal-600 bg-teal-600 text-white hover:border-teal-700 hover:bg-teal-700 dark:border-teal-500 dark:bg-teal-600 dark:hover:bg-teal-500",
  warn:
    "border-orange-300 bg-orange-500 text-white hover:border-orange-600 hover:bg-orange-600 dark:border-orange-500 dark:bg-orange-600 dark:hover:bg-orange-500",
  success:
    "border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70",
  danger:
    "border-rose-200 bg-white text-rose-600 hover:border-rose-300 hover:bg-rose-50 dark:border-rose-900/70 dark:bg-slate-900 dark:text-rose-400 dark:hover:bg-rose-950/40",
};

function ToolButton({
  icon: Icon,
  label,
  tone = "neutral",
  iconClassName = "",
  className = "",
  ...rest
}: {
  icon: LucideIcon;
  label: string;
  tone?: keyof typeof TOOL_TONES;
  iconClassName?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex h-9 min-w-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border px-3 text-sm font-medium shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-slate-900 ${TOOL_TONES[tone]} ${className}`}
    >
      <Icon size={16} className={`shrink-0 ${tone === "neutral" ? iconClassName || "text-slate-500 dark:text-slate-400" : ""}`} aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}

export function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 sm:flex-none"
    >
      <ArrowLeft size={16} aria-hidden="true" />
      {label}
    </button>
  );
}

function PeopleCard({
  icon: Icon,
  tone,
  label,
  value,
  progress,
  rows,
  href,
}: {
  icon: LucideIcon;
  tone: Tone;
  label: string;
  value: ReactNode;
  progress?: number;
  rows: [string, string, ("danger" | undefined)?][];
  /** Makes the tile a jump link (e.g. to the subscription card). */
  href?: string;
}) {
  const pct = progress == null ? null : Math.min(100, Math.round(progress * 100));
  const body = (
    <>
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONES[tone]}`}>
          <Icon size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">{label}</p>
          <p className="mt-0.5 truncate text-2xl font-bold leading-tight tabular-nums text-slate-900 dark:text-slate-100">{value}</p>
        </div>
      </div>
      {pct != null && (
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div className={`h-full rounded-full ${pct >= 100 ? "bg-rose-500" : pct >= 85 ? "bg-amber-500" : "bg-teal-500"}`} style={{ width: `${pct}%` }} />
        </div>
      )}
      {rows.length > 0 && (
        <dl className="mt-auto flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
          {rows.map(([k, v, rowTone]) => (
            <div key={k} className="flex items-center gap-1">
              <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
              <dd className={`font-semibold tabular-nums ${rowTone === "danger" ? "text-rose-600 dark:text-rose-400" : "text-slate-700 dark:text-slate-200"}`}>{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
  const cls = "flex min-h-[168px] min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900";
  return href ? (
    <a href={href} className={`${cls} transition hover:border-teal-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:hover:border-teal-800`}>{body}</a>
  ) : (
    <div className={cls}>{body}</div>
  );
}

const SUB_TONES: Record<Tone, { ring: string; pill: string; dot: string; bar: string }> = {
  emerald: { ring: "border-emerald-200 dark:border-emerald-900/60", pill: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300", dot: "bg-emerald-500", bar: "bg-emerald-500" },
  amber: { ring: "border-amber-200 dark:border-amber-900/60", pill: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300", dot: "bg-amber-500", bar: "bg-amber-500" },
  rose: { ring: "border-rose-200 dark:border-rose-900/60", pill: "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300", dot: "bg-rose-500", bar: "bg-rose-500" },
  teal: { ring: "border-slate-200 dark:border-slate-800", pill: "bg-teal-50 text-teal-700", dot: "bg-teal-500", bar: "bg-teal-500" },
  indigo: { ring: "border-slate-200 dark:border-slate-800", pill: "bg-indigo-50 text-indigo-700", dot: "bg-indigo-500", bar: "bg-indigo-500" },
  violet: { ring: "border-slate-200 dark:border-slate-800", pill: "bg-violet-50 text-violet-700", dot: "bg-violet-500", bar: "bg-violet-500" },
};

/** Overview-row subscription summary: plan, status, dates, term bar and key figures. */
function SubscriptionTile({
  title,
  planName,
  hasPlan,
  tone,
  status,
  daysText,
  daysDanger,
  start,
  end,
  progress,
  stats,
  href,
}: {
  title: string;
  planName: string;
  hasPlan: boolean;
  tone: Tone;
  status: string;
  daysText: string;
  daysDanger: boolean;
  start: string;
  end: string;
  progress: number | null;
  stats: { label: string; value: string; danger?: boolean }[];
  href: string;
}) {
  const st = SUB_TONES[tone];
  const pct = progress == null ? null : Math.round(progress * 100);
  return (
    <a
      href={href}
      className={`col-span-2 flex min-h-[168px] min-w-0 flex-col gap-3 rounded-xl border bg-white p-4 transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:bg-slate-900 md:col-span-4 xl:col-span-2 ${st.ring}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONES[tone]}`}>
            <CreditCard size={19} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{title}</p>
            <p className="truncate text-lg font-bold leading-tight text-slate-900 dark:text-slate-100">{planName}</p>
          </div>
        </div>
        {hasPlan && (
          <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.pill}`}>
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
            {status}
          </span>
        )}
      </div>

      {hasPlan && (
        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300">
              <CalendarDays size={13} aria-hidden="true" />
              {start} <span aria-hidden="true" className="text-slate-400">→</span> {end}
            </span>
            {daysText && (
              <span className={`font-semibold tabular-nums ${daysDanger ? "text-rose-600 dark:text-rose-400" : "text-slate-700 dark:text-slate-200"}`}>
                {daysText}
              </span>
            )}
          </div>
          {pct != null && (
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className={`h-full rounded-full ${st.bar}`} style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
      )}

      {stats.length > 0 && (
        <dl className="mt-auto grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stats.map(({ label, value, danger }) => (
            <div key={label} className="min-w-0 rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800/60">
              <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">{label}</dt>
              <dd className={`truncate text-sm font-bold tabular-nums ${danger ? "text-rose-600 dark:text-rose-400" : "text-slate-800 dark:text-slate-100"}`}>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </a>
  );
}

function SectionCard({
  title,
  icon: Icon,
  onEdit,
  editLabel,
  disabled,
  extra,
  contentAsList = true,
  children,
}: {
  title: string;
  icon: LucideIcon;
  onEdit?: () => void;
  editLabel: string;
  disabled?: boolean;
  extra?: ReactNode;
  contentAsList?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Icon size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
          <span className="truncate">{title}</span>
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          {extra}
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              disabled={disabled}
              aria-label={`${editLabel}: ${title}`}
              title={editLabel}
              className={sectionLinkCls}
            >
              <Pencil size={14} aria-hidden="true" />
              {editLabel}
            </button>
          )}
        </div>
      </div>
      {contentAsList ? (
        <dl className="divide-y divide-slate-100 px-4 dark:divide-slate-800">{children}</dl>
      ) : children}
    </section>
  );
}

/** One read-mode row: label left, value right. */
function Info({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 text-sm">
      <dt className="shrink-0 text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words text-end font-medium text-slate-900 dark:text-slate-100">{value}</dd>
    </div>
  );
}

function StatusDot({ on, label }: { on: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${on ? "bg-emerald-500" : "bg-rose-500"}`} />
      {label}
    </span>
  );
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="font-normal text-slate-400 dark:text-slate-500">{children}</span>;
}
