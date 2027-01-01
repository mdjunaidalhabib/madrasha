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
  Send,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import ProgressOverlay from "@madrasha/shared-ui/src/components/ui/ProgressOverlay";
import { useProgressTask } from "@madrasha/shared-ui/src/components/ui/useProgressTask";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import ActivityLogView, { type ActivityLogParams } from "@madrasha/shared-ui/src/activity/ActivityLogView";
import {
  commonText,
  defaultLanguageForInstitution,
  formatDate,
  formatNumber,
  getText,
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
  getMadrasaActivity,
  getMadrasaAdminOverview,
  type MadrasaCleanPayload,
  type SuspensionReason,
} from "../../../services/superAdminApi";
import SuspendMadrasaModal from "../../../components/super-admin/SuspendMadrasaModal";
import { suspendText } from "../../../components/super-admin/suspend.text";
import SaPageHeader from "../../../components/ui/SaPageHeader";
import PlatformActivityPanel from "../activity/PlatformActivityPanel";
import InstitutionTypeBadge, { LanguageChip } from "../../../components/super-admin/InstitutionTypeBadge";
import ServicePackageBadge from "../../../components/super-admin/ServicePackageBadge";
import InstitutionWebsiteLink from "../../../components/super-admin/InstitutionWebsiteLink";
import CleanMadrasaModal from "../../../components/super-admin/CleanMadrasaModal";
import { superAdminText } from "../../../components/super-admin/superAdmin.text";
import MadrasaSubscriptionCard from "../subscriptions/MadrasaSubscriptionCard";
import AdjustBalanceModal from "../billing/AdjustBalanceModal";
import { billingText } from "../billing/billing.text";
import { FrozenBadge } from "../billing/billingHelpers";
import { getMadrasaBillingSubscriptions, type MessageWallet } from "../../../services/superAdminBillingApi";
import EditMadrasaModal, { type EditSection } from "./EditMadrasaModal";
import InstitutionQuickNav from "./InstitutionQuickNav";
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

/** Quick search + previous/next stay in place while the institution below changes. */
export default function SuperAdminMadrasaDetailPage() {
  const id = Number(useParams().id);
  return (
    <div className="space-y-4">
      <InstitutionQuickNav currentId={id} />
      {/* Remounted per institution: no open dialog or old data can carry over. */}
      <InstitutionDetail key={id} id={id} />
    </div>
  );
}

