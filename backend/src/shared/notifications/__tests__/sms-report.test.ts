import type { AddressInfo } from "node:net";
import express from "express";
import { expect, it } from "vitest";
import { reportSms, smsReportMiddleware, SMS_REPORT_HEADER } from "../sms-report";

it("each response carries only its own SMS results", async () => {
  const app = express();
  app.use(smsReportMiddleware);
  app.get("/none", (_req, res) => void res.json({}));
  app.get("/mixed", async (_req, res) => {
    reportSms("sent");
    await new Promise((resolve) => setTimeout(resolve, 5));
    reportSms("failed", "Gateway error 301: Failed for low balance");
    reportSms("queued");
    res.status(201).json({});
  });
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const [mixed, none] = await Promise.all([fetch(`${base}/mixed`), fetch(`${base}/none`)]);
    const report = JSON.parse(decodeURIComponent(mixed.headers.get(SMS_REPORT_HEADER)!));
    expect(report).toMatchObject({ sent: 1, failed: 1, queued: 1 });
    expect(report.reason).not.toContain("Gateway");
    expect(none.headers.get(SMS_REPORT_HEADER)).toBeNull();
  } finally {
    server.close();
  }
});

it("does nothing outside a request", () => {
  expect(() => reportSms("sent")).not.toThrow();
});
