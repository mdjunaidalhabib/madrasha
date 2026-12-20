import { beforeEach, describe, expect, it } from "vitest";
import { checkLeadEmail, clearEmailDomainCache, domainAcceptsMail, suggestEmailFix } from "../lead.email-check";

const err = (code: string) => Object.assign(new Error(code), { code });
/** Fake DNS: domain -> what each lookup returns (array) or throws (error code). */
function resolver(table: Record<string, { mx?: unknown; a?: unknown; aaaa?: unknown }>) {
  const run = (key: "mx" | "a" | "aaaa") => async (domain: string) => {
    const value = table[domain]?.[key];
    if (typeof value === "string") throw err(value);
    return (value as never[]) ?? Promise.reject(err("ENOTFOUND"));
  };
  return { resolveMx: run("mx"), resolve4: run("a"), resolve6: run("aaaa") } as never;
}

describe("demo form email checks", () => {
  beforeEach(() => clearEmailDomainCache());

  it.each([
    ["rahim@gmial.com", "rahim@gmail.com"],
    ["rahim@gmail.con", "rahim@gmail.com"],
    ["a.b@hotmial.com", "a.b@hotmail.com"],
  ])("suggests a fix for the typo'd domain in %s", (email, fixed) => {
    expect(suggestEmailFix(email)).toBe(fixed);
  });
  it("leaves correct domains alone", () => {
    expect(suggestEmailFix("rahim@gmail.com")).toBeNull();
    expect(suggestEmailFix("info@madrasa.edu.bd")).toBeNull();
  });

  it("accepts a domain with MX records, or an address-only domain", async () => {
    const dns = resolver({ "gmail.com": { mx: [{ exchange: "mx.google.com", priority: 5 }] }, "school.bd": { mx: "ENODATA", a: ["1.2.3.4"] } });
    expect(await domainAcceptsMail("gmail.com", dns)).toBe(true);
    expect(await domainAcceptsMail("school.bd", dns)).toBe(true);
  });
  it("rejects a domain that does not exist or has a null MX", async () => {
    const dns = resolver({ "nomail.example": { mx: [{ exchange: ".", priority: 0 }] } });
    expect(await domainAcceptsMail("made-up-domain.xyz", dns)).toBe(false);
    expect(await domainAcceptsMail("nomail.example", dns)).toBe(false);
  });
  it("never blocks a lead when DNS itself fails", async () => {
    const dns = resolver({ "gmail.com": { mx: "ESERVFAIL" } });
    expect(await domainAcceptsMail("gmail.com", dns)).toBeNull();
    expect(await checkLeadEmail("rahim@gmail.com", dns)).toBeNull();
  });
  it("reports typo before any DNS lookup, and no_mail for dead domains", async () => {
    const dns = resolver({});
    expect(await checkLeadEmail("rahim@gmial.com", dns)).toEqual({ kind: "typo", suggestion: "rahim@gmail.com" });
    expect(await checkLeadEmail("rahim@made-up-domain.xyz", dns)).toEqual({ kind: "no_mail" });
  });
});
