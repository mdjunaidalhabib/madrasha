import { useEffect, useState } from "react";
import { AlertTriangle, HandCoins, HeartHandshake, UserPlus } from "lucide-react";
import StatTile from "@madrasha/shared-ui/src/components/ui/StatTile";
import { formatCurrency, getLang, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { donorMemberApi } from "../../services/donorMemberApi";
import type { DonorSummary } from "../donor-member/donorMember.types";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import { dashboardText } from "./dashboard.text";

/** দাতা সদস্য module active for this tenant AND the user may read its summary. */
export function useDonorSummaryVisible() {
  const modules = useAuthStore((s) => s.modules);
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const moduleOn = modules.some((m: any) => (typeof m === "string" ? m : m?.key ?? m?.key_name) === "donor_member");
  return moduleOn && hasPermission(user, permissions, "donor_member.read");
}

/**
 * ড্যাশবোর্ডের "দাতা সদস্য" সারি: সক্রিয় সদস্য, এ মাসের আদায় (লক্ষ্যের কত %),
 * মোট বকেয়া, এ মাসে নতুন সদস্য। নিজের ডাটা নিজে আনে - ব্যর্থ হলে চুপচাপ
 * লুকিয়ে যায়, মূল ড্যাশবোর্ড কখনো আটকায় না।
 */
export default function DonorSummaryTiles({ refreshKey, onUnavailable }: { refreshKey: number; onUnavailable: () => void }) {
  const t = useText(dashboardText);
  const lang = useLang();
  const [data, setData] = useState<DonorSummary | null>(null);

  useEffect(() => {
    let alive = true;
    donorMemberApi
      .summary()
      .then((summary) => alive && setData(summary))
      .catch(() => alive && onUnavailable());
    return () => {
      alive = false;
    };
    // onUnavailable is a stable setter wrapper from the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  if (!data) {
    return (
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <StatTile key={i} label="" value="" loading size="sm" />
        ))}
      </div>
    );
  }

  const pct = data.monthTarget > 0 ? Math.min(100, Math.round((data.monthCollected / data.monthTarget) * 100)) : 0;
  const target = formatCurrency(data.monthTarget, getLang());

  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      <StatTile
        label={t.donorActive}
        value={data.activeMembers}
        tone="indigo"
        to="/donor-members?status=ACTIVE"
        size="sm"
        icon={<HeartHandshake className="h-5 w-5" strokeWidth={1.75} />}
      />
      <StatTile
        label={t.donorMonthCollected}
        value={data.monthCollected}
        variant="currency"
        tone="emerald"
        subLabel={data.monthTarget > 0 ? t.donorTargetSub(target, localizeDigits(pct, lang)) : t.donorNoTarget}
        to="/donor-members/reports/collection"
        size="sm"
        icon={<HandCoins className="h-5 w-5" strokeWidth={1.75} />}
      />
      <StatTile
        label={t.donorTotalDue}
        value={data.totalDue}
        variant="currency"
        tone="rose"
        to="/donor-members/reports/dues"
        size="sm"
        icon={<AlertTriangle className="h-5 w-5" strokeWidth={1.75} />}
      />
      <StatTile
        label={t.donorNewThisMonth}
        value={data.newThisMonth}
        tone="amber"
        to="/donor-members"
        size="sm"
        icon={<UserPlus className="h-5 w-5" strokeWidth={1.75} />}
      />
    </div>
  );
}
