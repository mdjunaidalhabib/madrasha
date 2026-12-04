import { prisma } from "../../../shared/database/prisma";
import { BadRequestError, NotFoundError } from "../../../shared/errors";
import { t } from "../../../shared/i18n";
import { logger } from "../../../shared/logger/logger";
import { subscriptionsRepository } from "../subscriptions.repository";
import { MADRASA_ACTIVITY } from "../superadmin.constants";
import { CoolifyClient, CoolifyError, coolifyConfig, type DomainKind } from "./coolify.client";
import { checkDns, checkHttps, cleanHostname, dnsRecordName, targetIps, type HttpsCheck } from "./domain-dns";

const FIELD = { website: "customDomain", admin: "adminDomain" } as const;

export function parseKind(value: unknown): DomainKind {
  if (value === "website" || value === "admin") return value;
  throw new BadRequestError(t({ bn: "ডোমেইনের ধরন সঠিক নয়।", en: "Invalid domain kind." }));
}

/**
 * One-click custom domain setup for the super admin.
 *
 * verify() is stateless and idempotent - the UI calls it repeatedly while
 * waiting: DNS -> add to the Coolify app (proxy + Let's Encrypt) -> HTTPS
 * answers with a trusted certificate -> only THEN is the domain saved on the
 * institution. Saving last matters: a saved website domain immediately
 * redirects the platform URL there, which must not happen before SSL works.
 */
/** Domains saved on a Coolify app whose redeploy call failed - retried on the
 * next verify (in-memory; the manual "redeploy" button covers a restart). */
const pendingApply = new Set<string>();
/** Last automatic redeploy per kind:host, so polling cannot loop redeploys. */
const lastAutoApply = new Map<string, number>();
const AUTO_APPLY_GAP_MS = 10 * 60_000;

export class DomainSetupService {
  constructor(private readonly coolify = () => new CoolifyClient()) {}

  /** Manual "redeploy the app now" from the super admin panel. */
  async redeploy(madrasaId: number, kind: DomainKind) {
    await this.madrasa(madrasaId);
    if (!coolifyConfig().enabled(kind)) {
      throw new BadRequestError(t({ bn: "Coolify env সেট করা নেই।", en: "Coolify env is not configured." }));
    }
    try {
      await this.coolify().apply(kind);
    } catch (error) {
      throw new BadRequestError(error instanceof CoolifyError ? error.message : "Coolify request failed");
    }
    for (const key of pendingApply) if (key.startsWith(`${kind}:`)) pendingApply.delete(key);
    return { redeploying: true };
  }

