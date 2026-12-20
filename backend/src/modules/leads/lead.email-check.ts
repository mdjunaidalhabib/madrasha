import { promises as dns } from "node:dns";

/**
 * Extra checks for the demo form's email, beyond its format: the demo is sent
 * there, so a typo'd or made-up address loses the lead.
 *  - common domain typos (gmial.com -> gmail.com) are rejected with a suggestion
 *  - the domain must be able to receive mail (MX record, or an A/AAAA fallback)
 * A DNS outage never blocks a lead: unknown results are accepted.
 */

/** Typo'd domain -> the domain the visitor almost certainly meant. */
export const EMAIL_DOMAIN_TYPOS: Readonly<Record<string, string>> = {
  "gmial.com": "gmail.com", "gamil.com": "gmail.com", "gmai.com": "gmail.com", "gmal.com": "gmail.com",
  "gmil.com": "gmail.com", "gnail.com": "gmail.com", "gmaill.com": "gmail.com", "gmali.com": "gmail.com",
  "gimail.com": "gmail.com", "gmail.co": "gmail.com", "gmail.cm": "gmail.com", "gmail.con": "gmail.com",
  "gmail.om": "gmail.com", "gmail.comm": "gmail.com", "gmail.cmo": "gmail.com", "gmail.coom": "gmail.com",
  "gmail.in": "gmail.com", "googlemail.co": "googlemail.com",
  "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yhoo.com": "yahoo.com", "yahoo.con": "yahoo.com",
  "yahoo.cm": "yahoo.com", "hotmial.com": "hotmail.com", "hotmal.com": "hotmail.com", "hotmai.com": "hotmail.com",
  "hotmail.con": "hotmail.com", "hotmail.co": "hotmail.com", "outlok.com": "outlook.com", "outllok.com": "outlook.com",
  "outlook.con": "outlook.com", "iclod.com": "icloud.com", "icloud.con": "icloud.com",
};

export const emailDomain = (email: string) => email.slice(email.lastIndexOf("@") + 1).toLowerCase();

/** The corrected address when the domain is a known typo, else null. */
export function suggestEmailFix(email: string): string | null {
  const fixed = EMAIL_DOMAIN_TYPOS[emailDomain(email)];
  return fixed ? `${email.slice(0, email.lastIndexOf("@"))}@${fixed}` : null;
}

type Resolver = Pick<typeof dns, "resolveMx" | "resolve4" | "resolve6">;
const NO_DOMAIN = new Set(["ENOTFOUND", "ENODATA", "NXDOMAIN"]);
const code = (error: unknown) => (error as { code?: string } | null)?.code ?? "";

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error("DNS timeout"), { code: "ETIMEOUT" })), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

/** true = can receive mail, false = definitely cannot, null = could not tell. */
export async function domainAcceptsMail(domain: string, resolver: Resolver = dns, timeoutMs = 3000): Promise<boolean | null> {
  try {
    const mx = await withTimeout(resolver.resolveMx(domain), timeoutMs);
    // A "null MX" (single "." exchange) explicitly says: no mail here.
    if (mx.length) return !mx.every((r) => r.exchange === "" || r.exchange === ".");
  } catch (error) {
    if (!NO_DOMAIN.has(code(error))) return null;
  }
  // No MX: mail falls back to the domain's own address (RFC 5321).
  for (const lookup of [() => resolver.resolve4(domain), () => resolver.resolve6(domain)]) {
    try {
      if ((await withTimeout(lookup(), timeoutMs)).length) return true;
    } catch (error) {
      if (!NO_DOMAIN.has(code(error))) return null;
    }
  }
  return false;
}

const cache = new Map<string, { ok: boolean | null; at: number }>();
const CACHE_MS = 60 * 60 * 1000;

export type EmailProblem = { kind: "typo"; suggestion: string } | { kind: "no_mail" };

/** Why this (already format-valid) email can't be used, or null when it can. */
export async function checkLeadEmail(email: string, resolver: Resolver = dns, now = Date.now()): Promise<EmailProblem | null> {
  const suggestion = suggestEmailFix(email);
  if (suggestion) return { kind: "typo", suggestion };
  const domain = emailDomain(email);
  let entry = cache.get(domain);
  if (!entry || now - entry.at > CACHE_MS) {
    entry = { ok: await domainAcceptsMail(domain, resolver), at: now };
    if (cache.size > 500) cache.clear();
    cache.set(domain, entry);
  }
  return entry.ok === false ? { kind: "no_mail" } : null;
}

/** Test hook. */
export const clearEmailDomainCache = () => cache.clear();
