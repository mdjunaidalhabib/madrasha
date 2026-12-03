import { create } from "zustand";
import { API_BASE_URL } from "@madrasha/shared-ui/src/services/apiConfig";

/** Set only when the admin panel is opened on an institution's OWN admin
 * domain (super admin -> institution -> admin domain). null = the platform's
 * shared admin host, which always shows EMS branding. */
export type AdminDomain = {
  slug: string;
  name: string;
  logo: string | null;
  address?: string | null;
  institution_type?: string | null;
  /** The institution's public website (its custom domain), if any. */
  website?: string | null;
};
export const useAdminDomainStore = create<{ institution: AdminDomain | null }>(() => ({
  institution: null,
}));

/** The admin server embeds its own lookup result in the page. undefined =
 * not embedded (dev server, or the server's lookup failed) -> ask the API. */
function embeddedAdminDomain(): AdminDomain | null | undefined {
  const content = document
    .querySelector('meta[name="ems-admin-domain"]')
    ?.getAttribute("content");
  if (content == null) return undefined;
  try {
    const data = JSON.parse(content);
    if (data === null) return null;
    if (data?.slug && data?.name) return data as AdminDomain;
  } catch {
    /* fall through to the API */
  }
  return undefined;
}

export async function resolveAdminDomain() {
  const embedded = embeddedAdminDomain();
  if (embedded !== undefined) {
    useAdminDomainStore.setState({ institution: embedded });
    return embedded;
  }
  const response = await fetch(`${API_BASE_URL}/website/resolve-admin-domain`, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Domain lookup failed");
  const { data } = await response.json();
  if (data !== null && (!data?.slug || !data?.name)) throw new Error("Invalid domain response");
  useAdminDomainStore.setState({ institution: data });
  return data as AdminDomain | null;
}
