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

describe("DomainSetupService.disconnect", () => {
  const coolify = { addDomain: vi.fn(), removeDomain: vi.fn(async () => true) };
  const service = new DomainSetupService(() => coolify as any);

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.COOLIFY_DASHBOARD_URL = "https://coolify.test";
    process.env.COOLIFY_API_TOKEN = "x";
    process.env.COOLIFY_PUBLIC_WEBSITE_APP_UUID = "web";
  });

  it("removes an unsaved attempt from coolify", async () => {
    prisma.madrasa.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === 7 ? { id: 7, customDomain: null, adminDomain: null } : null,
    );
    const result = await service.disconnect(7, "website", "school.com");
    expect(coolify.removeDomain).toHaveBeenCalledWith("website", "school.com");
    expect(result).toEqual({ disconnected: false, server_removed: true, server_error: null });
    expect(prisma.madrasa.update).not.toHaveBeenCalled();
  });

  it("clears the saved domain, then removes it from coolify", async () => {
    let saved: string | null = "school.com";
    prisma.madrasa.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === 7 ? { id: 7, customDomain: saved, adminDomain: null } : null,
    );
    prisma.madrasa.update.mockImplementation(async () => { saved = null; });
    const result = await service.disconnect(7, "website");
    expect(prisma.madrasa.update).toHaveBeenCalledWith({ where: { id: 7 }, data: { customDomain: null } });
    expect(coolify.removeDomain).toHaveBeenCalledWith("website", "school.com");
    expect(result.disconnected).toBe(true);
  });

  it("never removes a domain another institution still uses", async () => {
    prisma.madrasa.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === 7 ? { id: 7, customDomain: null, adminDomain: null } : { id: 9 },
    );
    const result = await service.disconnect(7, "website", "school.com");
    expect(coolify.removeDomain).not.toHaveBeenCalled();
    expect(result.server_removed).toBe(false);
  });
});

describe("failed redeploy is retried", () => {
  it("re-runs the redeploy on the next verify when the domain is already on coolify", async () => {
    const { CoolifyError } = await import("../domain-setup/coolify.client");
    const coolify = { addDomain: vi.fn(), apply: vi.fn(async () => undefined), removeDomain: vi.fn() };
    const service = new DomainSetupService(() => coolify as any);
    process.env.COOLIFY_DASHBOARD_URL = "https://coolify.test";
    process.env.COOLIFY_API_TOKEN = "x";
    process.env.COOLIFY_PUBLIC_WEBSITE_APP_UUID = "web";
    prisma.madrasa.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === 7 ? { id: 7, customDomain: null, adminDomain: null } : null,
    );
    dns.checkDns.mockResolvedValue({ ok: true, found_a: ["1.2.3.4"], found_aaaa: [], expected: ["1.2.3.4"], stray_aaaa: false });

    coolify.addDomain.mockRejectedValueOnce(new CoolifyError("Coolify 403: forbidden", "deploy"));
    const first = await service.verify(7, "website", { domain: "retry.com" });
    expect(first.server.error).toContain("403");

    coolify.addDomain.mockResolvedValueOnce(false); // domain is already saved on the app
    const second = await service.verify(7, "website", { domain: "retry.com" });
    expect(coolify.apply).toHaveBeenCalledWith("website");
    expect(second.server.changed).toBe(true);
  });
});

describe("domain already on coolify but never deployed", () => {
  it("redeploys once automatically, not on every poll", async () => {
    const coolify = { addDomain: vi.fn(async () => false), apply: vi.fn(async () => undefined), isDeploying: vi.fn(async () => false), removeDomain: vi.fn() };
    const service = new DomainSetupService(() => coolify as any);
    process.env.COOLIFY_DASHBOARD_URL = "https://coolify.test";
    process.env.COOLIFY_API_TOKEN = "x";
    process.env.COOLIFY_PUBLIC_WEBSITE_APP_UUID = "web";
    prisma.madrasa.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === 7 ? { id: 7, customDomain: null, adminDomain: null } : null,
    );
    dns.checkDns.mockResolvedValue({ ok: true, found_a: ["1.2.3.4"], found_aaaa: [], expected: ["1.2.3.4"], stray_aaaa: false });
    dns.checkHttps.mockResolvedValue({ ok: false, error_code: "DEPTH_ZERO_SELF_SIGNED_CERT" });

    const first = await service.verify(7, "website", { domain: "stale.com" });
    expect(coolify.apply).toHaveBeenCalledTimes(1);
    expect(first.server.changed).toBe(true);

    await service.verify(7, "website", { domain: "stale.com" });
    expect(coolify.apply).toHaveBeenCalledTimes(1);
  });

  it("does not redeploy while a deployment is already running", async () => {
    const coolify = { addDomain: vi.fn(async () => false), apply: vi.fn(), isDeploying: vi.fn(async () => true), removeDomain: vi.fn() };
    const service = new DomainSetupService(() => coolify as any);
    dns.checkHttps.mockResolvedValue({ ok: false, error_code: "DEPTH_ZERO_SELF_SIGNED_CERT" });
    await service.verify(7, "website", { domain: "busy.com" });
    expect(coolify.apply).not.toHaveBeenCalled();
  });
});

describe("CoolifyClient.apply", () => {
  const config = { url: "https://c.test", token: "x", apps: { website: "web", admin: "adm" }, applyMode: "deploy" as const, enabled: () => true };
  const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

  it("redeploys with POST", async () => {
    const { CoolifyClient } = await import("../domain-setup/coolify.client");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(200));
    await new CoolifyClient(config as any).apply("website");
    expect(fetchMock).toHaveBeenCalledWith("https://c.test/api/v1/deploy?uuid=web&force=false", expect.objectContaining({ method: "POST" }));
    fetchMock.mockRestore();
  });

  it("falls back to GET on older Coolify (405)", async () => {
    const { CoolifyClient } = await import("../domain-setup/coolify.client");
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(reply(405, { message: "Method not allowed" }))
      .mockResolvedValueOnce(reply(200));
    await new CoolifyClient(config as any).apply("website");
    expect(fetchMock).toHaveBeenLastCalledWith("https://c.test/api/v1/deploy?uuid=web&force=false", expect.objectContaining({ method: "GET" }));
    fetchMock.mockRestore();
  });
});
