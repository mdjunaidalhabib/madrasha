import { Resolver } from "node:dns/promises";
import { normalizeHost } from "../../../shared/utils/host.util";

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Bare, valid hostname ("www.example.com") or "" - same rules the
 * institution edit form already enforces for admin domains. */
export function cleanHostname(value: unknown): string {
  const host = normalizeHost(value);
  if (!host || host.length > 190) return "";
  return host.split(".").every((label) => LABEL.test(label)) ? host : "";
}

// Second-level public suffixes we actually meet (Bangladesh first). Not a
// full public-suffix list - only used to tell the operator which "Name" to
// type at their DNS provider, never for security decisions.
const SECOND_LEVEL = new Set(["com", "net", "org", "edu", "ac", "gov", "co", "info", "gen"]);

/** The DNS record name to create at the domain's provider: "@" for the
 * apex ("school.com", "school.com.bd"), otherwise the sub-label part
 * ("www", "admin", "admin.portal"). */
export function dnsRecordName(host: string): string {
  const labels = host.split(".");
  let apexLength = 2;
  if (labels.length >= 3 && labels[labels.length - 1].length === 2 && SECOND_LEVEL.has(labels[labels.length - 2])) {
    apexLength = 3;
  }
  return labels.length <= apexLength ? "@" : labels.slice(0, labels.length - apexLength).join(".");
}

export type DnsCheck = {
  ok: boolean;
  found_a: string[];
  found_aaaa: string[];
  expected: string[];
  /** AAAA (IPv6) records pointing elsewhere make Let's Encrypt fail. */
  stray_aaaa: boolean;
};

function resolver() {
  // Public resolvers, not the container's - a freshly edited record should
  // be seen as soon as the world sees it, not after a local cache expires.
  const r = new Resolver({ timeout: 4000, tries: 2 });
  r.setServers(["1.1.1.1", "8.8.8.8"]);
  return r;
}

async function lookup(fn: () => Promise<string[]>) {
  try {
    return await fn();
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "ENOTFOUND" || code === "ENODATA" || code === "ESERVFAIL" || code === "ENONAME") return [];
    throw error;
  }
}

/** IPs custom domains must point at: CUSTOM_DOMAIN_SERVER_IP, or else the IPs of
 * the platform's own admin host (fine when that host is not behind a CDN). */
export async function targetIps(): Promise<string[]> {
  const configured = (process.env.CUSTOM_DOMAIN_SERVER_IP || "")
    .split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);
  if (configured.length) return configured;
  const platformHost = normalizeHost(process.env.ADMIN_BASE_URL || "");
  if (!platformHost) return [];
  return lookup(() => resolver().resolve4(platformHost)).catch(() => []);
}

export async function checkDns(host: string, expected: string[]): Promise<DnsCheck> {
  const r = resolver();
  const [a, aaaa] = await Promise.all([lookup(() => r.resolve4(host)), lookup(() => r.resolve6(host))]);
  const ok = a.length > 0 && (expected.length === 0 || a.every((ip) => expected.includes(ip)));
  return { ok, found_a: a, found_aaaa: aaaa, expected, stray_aaaa: aaaa.length > 0 };
}

export type HttpsCheck = { ok: boolean; error_code?: string };

/** True once the domain answers over HTTPS with a certificate Node trusts
 * (the proxy's self-signed placeholder fails until Let's Encrypt is done). */
export async function checkHttps(host: string): Promise<HttpsCheck> {
  try {
    const response = await fetch(`https://${host}/`, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
    await response.body?.cancel().catch(() => undefined);
    return { ok: true };
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause;
    const name = (error as { name?: string }).name;
    return { ok: false, error_code: cause?.code || (name === "TimeoutError" ? "TIMEOUT" : "UNREACHABLE") };
  }
}
