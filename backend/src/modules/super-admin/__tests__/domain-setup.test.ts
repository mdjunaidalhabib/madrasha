import { beforeEach, describe, expect, it, vi } from "vitest";

const prisma = vi.hoisted(() => ({
  madrasa: { findFirst: vi.fn(), update: vi.fn() },
  $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn({})),
}));
vi.mock("../../../shared/database/prisma", () => ({ prisma }));
vi.mock("../subscriptions.repository", () => ({ subscriptionsRepository: { log: vi.fn() } }));
const dns = vi.hoisted(() => ({ checkDns: vi.fn(), checkHttps: vi.fn(), targetIps: vi.fn(async () => ["1.2.3.4"]) }));
vi.mock("../domain-setup/domain-dns", async (original) => ({ ...(await original<object>()), ...dns }));

import { dnsRecordName, cleanHostname } from "../domain-setup/domain-dns";
import { parseFqdn, withDomain, withoutDomain } from "../domain-setup/coolify.client";
import { DomainSetupService } from "../domain-setup/domain-setup.service";

describe("domain helpers", () => {
  it.each([
    ["school.com", "@"],
    ["www.school.com", "www"],
    ["school.com.bd", "@"],
    ["admin.school.com.bd", "admin"],
    ["admin.portal.school.org", "admin.portal"],
  ])("record name for %s is %s", (host, name) => expect(dnsRecordName(host)).toBe(name));

  it("cleans and rejects hostnames", () => {
    expect(cleanHostname("https://WWW.School.com/x")).toBe("www.school.com");
    expect(cleanHostname("-bad.com")).toBe("");
    expect(cleanHostname("nodot")).toBe("");
  });

  it("merges coolify domain lists without duplicates", () => {
    const list = parseFqdn("https://a.com, https://b.com");
    expect(withDomain(list, "a.com")).toBe(list);
    expect(withDomain(list, "c.com")).toEqual(["https://a.com", "https://b.com", "https://c.com"]);
    expect(withoutDomain(list, "a.com")).toEqual(["https://b.com"]);
  });
});

describe("DomainSetupService.verify", () => {
  const coolify = { addDomain: vi.fn(), removeDomain: vi.fn() };
  const service = new DomainSetupService(() => coolify as any);

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.COOLIFY_DASHBOARD_URL = "https://coolify.test";
    process.env.COOLIFY_API_TOKEN = "x";
    process.env.COOLIFY_PUBLIC_WEBSITE_APP_UUID = "web";
    prisma.madrasa.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === 7 ? { id: 7, customDomain: null, adminDomain: null } : null,
    );
  });

  it("stops at DNS and saves nothing while the record is wrong", async () => {
    dns.checkDns.mockResolvedValue({ ok: false, found_a: ["9.9.9.9"], found_aaaa: [], expected: ["1.2.3.4"], stray_aaaa: false });
    const result = await service.verify(7, "website", { domain: "school.com" });
    expect(result.dns.ok).toBe(false);
    expect(coolify.addDomain).not.toHaveBeenCalled();
    expect(prisma.madrasa.update).not.toHaveBeenCalled();
  });

  it("adds to coolify, then waits for SSL before saving", async () => {
    dns.checkDns.mockResolvedValue({ ok: true, found_a: ["1.2.3.4"], found_aaaa: [], expected: ["1.2.3.4"], stray_aaaa: false });
    coolify.addDomain.mockResolvedValue(true);
    const first = await service.verify(7, "website", { domain: "school.com" });
    expect(first.ssl.error_code).toBe("RESTARTING");
    expect(first.connected).toBe(false);
    expect(prisma.madrasa.update).not.toHaveBeenCalled();

    coolify.addDomain.mockResolvedValue(false);
    dns.checkHttps.mockResolvedValue({ ok: true });
    const second = await service.verify(7, "website", { domain: "school.com" });
    expect(second.connected).toBe(true);
    expect(prisma.madrasa.update).toHaveBeenCalledWith({ where: { id: 7 }, data: { customDomain: "school.com" } });
  });

  it("refuses a domain owned by another institution", async () => {
    prisma.madrasa.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === 7 ? { id: 7, customDomain: null, adminDomain: null } : { id: 8 },
    );
    await expect(service.verify(7, "website", { domain: "school.com" })).rejects.toThrow();
  });
});
