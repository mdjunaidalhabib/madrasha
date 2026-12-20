import { useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import PageLoader from "@madrasha/shared-ui/src/components/ui/PageLoader";
import { isPlatformHostUnknown, isPlatformRootHost } from "../../utils/platformHost";
import { resolveDomainToSlug } from "../../services/domainResolve";

/** EMS marketing pages other than "/" (e.g. /demo) exist only on the
 * platform's own host. On an institution's domain they fall back to "/",
 * which RootRoute turns into that institution's website. */
export default function PlatformPageGate({ children }: { children: ReactNode }) {
  const unknownHost = isPlatformHostUnknown();
  const onPlatformHost = isPlatformRootHost() && !unknownHost;
  const [state, setState] = useState<"loading" | "platform" | "other">(
    onPlatformHost ? "platform" : "loading",
  );

  useEffect(() => {
    if (onPlatformHost) return;
    let cancelled = false;
    resolveDomainToSlug().then((slug) => {
      if (!cancelled) setState(!slug && unknownHost ? "platform" : "other");
    });
    return () => {
      cancelled = true;
    };
  }, [onPlatformHost, unknownHost]);

  if (state === "loading") return <PageLoader />;
  if (state === "other") return <Navigate to="/" replace />;
  return <>{children}</>;
}
