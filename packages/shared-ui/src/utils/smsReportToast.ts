import { useToastStore, type ToastType } from "../store/toastStore";
import { defineText, formatNumber, getLang, getText } from "../i18n";

/**
 * Toast for the automatic SMS a request caused (fee payment, admission,
 * result...). The backend counts them in the X-Sms-Report header (see
 * sms-report.ts there); each API client calls this for every response. A call
 * whose page reports its own SMS result opts out with `skipSmsToast`.
 */
declare module "axios" {
  interface AxiosRequestConfig {
    skipSmsToast?: boolean;
  }
}

const smsToastText = defineText({
  bn: {
    sent: (n: string) => `${n}টি SMS পাঠানো হয়েছে`,
    queued: (n: string) => `${n}টি SMS পাঠানো হচ্ছে`,
    failed: (n: string, reason: string) => `${n}টি SMS যায়নি। ${reason}`,
  },
  en: {
    sent: (n) => `${n} SMS sent`,
    queued: (n) => `${n} SMS being sent`,
    failed: (n, reason) => `${n} SMS not sent. ${reason}`,
  },
});

type Kind = "sent" | "queued" | "failed";
const TYPE: Record<Kind, ToastType> = { sent: "success", queued: "info", failed: "error" };
const shown: Partial<Record<Kind, { id: string; count: number }>> = {};

/** While a toast of the same kind is still up, it counts on instead of stacking. */
const show = (kind: Kind, added: number, reason = "") => {
  if (!added) return;
  const store = useToastStore.getState();
  const last = shown[kind];
  const visible = last && store.toasts.some((toast) => toast.id === last.id);
  const count = added + (visible ? last.count : 0);
  const message = getText(smsToastText)[kind](formatNumber(count, getLang()), reason).trim();
  const duration = kind === "failed" ? 8000 : 4000;
  if (visible) {
    store.update(last.id, { message, duration });
    last.count = count;
  } else {
    shown[kind] = { id: store.show(message, TYPE[kind], { duration }), count };
  }
};

export function showSmsReport(res: { headers?: any; config?: { skipSmsToast?: boolean } }) {
  const raw = res.headers?.["x-sms-report"];
  if (!raw || res.config?.skipSmsToast) return;
  try {
    const report = JSON.parse(decodeURIComponent(String(raw)));
    show("sent", Number(report.sent) || 0);
    show("queued", Number(report.queued) || 0);
    show("failed", Number(report.failed) || 0, String(report.reason ?? ""));
  } catch {
    /* an unreadable report must never break the request itself */
  }
}
