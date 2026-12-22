import { useTenantSlug } from "../../utils/useTenantSlug";
import { useDonorSessionStore } from "./donorPortalSession";
import type { DonorPortalConfig } from "./donorPortal.types";

/** The loaded /config (only meaningful below DonorPortalGate). */
export function useDonorConfig(): DonorPortalConfig | null {
  const slug = useTenantSlug();
  const state = useDonorSessionStore((s) => s.configs[slug]);
  return state?.status === "ready" ? state.config : null;
}

/** Members on the signed-in phone (loaded by DonorLayout from /me); undefined while loading. */
export function useDonorMembers() {
  const slug = useTenantSlug();
  return useDonorSessionStore((s) => s.members[slug]);
}
