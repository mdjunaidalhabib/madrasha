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

export class CoolifyError extends Error {
  /** "deploy" = the domain list WAS saved on Coolify but the redeploy call failed. */
  constructor(message: string, readonly stage: "domains" | "deploy" = "domains", readonly status?: number) {
    super(message);
  }
}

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
      const hint = response.status === 401 || response.status === 403 ? " (check the API token and its permissions: write + deploy)" : "";
      throw new CoolifyError(`Coolify ${response.status}: ${String(message).slice(0, 300)}${hint}`, "domains", response.status);
    }
    return body;
  }

  async domains(uuid: string) {
    return parseFqdn((await this.call(`/applications/${uuid}`))?.fqdn);
  }

  /** Recreates the app's container so the proxy picks up its domain list
   * (routing + Let's Encrypt). Needs the token's "deploy" permission. */
  async apply(kind: DomainKind) {
    const uuid = this.config.apps[kind];
    const path = this.config.applyMode === "deploy"
      ? `/deploy?uuid=${encodeURIComponent(uuid)}&force=false`
      : `/applications/${uuid}/restart`;
    try {
      // Newer Coolify accepts only POST here (405 "changed to a POST request");
      // older versions only GET - try POST first, fall back on 405.
      try {
        await this.call(path, { method: "POST" });
      } catch (error) {
        if (!(error instanceof CoolifyError && error.status === 405)) throw error;
        await this.call(path, { method: "GET" });
      }
    } catch (error) {
      throw new CoolifyError((error as Error).message, "deploy");
    }
  }

  /** true = a deployment of this app is queued/running; null = unknown
   * (older Coolify without the per-app deployments endpoint). */
  async isDeploying(kind: DomainKind): Promise<boolean | null> {
    try {
      const body = await this.call(`/deployments/applications/${this.config.apps[kind]}?skip=0&take=5`);
      const list: any[] = Array.isArray(body) ? body : Array.isArray(body?.deployments) ? body.deployments : [];
      return list.some((d) => ["queued", "in_progress"].includes(String(d?.status)));
    } catch {
      return null;
    }
  }

  private async setDomains(kind: DomainKind, domains: string[]) {
    await this.call(`/applications/${this.config.apps[kind]}`, { method: "PATCH", body: JSON.stringify({ domains: domains.join(",") }) });
    await this.apply(kind);
  }

  /** Adds the domain unless already present. true = changed (app restarting). */
  async addDomain(kind: DomainKind, host: string) {
    const uuid = this.config.apps[kind];
    const current = await this.domains(uuid);
    const next = withDomain(current, host);
    if (next === current) return false;
    await this.setDomains(kind, next);
    return true;
  }

  async removeDomain(kind: DomainKind, host: string) {
    const uuid = this.config.apps[kind];
    const current = await this.domains(uuid);
    const next = withoutDomain(current, host);
    if (next.length === current.length) return false;
    await this.setDomains(kind, next);
    return true;
  }
}
