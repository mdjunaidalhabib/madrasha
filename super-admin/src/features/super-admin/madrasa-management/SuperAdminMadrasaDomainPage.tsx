import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Globe2 } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { getMadrasa } from "../../../services/superAdminApi";
import SaPageHeader from "../../../components/ui/SaPageHeader";
import DomainAddOnFields from "../subscriptions/DomainAddOnFields";
import DomainSetupSection from "./DomainSetupSection";
import { BackButton } from "./SuperAdminMadrasaDetailPage";
import { madrasasText } from "./madrasas.text";
import type { MadrasaDetail } from "./madrasa.types";
import "./institutions.css";

/**
 * Domain settings of one institution, on their own page: the DNS -> Coolify
 * -> SSL verify flow for the website/admin domains, and the paid domain
 * add-on. Nothing here goes through the institution edit form's Save.
 */
export default function SuperAdminMadrasaDomainPage() {
  const { id: idParam } = useParams();
  const id = Number(idParam);
  const navigate = useNavigate();
  const t = useText(madrasasText);

  const [data, setData] = useState<MadrasaDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [websiteDomain, setWebsiteDomain] = useState("");

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await getMadrasa(id);
      const detail: MadrasaDetail | null = res?.data ?? null;
      setData(detail);
      setWebsiteDomain(detail?.custom_domain || "");
      if (!detail) setFailed(true);
    } catch (err) {
      logger.error("Load madrasa for domain page failed:", err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const onDomainChanged = useCallback((kind: "website" | "admin", domain: string | null) => {
    if (kind === "website") setWebsiteDomain(domain || "");
  }, []);

  const back = () => navigate(`/madrasas/${id}`);

  return (
    <div className="institutions-page mx-auto max-w-4xl space-y-5">
      <SaPageHeader
        className="!mb-0"
        icon={Globe2}
        title={t.domainPageTitle}
        subtitle={data ? t.domainPageSubtitle(data.name) : t.domainSettingsHint}
        actions={<BackButton label={t.backToDetail} onClick={back} />}
      />

      {loading ? (
        <div className="space-y-4" aria-busy="true">
          <div className="h-56 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
          <div className="h-40 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
        </div>
      ) : failed || !data ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          <span>{t.detailLoadFailed}</span>
          <Button variant="secondary" onClick={load}>{t.retry}</Button>
        </div>
      ) : (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
            <div className="grid gap-5 md:grid-cols-2">
              <DomainSetupSection madrasaId={data.id} onChanged={onDomainChanged} />
            </div>
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
            <DomainAddOnFields
              madrasaId={data.id}
              connectedDomain={websiteDomain}
              prices={data.subscription?.custom_domain_prices}
              onConnectedChange={setWebsiteDomain}
            />
          </section>
        </>
      )}
    </div>
  );
}
