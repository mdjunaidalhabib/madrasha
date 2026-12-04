import { normalizeHost } from "../../../shared/utils/host.util";

export type DomainKind = "website" | "admin";

/** Coolify v4 API settings - all env, never stored in the DB or sent to a
 * browser. Unset = manual mode (operator adds the domain in Coolify). */
export function coolifyConfig() {
  const url = (process.env.COOLIFY_DASHBOARD_URL || "").trim().replace(/\/+$/, "");
  const token = (process.env.COOLIFY_API_TOKEN || "").trim();
  const apps: Record<DomainKind, string> = {
    website: (process.env.COOLIFY_PUBLIC_WEBSITE_APP_UUID || "").trim(),
    admin: (process.env.COOLIFY_ADMIN_PANEL_APP_UUID || "").trim(),
  };
  // redeploy (default) = rebuild, which regenerates the proxy routing/SSL
  // labels. A plain restart was seen in production to keep the OLD labels
  // (new domain -> Coolify "Site not available"), so restart is opt-in only.
  const applyMode = process.env.COOLIFY_AFTER_DOMAIN_CHANGE === "restart" ? "restart" : "deploy";
  return { url, token, apps, applyMode, enabled: (kind: DomainKind) => Boolean(url && token && apps[kind]) };
}

/** Coolify keeps an app's domains as one comma-separated "fqdn" string. */
export function parseFqdn(fqdn: unknown): string[] {
  return String(fqdn || "")
    .split(",")
    .map((d) => d.trim())
    .filter(Boolean);
}

export function withDomain(domains: string[], host: string) {
  return domains.some((d) => normalizeHost(d) === host) ? domains : [...domains, `https://${host}`];
}

export function withoutDomain(domains: string[], host: string) {
  return domains.filter((d) => normalizeHost(d) !== host);
}

export class CoolifyError extends Error {}

export class CoolifyClient {
  constructor(private readonly config = coolifyConfig()) {}

  private async call(path: string, init: RequestInit = {}) {
    const response = await fetch(`${this.config.url}/api/v1${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.config.token}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(20_000),
    }).catch((error) => {
      throw new CoolifyError(`Coolify unreachable: ${(error as Error).message}`);
    });
    const text = await response.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    if (!response.ok) {
      const message = typeof body === "object" && body ? body.message || JSON.stringify(body.errors || body) : text;
      throw new CoolifyError(`Coolify ${response.status}: ${String(message).slice(0, 300)}`);
    }
    return body;
  }

  async domains(uuid: string) {
    return parseFqdn((await this.call(`/applications/${uuid}`))?.fqdn);
  }

  private async setDomains(uuid: string, domains: string[]) {
    await this.call(`/applications/${uuid}`, { method: "PATCH", body: JSON.stringify({ domains: domains.join(",") }) });
    // Proxy labels (routing + Let's Encrypt) are only rebuilt when the
    // container is recreated.
    if (this.config.applyMode === "deploy") await this.call(`/deploy?uuid=${encodeURIComponent(uuid)}&force=false`);
    else await this.call(`/applications/${uuid}/restart`);
  }

  /** Adds the domain unless already present. true = changed (app restarting). */
  async addDomain(kind: DomainKind, host: string) {
    const uuid = this.config.apps[kind];
    const current = await this.domains(uuid);
    const next = withDomain(current, host);
    if (next === current) return false;
    await this.setDomains(uuid, next);
    return true;
  }

  async removeDomain(kind: DomainKind, host: string) {
    const uuid = this.config.apps[kind];
    const current = await this.domains(uuid);
    const next = withoutDomain(current, host);
    if (next.length === current.length) return false;
    await this.setDomains(uuid, next);
    return true;
  }
}
