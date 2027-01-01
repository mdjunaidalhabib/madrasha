import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { formatCurrency, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import {
  studentFeeDiscountApi,
  type AdmissionFeeStatus,
  type AdmissionFeeStatusRow,
} from "../../services/phase2Api";
import { admissionFeeStatusText } from "./AdmissionFeeStatus.text";

/* কোন ভর্তি ফি কেন বিল হয়েছে / হয়নি। হিসাব backend admissionFeeStatus-এর;
 * না পেলে কিছুই দেখায় না - এটা শুধু তথ্য, কোনো কাজ আটকায় না। */

const useAdmissionFeeStatus = (studentId: string | number | null | undefined, revision?: unknown) => {
  const [status, setStatus] = useState<AdmissionFeeStatus | null>(null);
  useEffect(() => {
    let current = true;
    setStatus(null);
    if (!studentId) return;
    studentFeeDiscountApi
      .status(Number(studentId))
      .then((res) => {
        if (current) setStatus(res.data?.data ?? null);
      })
      .catch((err) => logger.error("LOAD ADMISSION FEE STATUS ERROR:", err));
    return () => {
      current = false;
    };
  }, [studentId, revision]);
  return status;
};

const FeeSetupLink = () => {
  const t = useText(admissionFeeStatusText);
  return (
    <Link to="/fee-management" className="font-semibold text-blue-700 underline dark:text-blue-400">
      {t.openFeeSetup}
    </Link>
  );
};

/** অনুমোদনের আগে: প্রযোজ্য ভর্তি ফি সেট না থাকলে সতর্কতা, নইলে কিছু না। */
export const AdmissionFeeWarning = ({ studentId }: { studentId: string | number }) => {
  const t = useText(admissionFeeStatusText);
  const status = useAdmissionFeeStatus(studentId);
  const missing = status?.fees.filter((fee) => fee.warn) ?? [];
  if (!status || !missing.length) return null;
  return (
    <div
      role="alert"
      className="mt-2 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
    >
      <AlertTriangle size={16} className="mt-0.5 shrink-0" />
      <div>
        {missing.map((fee) => (
          <p key={fee.name}>{t.warning(t.kind[status.student_kind], fee.name, status.class_name ?? "")}</p>
        ))}
        <FeeSetupLink />
      </div>
    </div>
  );
};

/** শিক্ষার্থীর ফি পেজে: প্রতিটা ভর্তি ফি-র অবস্থা ও কারণ। */
export const AdmissionFeeStatusCard = ({
  studentId,
  revision,
  canManage = false,
}: {
  studentId: string | number | null | undefined;
  /** বদলালে আবার লোড হয় (যেমন ইনভয়েস তালিকা) */
  revision?: unknown;
  canManage?: boolean;
}) => {
  const t = useText(admissionFeeStatusText);
  const lang = useLang();
  const status = useAdmissionFeeStatus(studentId, revision);
  if (!status || !status.fees.length) return null;

  const reason = (fee: AdmissionFeeStatusRow) => {
    const amount = formatCurrency(fee.amount ?? 0, lang);
    switch (fee.status) {
      case "BILLED":
        return t.billed(amount);
      case "SET":
        return status.approved ? t.setNotBilled(amount) : t.setPending(amount);
      case "NOT_SET":
        return t.notSet(status.class_name ?? "", localizeDigits(status.session_name, lang));
      case "EXEMPT":
        return t.exempt;
      case "OFF":
        return t.off;
      default:
        return status.student_kind === "NEW" ? t.notForNew : t.notForOld;
    }
  };

  return (
    <div className="rounded-2xl border bg-white px-5 py-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t.title}</h2>
        <span className="text-sm text-slate-600 dark:text-slate-300">
          {t.kindLabel} <b>{t.kind[status.student_kind]}</b>
        </span>
      </div>
      <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-800">
        {status.fees.map((fee) => (
          <li key={fee.name} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2">
            <span className="font-medium text-slate-800 dark:text-slate-200">{fee.name}</span>
            <span className={fee.warn ? "font-medium text-amber-700 dark:text-amber-400" : "text-slate-600 dark:text-slate-400"}>
              {reason(fee)}
              {fee.warn && canManage && (
                <>
                  {" · "}
                  <FeeSetupLink />
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
