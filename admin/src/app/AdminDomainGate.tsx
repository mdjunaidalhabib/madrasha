import { useEffect, useState, type ReactNode } from "react";
import { resolveAdminDomain, useAdminDomainStore, type AdminDomain } from "../store/adminDomainStore";
import { useAuthStore } from "../store/authStore";
import { setupBrandIcons } from "../utils/brandIcons";
import { useText } from "@madrasha/shared-ui/src/i18n";
import AdminShellSkeleton from "../components/common/AdminShellSkeleton";

const text = {
  bn: {
    loading: "লোড হচ্ছে…",
    failed: "সংযোগ করা যায়নি। আবার চেষ্টা করুন।",
    retry: "আবার চেষ্টা করুন",
  },
  en: { loading: "Loading…", failed: "Could not connect. Please try again.", retry: "Try again" },
};
/** Only where the dashboard shell will actually appear (not login, password
 * reset or the chrome-less print routes). */
function showsShellSkeleton() {
  const { token, madrasaSlug } = useAuthStore.getState();
  if (!token || !madrasaSlug) return false;
  const path = window.location.pathname;
  return !/^\/(login|forgot-password|reset-password)\b/.test(path) && !/\/print\//.test(path);
}

let bootstrap: Promise<void> | null = null;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** A momentary network/DNS blip should not block the admin: retry briefly,
 * then fall back to the platform login (our own host, the common case)
 * instead of an error screen. */
/* Last answer for THIS origin (localStorage is per origin). On an
   institution's own domain, falling back to "platform host" after a failed
   lookup switched the API to another origin where the refresh cookie does
   not exist, so the next token refresh failed and logged the user out. */
const LAST_DOMAIN_KEY = "ems.adminDomain";
function readLastDomain(): AdminDomain | null | undefined {
  try {
    const raw = localStorage.getItem(LAST_DOMAIN_KEY);
    if (raw == null) return undefined;
    const data = JSON.parse(raw);
    return data?.slug && data?.name ? (data as AdminDomain) : null;
  } catch {
    return undefined;
  }
}
function writeLastDomain(data: AdminDomain | null) {
  try {
    localStorage.setItem(LAST_DOMAIN_KEY, JSON.stringify(data));
  } catch {
    /* optional */
  }
}

async function resolveWithRetry() {
  const delays = [500, 1500];
  for (let i = 0; ; i++) {
    try {
      const institution = await resolveAdminDomain();
      writeLastDomain(institution);
      return institution;
    } catch (error) {
      if (i >= delays.length) {
        const last = readLastDomain();
        const institution = last === undefined ? null : last;
        console.warn("[admin] domain lookup failed; using last known answer", error);
        useAdminDomainStore.setState({ institution });
        return institution;
      }
      await wait(delays[i]);
    }
  }
}
function initialize() {
  if (!bootstrap)
    bootstrap = resolveWithRetry()
      .then((institution) => {
        const auth = useAuthStore.getState();
        if (institution && auth.token && auth.madrasaSlug !== institution.slug) auth.logout();
        setupBrandIcons(institution);
      })
      .catch((error) => {
        bootstrap = null;
        throw error;
      });
  return bootstrap;
}

export default function AdminDomainGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const t = useText(text);
  useEffect(() => {
    let active = true;
    initialize()
      .then(() => {
        if (active) setReady(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  if (ready) return children;
  // A logged-in reload of the panel: show the panel's own skeleton from the
  // very first frame, so the boot reads as one continuous loading state.
  if (!failed && showsShellSkeleton()) return <AdminShellSkeleton />;
  return (
    <div className="flex min-h-screen items-center justify-center p-6 text-center">
      <div role="status">
        <p>{failed ? t.failed : t.loading}</p>
        {failed && (
          <button
            className="mt-4 rounded bg-blue-600 px-4 py-2 text-white"
            onClick={() => {
              setFailed(false);
              setAttempt((value) => value + 1);
            }}
          >
            {t.retry}
          </button>
        )}
      </div>
    </div>
  );
}
