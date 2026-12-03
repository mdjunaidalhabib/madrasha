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

/** One real round trip to our own server. /sw.js is never cached (by the
 * worker or the server), so a reply proves the connection works. */
export async function probeConnection() {
  try {
    const response = await fetch(`/sw.js?probe=${Date.now()}`, {
      method: "HEAD",
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(8_000),
    });
    return response.status > 0;
  } catch {
    return false;
  }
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
  /* The offline shell is served after ONE failed page load. The browser
     often still reports onLine=true, so no "online" event ever arrives and
     the banner stayed up forever even after the connection came back.
     Check the connection ourselves until it answers. */
  useEffect(() => {
    if (online || !navigator.onLine) return;
    let stopped = false;
    let timer: number | undefined;
    let delay = 2_000;
    const check = async () => {
      if (stopped) return;
      if (await probeConnection()) {
        if (stopped) return;
        window.__EMS_OFFLINE_SHELL__ = false;
        setOnline(true);
        return;
      }
      delay = Math.min(delay * 2, 30_000);
      timer = window.setTimeout(check, delay);
    };
    void check();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [online]);
  return online || suppressed ? null : (
    <div
      role="status"
      className="fixed inset-x-0 bottom-0 z-[10000] bg-amber-100 px-4 py-2 text-center text-sm text-amber-950 shadow print:hidden"
    >
      {t.offline}
    </div>
  );
}
