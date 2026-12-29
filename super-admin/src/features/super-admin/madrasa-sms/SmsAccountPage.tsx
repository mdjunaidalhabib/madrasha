import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { formatDateTime, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { madrasaSmsApi } from "../../../services/madrasaSmsApi";
import { StatusBadge } from "../billing/billingHelpers";
import { billingText } from "../billing/billing.text";
import { madrasaSmsText } from "./madrasaSms.text";
import { Empty, LoadFailed, panel, taka, useSmsPage } from "./smsUi";

type Account = Awaited<ReturnType<typeof madrasaSmsApi.account>>;

export default function SmsAccountPage() {
  const t = useText(madrasaSmsText);
  const tb = useText(billingText);
  const lang = useLang();
  // A new `overview` means the balance was changed: read the ledger again too.
  const { madrasaId, overview } = useSmsPage();
  const [data, setData] = useState<Account | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setData(await madrasaSmsApi.account(madrasaId));
    } catch (err) {
      logger.error("Load institution SMS account failed:", err);
      setFailed(true);
    }
  }, [madrasaId]);

  useEffect(() => {
    void load();
  }, [load, overview]);

  if (failed) return <LoadFailed onRetry={() => void load()} />;
  if (!data) return <SkeletonList items={5} />;

  const when = (value: string) =>
    formatDateTime(value, lang, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    <>
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.requests}</h2>
          {data.requests.some((r) => r.status === "PENDING") && (
            <Link to="/billing/requests" className="text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300">{t.review}</Link>
          )}
        </div>
        {data.requests.length === 0 ? (
          <Empty>{t.noRequests}</Empty>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {data.requests.map((r) => (
              <Row
                key={r.id}
                title={r.package?.name ?? tb.anyAmount}
                amount={taka(r.amount)}
                details={[r.paymentMethodLabel, r.transactionRef && `${tb.ref}: ${r.transactionRef}`, r.note, r.reviewNote]}
                date={when(r.createdAt)}
                badge={<StatusBadge status={r.status} />}
              />
            ))}
          </ul>
        )}
      </section>

      <section className={panel}>
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.topUps}</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t.topUpsHint}</p>
        {data.topUps.length === 0 ? (
          <Empty>{t.noTopUps}</Empty>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {data.topUps.map((row) => (
              <Row
                key={row.id}
                title={[t.types[row.type] ?? row.type, row.package?.name].filter(Boolean).join(" · ")}
                amount={row.balanceDelta != null ? `${Number(row.balanceDelta) > 0 ? "+" : ""}${taka(row.balanceDelta)}` : row.amount != null ? taka(row.amount) : "—"}
                details={[row.balanceAfterAmount != null && `${t.balanceAfter}: ${taka(row.balanceAfterAmount)}`, row.note]}
                date={when(row.createdAt)}
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Row({ title, amount, details, date, badge }: { title: string; amount: string; details: (string | false | null | undefined)[]; date: string; badge?: ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-4 py-3 text-sm">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900 dark:text-slate-100">{title}{badge}</p>
        <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">{details.filter(Boolean).join(" · ")}</p>
      </div>
      <div className="shrink-0 text-end">
        <p className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{amount}</p>
        <p className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">{date}</p>
      </div>
    </li>
  );
}
