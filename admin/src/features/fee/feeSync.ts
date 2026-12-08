import { formatNumber, getLang, getText } from "@madrasha/shared-ui/src/i18n";
import type { FeeStructureSaveResult } from "../../services/phase2Api";
import type { Session } from "../../services/sessionApi";
import { sessionMonths } from "./feeMatrix";
import { feeSummaryText } from "./FeeSummary.text";

/* মাঝ-সেশনে পরিবর্তন (InvoiceSyncFields) আর সংরক্ষণের টোস্ট - কম্পোনেন্ট
 * ফাইলের বাইরে, যাতে fast refresh ঠিক থাকে। */

export type InvoiceSyncValue = { apply: boolean; fromMonth: string };

export const defaultSyncValue = (session?: Pick<Session, "startDate" | "endDate"> | null): InvoiceSyncValue => {
  const months = session ? sessionMonths(session) : [];
  return { apply: false, fromMonth: months[months.length - 1] ?? "" };
};

/** API payload for the chosen option (see backend FeeService.syncUnpaidInvoices). */
export const syncPayload = (value: InvoiceSyncValue, monthly: boolean) =>
  value.apply
    ? { apply_to_unpaid: true, ...(monthly && value.fromMonth ? { from_month: value.fromMonth } : {}) }
    : {};

/** "সংরক্ষণ হয়েছে — …" toast from what the server did. */
export const savedMessage = (sync: FeeStructureSaveResult["sync"] | undefined, invoicesCreated: number) => {
  const t = getText(feeSummaryText);
  const n = (v: number) => formatNumber(v, getLang());
  const parts = [
    sync?.updated ? t.partUpdated(n(sync.updated)) : "",
    sync?.removed ? t.partRemoved(n(sync.removed)) : "",
    invoicesCreated ? t.partCreated(n(invoicesCreated)) : "",
  ].filter(Boolean);
  return parts.length ? t.savedDetail(parts.join(", ")) : t.saved;
};
