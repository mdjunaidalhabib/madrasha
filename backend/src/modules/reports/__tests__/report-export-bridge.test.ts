import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright";
import { installApiBridge } from "../controllers/report-export.service";

// Regression test for the blank "রিপোর্ট লোড করা যায়নি" PDFs (2026-12-14).
//
// In production the headless print page is often opened from a PUBLIC admin
// URL, and newer Chromium blocks a public page from calling the API on
// 127.0.0.1 ("Failed to fetch"). The export must therefore never depend on
// the browser reaching loopback itself: installApiBridge() answers the page's
// same-origin /api calls from Node. This test makes Chromium treat the page's
// server as public (--ip-address-space-overrides) and checks that the report
// data still arrives - with the browser's own network-access checks left ON.

const listen = (handler: http.RequestListener) =>
  new Promise<http.Server>((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
const portOf = (server: http.Server) => (server.address() as AddressInfo).port;

describe("PDF export API bridge", () => {
  let api: http.Server;
  let pageServer: http.Server;
  let browser: Browser;
  const seen: Array<{ url: string; auth?: string; slug?: string }> = [];

  beforeAll(async () => {
    api = await listen((req, res) => {
      seen.push({
        url: req.url || "",
        auth: req.headers.authorization,
        slug: req.headers["x-madrasa-slug"] as string | undefined,
      });
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ success: true, data: [{ id: 1 }] }));
    });
    pageServer = await listen((_req, res) => {
      res.setHeader("Content-Type", "text/html");
      res.end("<!doctype html><title>print</title><p>print page</p>");
    });
    browser = await chromium.launch({
      headless: true,
      // Simulate the production case: page served from a "public" address.
      args: [`--ip-address-space-overrides=127.0.0.1:${portOf(pageServer)}=public`],
    });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    api?.close();
    pageServer?.close();
  });

  it("delivers same-origin /api calls from a public print page to the loopback API", async () => {
    const pageOrigin = `http://127.0.0.1:${portOf(pageServer)}`;
    const context = await browser.newContext();
    await installApiBridge(context, pageOrigin, `http://127.0.0.1:${portOf(api)}/api`);
    const page = await context.newPage();
    await page.goto(`${pageOrigin}/501/print/reports/academic`);

    const result = await page.evaluate(async () => {
      const res = await fetch("/api/reports/academic/results?exam_id=1&class_id=2", {
        headers: { Authorization: "Bearer test-token", "X-Madrasa-Slug": "501" },
      });
      return { status: res.status, body: await res.json() };
    });

    expect(result.status).toBe(200);
    expect(result.body.data).toEqual([{ id: 1 }]);
    expect(seen.at(-1)).toEqual({
      url: "/api/reports/academic/results?exam_id=1&class_id=2",
      auth: "Bearer test-token",
      slug: "501",
    });
    await context.close();
  }, 60_000);

  it("leaves non-API page requests alone", async () => {
    const pageOrigin = `http://127.0.0.1:${portOf(pageServer)}`;
    const context = await browser.newContext();
    await installApiBridge(context, pageOrigin, `http://127.0.0.1:${portOf(api)}/api`);
    const page = await context.newPage();
    const before = seen.length;
    const response = await page.goto(`${pageOrigin}/apiary`);
    expect(await response?.text()).toContain("print page");
    expect(seen.length).toBe(before);
    await context.close();
  }, 60_000);
});
