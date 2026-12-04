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
export class DomainSetupService {
  constructor(private readonly coolify = () => new CoolifyClient()) {}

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
      try {
        result.server.changed = await this.coolify().addDomain(kind, host);
        result.server.ok = true;
        result.changed = result.server.changed;
      } catch (error) {
        result.server.error = error instanceof CoolifyError ? error.message : "Coolify request failed";
        logger.warn(`[domain-setup] coolify add failed for ${host}: ${result.server.error}`);
        if (!force) return result;
      }
    }

    // A just-restarted app has no certificate yet - don't waste 10s probing.
    result.ssl = result.server.changed ? { ok: false, error_code: "RESTARTING" } : await checkHttps(host);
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

  async disconnect(madrasaId: number, kind: DomainKind) {
    const madrasa = await this.madrasa(madrasaId);
    const host = madrasa[FIELD[kind]];
    if (!host) return { disconnected: false };
    await prisma.madrasa.update({ where: { id: madrasaId }, data: { [FIELD[kind]]: null } });
    await this.log(madrasaId, JSON.stringify({ kind, domain: null, previous: host }));
    await this.release(kind, host);
    return { disconnected: true };
  }

  /** Best effort: a stale domain left on the Coolify app is harmless. */
  private async release(kind: DomainKind, host: string) {
    if (!coolifyConfig().enabled(kind)) return;
    try {
      await this.coolify().removeDomain(kind, host);
    } catch (error) {
      logger.warn(`[domain-setup] coolify remove failed for ${host}: ${(error as Error).message}`);
    }
  }
}

export const domainSetupService = new DomainSetupService();