  private async madrasa(id: number) {
    const row = await prisma.madrasa.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, customDomain: true, adminDomain: true },
    });
    if (!row) throw new NotFoundError();
    return row;
  }

  private async log(madrasaId: number, details: string) {
    await prisma.$transaction((tx) =>
      subscriptionsRepository.log(tx as any, madrasaId, MADRASA_ACTIVITY.DOMAIN_UPDATED, madrasaId, details),
    );
  }

  async status(madrasaId: number) {
    const madrasa = await this.madrasa(madrasaId);
    const config = coolifyConfig();
    const ips = await targetIps();
    const describe = (host: string | null) => (host ? { domain: host, record_name: dnsRecordName(host) } : { domain: null });
    return {
      target_ips: ips,
      automation: { website: config.enabled("website"), admin: config.enabled("admin") },
      website: describe(madrasa.customDomain),
      admin: describe(madrasa.adminDomain),
    };
  }

  async verify(madrasaId: number, kind: DomainKind, input: { domain?: unknown; force?: unknown }) {
    const host = cleanHostname(input.domain);
    if (!host) throw new BadRequestError(t({ bn: "সঠিক ডোমেইন দিন, যেমন school.com", en: "Enter a valid domain, e.g. school.com" }));
    const force = input.force === true;
    const madrasa = await this.madrasa(madrasaId);
    const otherKind: DomainKind = kind === "website" ? "admin" : "website";
    if (madrasa[FIELD[otherKind]] === host) {
      throw new BadRequestError(t({ bn: "ওয়েবসাইট ও অ্যাডমিন প্যানেলের জন্য আলাদা ডোমেইন দিন।", en: "Use separate domains for the website and admin panel." }));
    }
    const taken = await prisma.madrasa.findFirst({
      where: { id: { not: madrasaId }, OR: [{ customDomain: host }, { adminDomain: host }] },
      select: { id: true },
    });
    if (taken) throw new BadRequestError(t({ bn: "ডোমেইনটি অন্য প্রতিষ্ঠানে যুক্ত আছে।", en: "This domain is connected to another institution." }));

    const expected = await targetIps();
    const dns = await checkDns(host, expected);
    const result = {
      domain: host,
      record: { type: "A", name: dnsRecordName(host), values: expected },
      dns,
      server: { mode: coolifyConfig().enabled(kind) ? ("coolify" as const) : ("manual" as const), ok: false, changed: false, error: null as string | null },
      ssl: { ok: false } as HttpsCheck,
      connected: madrasa[FIELD[kind]] === host,
      /** Something was actually changed (Coolify app or saved domain). */
      changed: false,
    };
    if (!dns.ok && !force) return result;

    if (result.server.mode === "coolify") {
      const pendingKey = `${kind}:${host}`;
      try {
        const client = this.coolify();
        result.server.changed = await client.addDomain(kind, host);
        // Domain already on the app, but our last redeploy failed: retry it,
        // otherwise the proxy would never learn the domain.
        if (!result.server.changed && pendingApply.has(pendingKey)) {
          await client.apply(kind);
          result.server.changed = true;
        }
        pendingApply.delete(pendingKey);
        result.server.ok = true;
        result.changed = result.server.changed;
      } catch (error) {
        if (error instanceof CoolifyError && error.stage === "deploy") pendingApply.add(pendingKey);
        result.server.error = error instanceof CoolifyError ? error.message : "Coolify request failed";
        logger.warn(`[domain-setup] coolify add failed for ${host}: ${result.server.error}`);
        if (!force) return result;
      }
    }

    // A just-restarted app has no certificate yet - don't waste 10s probing.
    result.ssl = result.server.changed ? { ok: false, error_code: "RESTARTING" } : await checkHttps(host);

    // Domain already on the Coolify app but still no SSL and nothing is
    // deploying: the app was never redeployed after the domain was added
    // (e.g. an older restart-only attempt). Redeploy it ourselves, at most
    // once per AUTO_APPLY_GAP_MS per domain.
    if (result.server.mode === "coolify" && result.server.ok && !result.server.changed && !result.ssl.ok) {
      const key = `${kind}:${host}`;
      const last = lastAutoApply.get(key) ?? 0;
      if (Date.now() - last > AUTO_APPLY_GAP_MS) {
        const client = this.coolify();
        if ((await client.isDeploying(kind)) !== true) {
          try {
            lastAutoApply.set(key, Date.now());
            await client.apply(kind);
            result.server.changed = true;
            result.changed = true;
            result.ssl = { ok: false, error_code: "RESTARTING" };
          } catch (error) {
            result.server.error = error instanceof CoolifyError ? error.message : "Coolify request failed";
            logger.warn(`[domain-setup] auto redeploy failed for ${host}: ${result.server.error}`);
          }
        }
      }
    }
    if (result.server.mode === "manual") result.server.ok = result.ssl.ok;
    if (!result.ssl.ok && !force) return result;

    if (!result.connected) {
      const previous = madrasa[FIELD[kind]];
      await prisma.madrasa.update({ where: { id: madrasaId }, data: { [FIELD[kind]]: host } });
      result.connected = true;
      result.changed = true;
      await this.log(madrasaId, JSON.stringify({ kind, domain: host, previous, force }));
      if (previous && previous !== host) void this.release(kind, previous);
    }
    return result;
  }

  /**
   * Clears the saved domain (if any) AND removes it from the Coolify app.
   * `domain` covers an attempt that reached Coolify but was never saved
   * (SSL not ready yet) - otherwise that domain would linger on the app.
   */
  async disconnect(madrasaId: number, kind: DomainKind, domain?: unknown) {
    const madrasa = await this.madrasa(madrasaId);
    const saved = madrasa[FIELD[kind]];
    const host = saved || cleanHostname(domain);
    if (!host) return { disconnected: false, server_removed: false, server_error: null };
    if (saved) {
      await prisma.madrasa.update({ where: { id: madrasaId }, data: { [FIELD[kind]]: null } });
      await this.log(madrasaId, JSON.stringify({ kind, domain: null, previous: saved }));
    }
    const server = await this.release(kind, host);
    return { disconnected: Boolean(saved), server_removed: server.removed, server_error: server.error };
  }

  /** Removes a domain from the Coolify app unless another institution uses it. */
  async release(kind: DomainKind, host: string): Promise<{ removed: boolean; error: string | null }> {
    if (!coolifyConfig().enabled(kind)) return { removed: false, error: null };
    const inUse = await prisma.madrasa.findFirst({
      where: { deletedAt: null, OR: [{ customDomain: host }, { adminDomain: host }] },
      select: { id: true },
    });
    if (inUse) return { removed: false, error: null };
    try {
      return { removed: await this.coolify().removeDomain(kind, host), error: null };
    } catch (error) {
      const message = error instanceof CoolifyError ? error.message : "Coolify request failed";
      logger.warn(`[domain-setup] coolify remove failed for ${host}: ${message}`);
      return { removed: false, error: message };
    }
  }
}

export const domainSetupService = new DomainSetupService();
