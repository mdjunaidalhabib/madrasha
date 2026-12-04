import api from "./adminApi";

export type DomainKind = "website" | "admin";

export type DomainSetupStatus = {
  target_ips: string[];
  automation: Record<DomainKind, boolean>;
  website: { domain: string | null; record_name?: string };
  admin: { domain: string | null; record_name?: string };
};

export type DomainVerifyResult = {
  domain: string;
  record: { type: "A"; name: string; values: string[] };
  dns: { ok: boolean; found_a: string[]; found_aaaa: string[]; expected: string[]; stray_aaaa: boolean };
  server: { mode: "coolify" | "manual"; ok: boolean; changed: boolean; error: string | null };
  ssl: { ok: boolean; error_code?: string };
  connected: boolean;
  changed: boolean;
};

export async function getDomainSetup(madrasaId: number): Promise<DomainSetupStatus> {
  return (await api.get(`/super/madrasas/${madrasaId}/domain-setup`)).data.data;
}

export async function verifyDomain(madrasaId: number, kind: DomainKind, domain: string, force = false): Promise<DomainVerifyResult> {
  return (await api.post(`/super/madrasas/${madrasaId}/domain-setup/${kind}/verify`, { domain, force })).data.data;
}

export type DomainDisconnectResult = { disconnected: boolean; server_removed: boolean; server_error: string | null };

/** domain = an unsaved attempt to take off the Coolify app (ignored when a domain is saved). */
export async function disconnectDomain(madrasaId: number, kind: DomainKind, domain?: string): Promise<DomainDisconnectResult> {
  return (await api.delete(`/super/madrasas/${madrasaId}/domain-setup/${kind}`, { params: domain ? { domain } : undefined })).data.data;
}

/** Asks Coolify to redeploy the app (when an automatic redeploy failed). */
export async function redeployDomainApp(madrasaId: number, kind: DomainKind) {
  return (await api.post(`/super/madrasas/${madrasaId}/domain-setup/${kind}/redeploy`)).data.data;
}
