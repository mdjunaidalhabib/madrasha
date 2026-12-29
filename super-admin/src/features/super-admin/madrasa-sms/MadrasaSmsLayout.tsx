import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { Bot, ChevronRight, History, LayoutDashboard, ReceiptText, Wallet } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import ResponsiveSettingsMenu from "@madrasha/shared-ui/src/components/settings/ResponsiveSettingsMenu";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { useText } from "@madrasha/shared-ui/src/i18n";
import SaPageHeader from "../../../components/ui/SaPageHeader";
import { getMadrasa } from "../../../services/superAdminApi";
import { madrasaSmsApi, type SmsOverview } from "../../../services/madrasaSmsApi";
import AdjustBalanceModal from "../billing/AdjustBalanceModal";
import { billingText } from "../billing/billing.text";
import { FrozenBadge } from "../billing/billingHelpers";
import { BackButton } from "../madrasa-management/SuperAdminMadrasaDetailPage";
import { madrasasText } from "../madrasa-management/madrasas.text";
import { madrasaSmsText } from "./madrasaSms.text";
import { LoadFailed, type SmsPageContext } from "./smsUi";

/** Each `path` has a matching child route under /madrasas/:id/sms in router.tsx. */
const ITEMS = [
  { path: "", label: "overview", icon: LayoutDashboard },
  { path: "auto", label: "auto", icon: Bot },
  { path: "history", label: "history", icon: History },
  { path: "account", label: "account", icon: ReceiptText },
] as const;

export default function MadrasaSmsLayout() {
  const { id } = useParams();
  // A fresh state per institution: nothing of the previous one can stay on screen.
  return <SmsShell key={id} madrasaId={Number(id)} />;
}

/** SMS management of one institution: inner menu, one page per subject. */
function SmsShell({ madrasaId }: { madrasaId: number }) {
  const t = useText(madrasaSmsText);
  const tm = useText(madrasasText);
  const tb = useText(billingText);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [name, setName] = useState("");
  const [overview, setOverview] = useState<SmsOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    setFailed(false);
    try {
      const data = await madrasaSmsApi.overview(madrasaId);
      if (request === latest.current) setOverview(data);
    } catch (err) {
      logger.error("Load institution SMS overview failed:", err);
      if (request === latest.current) setFailed(true);
    }
  }, [madrasaId]);

  useEffect(() => {
    void reload();
    getMadrasa(madrasaId)
      .then((res) => setName(res?.data?.name ?? ""))
      .catch((err) => logger.error("Load institution name failed:", err));
  }, [madrasaId, reload]);

  const base = `/madrasas/${madrasaId}/sms`;
  const active = ITEMS.find((item) => item.path && pathname.startsWith(`${base}/${item.path}`)) ?? ITEMS[0];
  const context: SmsPageContext | null = overview && { madrasaId, overview, reload };

  return (
    <div className="space-y-5">
      <SaPageHeader
        className="!mb-0"
        title={t.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {name}
            {overview?.wallet.isFrozen && <FrozenBadge channel="SMS" note={overview.wallet.freezeNote} />}
          </span>
        }
        actions={
          <>
            <Button onClick={() => setAdjusting(true)} disabled={!name} className="inline-flex items-center gap-2">
              <Wallet size={16} aria-hidden="true" />
              {tb.adjustBalance}
            </Button>
            <BackButton label={tm.backToDetail} onClick={() => navigate(`/madrasas/${madrasaId}`)} />
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-6">
        <ResponsiveSettingsMenu title={t.menu} activeLabel={t[active.label]} activeIcon={active.icon}>
          {ITEMS.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={label}
              to={path ? `${base}/${path}` : base}
              end={!path}
              className={({ isActive }) =>
                `flex w-full items-center gap-2 rounded-md border px-2.5 py-2 text-start text-sm font-medium transition ${
                  isActive
                    ? "border-blue-700 bg-blue-50 text-blue-900 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300"
                    : "border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                }`
              }
            >
              <Icon size={15} aria-hidden="true" className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">{t[label]}</span>
              <ChevronRight size={14} aria-hidden="true" className="shrink-0 opacity-50 rtl:-scale-x-100" />
            </NavLink>
          ))}
        </ResponsiveSettingsMenu>
        <div className="min-w-0 space-y-4">
          {failed && <LoadFailed onRetry={() => void reload()} />}
          {context ? <Outlet context={context} /> : !failed && <SkeletonList items={4} />}
        </div>
      </div>

      {adjusting && (
        <AdjustBalanceModal madrasa={{ id: madrasaId, name }} channel="SMS" onClose={() => setAdjusting(false)} onSaved={() => void reload()} />
      )}
    </div>
  );
}
