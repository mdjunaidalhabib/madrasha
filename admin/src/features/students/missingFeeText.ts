import { formatNumber, getLang, getText } from "@madrasha/shared-ui/src/i18n";
import type { FeePreviewSummary } from "../../services/phase2Api";
import { admissionFeeStatusText } from "./AdmissionFeeStatus.text";

/** অনুমোদনের আগের সতর্কবার্তা: যে ভর্তি ফি সেট না থাকায় বিল হবে না। কিছু
 * বাদ না থাকলে (বা পুরোনো backend হলে) খালি। */
export const missingFeeText = (summary: FeePreviewSummary | undefined, single: boolean): string => {
  const missing = summary?.missing_fees ?? [];
  if (!missing.length) return "";
  const t = getText(admissionFeeStatusText);
  if (single) return missing.map((m) => t.confirmOne(m.fee_name, m.class_name ?? "")).join(" ");
  return t.confirmMany(
    missing.map((m) => t.confirmItem(m.fee_name, m.class_name ?? "", formatNumber(m.students, getLang()))).join("; "),
  );
};