/** One institution: people counts, info, website/domains and every action. */
function InstitutionDetail({ id }: { id: number }) {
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
  const [adjusting, setAdjusting] = useState(false);
  const tb = useText(billingText);
  const [wallets, setWallets] = useState<MessageWallet[]>([]);
  const [walletVersion, setWalletVersion] = useState(0);
  const [subVersion, setSubVersion] = useState(0);
  const [adminOverview, setAdminOverview] = useState<any>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const sxt = useText(suspendText);

  const walletMadrasaId = data?.id;
  useEffect(() => {
    if (!walletMadrasaId) return;
    let alive = true;
    getMadrasaBillingSubscriptions(walletMadrasaId)
      .then((res) => alive && setWallets((res?.data ?? []) as MessageWallet[]))
      .catch((err) => logger.error("Load message balances failed:", err));
    return () => {
      alive = false;
    };
  }, [walletMadrasaId, walletVersion]);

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
    getMadrasaAdminOverview(id)
      .then(setAdminOverview)
      .catch((err) => logger.error("Load institution admin overview failed:", err))
      .finally(() => setOverviewLoading(false));
  }, [id]);

  const loadActivity = useCallback(
    (params: ActivityLogParams, signal: AbortSignal) => getMadrasaActivity(id, params, signal),
    [id],
  );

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
  // The plan price never changes with a deal: the discount has its own figure.
  const discount = sub?.plan_name ? sub.discount_amount ?? 0 : 0;
  const planPrice = !sub?.plan_name ? null : discount > 0 ? sub.base_fee : sub.cycle === "RENEWAL" ? sub.renewal_price ?? sub.price : sub.price;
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
    term_base_fee: sub?.base_fee ?? null,
    term_discount: sub?.discount_amount ?? 0,
    term_fee: sub?.agreed_amount ?? null,
    term_paid: sub?.price_paid ?? null,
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
      // The payments card follows `initial`; remounting it would drop its state.
      await load();
    } finally {
      setBusy(false);
    }
  };

  const s = m.stats;

  /** The read card's place is taken by its inline editor while that section is edited. */
  const inlineEditor = (key: EditSection) =>
    editing === key ? (
      <EditMadrasaModal key={key} inline section={key} madrasa={asRow} plans={plans} busy={busy} onClose={() => setEditing(null)} onSubmit={onEditSave} />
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
            {wallets.map((w) => w.frozenAt && <FrozenBadge key={w.channel} channel={w.channel} note={w.freezeNote} />)}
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
            <ToolButton icon={Globe2} label={t.openDomainSettings} onClick={() => navigate(`/madrasas/${m.id}/domain`)} disabled={busy} />
            {!websiteOnly && <ToolButton icon={Send} label={t.openSms} onClick={() => navigate(`/madrasas/${m.id}/sms`)} disabled={busy} />}
            <ToolButton icon={Wallet} label={tb.adjustBalance} onClick={() => setAdjusting(true)} disabled={busy} />
            <InstitutionWebsiteLink slug={m.slug} className={`${TOOL_BASE} ${TOOL_TONES.neutral}`} />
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
            ...(discount > 0
              ? [
                  { label: t.discount, value: `− ৳${n(discount)}` },
                  { label: t.netFee, value: `৳${n(sub?.agreed_amount)}` },
                ]
              : []),
            ...(sub?.plan_name ? [{ label: t.renewalFee, value: renewalFee != null ? `৳${n(renewalFee)}` : "—" }] : []),
            ...(!websiteOnly && planStudentLimit > 0
              ? [{ label: t.colStudents, value: t.usageOf(n(planStudentsUsed), n(planStudentLimit)), danger: planStudentsUsed > planStudentLimit }]
              : []),
          ]}
        />
      </section>

      {/* Two independent columns: a card growing into its editor never resizes
          or moves the other column. On phones the order-* classes interleave them. */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          {/* Institution info */}
          <div className="order-1 min-w-0">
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
          </div>
          {/* Website + domains */}
          <div className="order-3 min-w-0">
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
          </div>
        </div>
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          {/* Package & plan */}
          <div className="order-2 min-w-0">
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
          </div>
          {/* Academic setup + users */}
          <div className="order-4 min-w-0">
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
          </div>
        </div>

        {/* Payments + refund (the subscription summary lives in the overview row) */}
        <div className="order-5 min-w-0 lg:col-span-2">
          <MadrasaSubscriptionCard key={`pay-${subVersion}`} part="payments" madrasaId={m.id} initial={sub} onChanged={load} />
        </div>
      </div>

      {/* 3 parts activity log, 1 part registration blocks */}
      <div className={websiteOnly ? undefined : "grid items-start gap-4 xl:grid-cols-4"}>
          <section className="min-w-0 xl:col-span-3">
            <ActivityLogView
              key={id}
              load={loadActivity}
              institutionType={m.institution_type}
              header={(refreshButton) => (
                <div className="mb-3">
                  <LogHeading title={t.activityLog} hint={t.activityLogHint} action={refreshButton} />
                </div>
              )}
            />
          </section>
          {!websiteOnly && <RegistrationBlocksSection overview={adminOverview} loading={overviewLoading} />}
      </div>

      {/* Super-admin work on this institution - never shown in its own panel as a whole */}
      <section>
        <PlatformActivityPanel
          key={id}
          madrasaId={id}
          header={(refreshButton) => (
            <LogHeading title={t.supportLog} hint={t.supportLogHint} action={refreshButton} />
          )}
        />
      </section>

      {editing === "all" && (
        <EditMadrasaModal madrasa={asRow} plans={plans} busy={busy} onClose={() => setEditing(null)} onSubmit={onEditSave} />
      )}

      {adjusting && <AdjustBalanceModal madrasa={{ id: m.id, name: m.name }} onClose={() => setAdjusting(false)} onSaved={() => setWalletVersion((v) => v + 1)} />}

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

function LogHeading({ title, hint, action }: { title: string; hint: string; action: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{title}</h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      </div>
      {action}
    </div>
  );
}

function RegistrationBlocksSection({ overview, loading }: { overview: any; loading: boolean }) {
  const blocks = Array.isArray(overview?.registrationBlocks) ? overview.registrationBlocks : [];
  const blockRows = blocks.flatMap((division: any) => (division.classes || []).map((cl: any) => {
    const hasBlock = cl.reg_no_start != null && cl.reg_no_end != null;
    const size = hasBlock ? cl.reg_no_end - cl.reg_no_start + 1 : 0;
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
  if (loading && !overview) return <div className="h-32 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800" />;
  return (
    <SectionCard title="রেজিস্ট্রেশন নম্বরের ব্লক" icon={KeyRound} editLabel="">
      {blockRows.length ? blockRows.map((row: any) => (
        // Wraps the numbers under the class name when the column is narrow.
        <div key={row.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 py-2 text-sm">
          <dt className="min-w-0 break-words text-slate-500 dark:text-slate-400">{row.label}</dt>
          <dd className="font-medium text-slate-900 dark:text-slate-100">{row.value}</dd>
        </div>
      )) : <Info label="কোনো রেজিস্ট্রেশন নম্বরের ব্লক নেই" value="—" />}
    </SectionCard>
  );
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

const TOOL_BASE =
  "inline-flex h-9 min-w-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border px-3 text-sm font-medium shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-slate-900";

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
      className={`${TOOL_BASE} ${TOOL_TONES[tone]} ${className}`}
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
}) {
  const st = SUB_TONES[tone];
  const pct = progress == null ? null : Math.round(progress * 100);
  return (
    <div
      className={`col-span-2 flex min-h-[168px] min-w-0 flex-col gap-3 rounded-xl border bg-white p-4 dark:bg-slate-900 md:col-span-4 xl:col-span-2 ${st.ring}`}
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
    </div>
  );
}

function SectionCard({
  title,
  icon: Icon,
  onEdit,
  editLabel,
  disabled,
  extra,
  children,
}: {
  title: string;
  icon: LucideIcon;
  onEdit?: () => void;
  editLabel: string;
  disabled?: boolean;
  extra?: ReactNode;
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
      <dl className="divide-y divide-slate-100 px-4 dark:divide-slate-800">{children}</dl>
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
