import { useEffect, useState } from "react";
import { feeStructureApi } from "../../services/phase2Api";
import { logger } from "@madrasha/shared-ui/src/utils/logger";

export type SyncableQuery = {
  session_id: number;
  name: string;
  fee_type: string;
  exam_id?: number | null;
  class_id?: number | null;
  division_id?: number | null;
};

/** এই ফি-র কয়টা পুরো অপরিশোধিত ইনভয়েস আছে (backend countSyncableInvoices) -
 * "অপরিশোধিত ইনভয়েসও আপডেট করুন" অপশন শুধু তখনই দেখানো হয়। null = এখনো
 * জানা নেই (লোড হচ্ছে / কোয়েরি নেই)। ব্যর্থ হলে -1: অপশন দেখানো হয় (নিরাপদ), সংখ্যা নয়। */
export function useSyncableCount(query: SyncableQuery | null): number | null {
  const key = query ? JSON.stringify(query) : "";
  const [result, setResult] = useState<{ key: string; count: number } | null>(null);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    feeStructureApi
      .syncableCount(JSON.parse(key) as SyncableQuery)
      .then((res) => {
        if (!cancelled) setResult({ key, count: Number(res.data?.data?.count ?? 0) });
      })
      .catch((err) => {
        logger.error("SYNCABLE INVOICE COUNT ERROR:", err);
        if (!cancelled) setResult({ key, count: -1 });
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return result && result.key === key ? result.count : null;
}
