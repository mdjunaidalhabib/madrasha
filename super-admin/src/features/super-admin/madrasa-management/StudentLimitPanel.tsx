import { useState } from "react";
import { AlertTriangle, Ban, ShieldCheck } from "lucide-react";
import { defineText, formatDate, formatNumber, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { setStudentLimitExemption } from "../../../services/superAdminApi";
import type { SubscriptionSnapshot } from "../../../services/subscriptionApi";

const text = defineText({
  bn: {
    warnTitle: (pct: string) => `শিক্ষার্থী সীমার ${pct}% ব্যবহৃত`,
    fullTitle: "শিক্ষার্থী সীমা পূর্ণ — নতুন ভর্তি ও অনুমোদন বন্ধ",
    exemptTitle: (date: string) => `সাময়িক ছাড় চলছে — ${date} পর্যন্ত`,
    usage: (used: string, limit: string, left: string) => `${used} / ${limit} জন · খালি আসন ${left}টি`,
    exemptHint: "ছাড় চলাকালীন সীমার বাইরেও ভর্তি ও অনুমোদন চলবে; মেয়াদ শেষে আবার আটকে যাবে।",
    grant: "সাময়িক ছাড় দিন",
    days: (d: string) => `${d} দিন`,
    remove: "ছাড় তুলে নিন",
    grantConfirmTitle: (d: string) => `${d} দিনের ছাড় দেবেন?`,
    grantConfirmMsg: "এই সময়ে প্রতিষ্ঠানটি সীমার বাইরেও নতুন শিক্ষার্থী ভর্তি ও অনুমোদন করতে পারবে।",
    removeConfirmTitle: "ছাড় তুলে নেবেন?",
    removeConfirmMsg: "সীমা পূর্ণ থাকলে এখনই নতুন ভর্তি ও অনুমোদন বন্ধ হয়ে যাবে।",
    failed: "কাজটি সম্পন্ন হয়নি",
  },
  en: {
    warnTitle: (pct: string) => `${pct}% of the student limit used`,
    fullTitle: "Student limit reached — admissions & approvals stopped",
    exemptTitle: (date: string) => `Temporary exemption active until ${date}`,
    usage: (used: string, limit: string, left: string) => `${used} / ${limit} students · ${left} seat(s) left`,
    exemptHint: "While exempt, admissions and approvals work past the limit; they stop again when it ends.",
    grant: "Grant temporary exemption",
    days: (d: string) => `${d} days`,
    remove: "Remove exemption",
    grantConfirmTitle: (d: string) => `Grant a ${d}-day exemption?`,
    grantConfirmMsg: "During this time the institution can admit and approve students beyond its limit.",
    removeConfirmTitle: "Remove the exemption?",
    removeConfirmMsg: "If the limit is full, new admissions and approvals stop immediately.",
    failed: "Action failed",
  },
});

const DAY_OPTIONS = [7, 15, 30];

/** Super admin view of an institution's student limit: 10% / 5% warnings,
 * full (blocked) state, and a temporary exemption to lift the block. Hidden
 * while usage is comfortably below the limit and no exemption is running. */
export default function StudentLimitPanel({
  madrasaId,
  capacity,
  onChanged,
}: {
  madrasaId: number;
  capacity: SubscriptionSnapshot["student_capacity"];
  onChanged: () => Promise<void> | void;
}) {
  const t = useText(text);
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  if (!capacity || capacity.limit === null) return null;
  const exempt = !capacity.enforced && !!capacity.exempt_until;
  if (capacity.level === "OK" && !exempt) return null;

  const n = (v: number) => formatNumber(v, lang);
  const blocked = capacity.level === "FULL" || capacity.level === "OVER";
  const tone = exempt
    ? "border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100"
    : blocked
      ? "border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-100"
      : "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100";
  const Icon = exempt ? ShieldCheck : blocked ? Ban : AlertTriangle;
  const title = exempt
    ? t.exemptTitle(formatDate(capacity.exempt_until!, lang, { day: "numeric", month: "long", year: "numeric" }))
    : blocked
      ? t.fullTitle
      : t.warnTitle(n(capacity.percent ?? 0));

  const run = (days: number) => {
    useConfirmStore.getState().show({
      title: days ? t.grantConfirmTitle(n(days)) : t.removeConfirmTitle,
      message: days ? t.grantConfirmMsg : t.removeConfirmMsg,
      confirmText: days ? t.grant : t.remove,
      danger: !days,
      onConfirm: async () => {
        setBusy(true);
        try {
          const res = await setStudentLimitExemption(madrasaId, days);
          useToastStore.getState().show(res.message, "success");
          await onChanged();
        } catch (err: any) {
          logger.error("Student limit exemption failed:", err);
          useToastStore.getState().show(err?.response?.data?.message || t.failed, "error");
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const btn =
    "inline-flex h-8 items-center rounded-lg border border-current/20 bg-white/70 px-3 text-xs font-semibold transition hover:bg-white disabled:opacity-50 dark:bg-slate-900/60 dark:hover:bg-slate-900";

  return (
    <section role="status" className={`flex flex-wrap items-start gap-3 rounded-2xl border p-4 text-sm ${tone}`}>
      <Icon size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold">{title}</p>
        <p className="tabular-nums opacity-90">{t.usage(n(capacity.used), n(capacity.limit), n(capacity.remaining ?? 0))}</p>
        <p className="opacity-80">{t.exemptHint}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {exempt ? (
          <button type="button" className={btn} disabled={busy} onClick={() => run(0)}>
            {t.remove}
          </button>
        ) : (
          <>
            <span className="text-xs font-medium">{t.grant}:</span>
            {DAY_OPTIONS.map((d) => (
              <button key={d} type="button" className={btn} disabled={busy} onClick={() => run(d)}>
                {t.days(n(d))}
              </button>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
