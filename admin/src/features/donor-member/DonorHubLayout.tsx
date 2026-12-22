import { Navigate, useParams } from "react-router-dom";
import { useText } from "@madrasha/shared-ui/src/i18n";
import AttendanceHubLayout from "../attendance/AttendanceHubLayout";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import { DONOR_HUBS, DONOR_HUB_KEYS, donorHubText, type DonorHubKey } from "./donorHubs";

/** Inner menu shell of one দাতা সদস্য group (same look as the উপস্থিতি hubs /
 * settings-style menu). Pathless layout route - page URLs never change. */
export default function DonorHubLayout({ hub }: { hub: DonorHubKey }) {
  const t = useText(donorHubText);
  const def = DONOR_HUBS[hub];
  return (
    <AttendanceHubLayout
      title={t.hubs[hub]}
      menuTitle={`${t.hubs[hub]} ${t.menu}`}
      icon={def.icon}
      items={def.items.map((item) => ({ path: item.path, label: t.items[item.label], icon: item.icon, permission: item.permission }))}
    />
  );
}

/** /donor-members/hub/:hub - the group's sidebar entry: opens the first page of
 * the group this user may see. */
export function DonorHubRedirect() {
  const { hub } = useParams();
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const def = DONOR_HUB_KEYS.includes(hub as DonorHubKey) ? DONOR_HUBS[hub as DonorHubKey] : null;
  const first = def?.items.find((item) => item.permission.some((p) => hasPermission(user, permissions, p)));
  return <Navigate to={first ? `/${first.path}` : "/unauthorized"} replace />;
}
