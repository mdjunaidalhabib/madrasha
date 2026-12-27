import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import ActivityLogView, { type ActivityLogParams } from "@madrasha/shared-ui/src/activity/ActivityLogView";
import { activityText } from "@madrasha/shared-ui/src/activity/activity.text";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { cachedGet } from "../../services/api";

const loadFrom = (url: string) => async (params: ActivityLogParams, signal: AbortSignal) =>
  (await cachedGet(url, { params, signal, silent: true })).data;

const loadAll = loadFrom("/activity");
const loadAccounts = loadFrom("/accounts/activity");

/** `scope="accounts"` = হিসাব বিভাগের নিজস্ব লগ: শুধু হিসাব ও পেরোল, accounts.read
 * দিয়ে চলে (/accounts/activity), মডিউল বাছাই লুকানো। */
export default function ActivityPage({ scope }: { scope?: "accounts" } = {}) {
  const t = useText(activityText);
  const accounts = scope === "accounts";
  return (
    <ActivityLogView
      load={accounts ? loadAccounts : loadAll}
      hideModules={accounts}
      header={(refreshButton) => (
        <PageHeader title={accounts ? t.accountsTitle : t.title} actions={refreshButton} />
      )}
    />
  );
}
