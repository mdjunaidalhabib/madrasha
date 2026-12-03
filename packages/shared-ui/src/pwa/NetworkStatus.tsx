import { useEffect, useState, useSyncExternalStore } from "react";
import { useText } from "../i18n";

declare global {
  interface Window {
    __EMS_OFFLINE_SHELL__?: boolean;
  }
}

const text = {
  bn: {
    offline:
      "ইন্টারনেট সংযোগ নেই। নতুন তথ্য দেখতে বা পরিবর্তন সংরক্ষণ করতে সংযোগ প্রয়োজন।",
  },
  en: {
    offline: "You are offline. Reconnect to load current data or save changes.",
  },
};

/* Screens that already explain the offline state themselves (e.g. the
   full-page "no connection" card) suppress the global banner while mounted. */
let suppressors = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const getSuppressed = () => suppressors > 0;

export function useSuppressNetworkBanner() {
  useEffect(() => {
    suppressors += 1;
    listeners.forEach((fn) => fn());
    return () => {
      suppressors -= 1;
      listeners.forEach((fn) => fn());
    };
  }, []);
}

export default function NetworkStatus() {
  const [online, setOnline] = useState(
    navigator.onLine && !window.__EMS_OFFLINE_SHELL__,
  );
  const suppressed = useSyncExternalStore(subscribe, getSuppressed, getSuppressed);
  const t = useText(text);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online || suppressed ? null : (
    <div
      role="status"
      className="fixed inset-x-0 bottom-0 z-[10000] bg-amber-100 px-4 py-2 text-center text-sm text-amber-950 shadow print:hidden"
    >
      {t.offline}
    </div>
  );
}
