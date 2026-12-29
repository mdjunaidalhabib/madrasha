import { AsyncLocalStorage } from "node:async_hooks";
import type { RequestHandler } from "express";
import { publicSendError } from "./send-error.util";

/**
 * Tells the page what happened to the automatic SMS its own request caused.
 * Every auto SMS path reports here; the tally goes out in the X-Sms-Report
 * header and the frontends' API clients show it as a toast, so no page needs
 * its own code. Outside a request (cron, SMS worker) reporting does nothing.
 */
export const SMS_REPORT_HEADER = "X-Sms-Report";

type SmsReport = { sent: number; failed: number; queued: number; reason?: string };
const storage = new AsyncLocalStorage<SmsReport>();

/** `queued`: handed to the queue, or sent after the response; result not known yet. */
export const reportSms = (outcome: "sent" | "failed" | "queued", rawError?: string | null): void => {
  const report = storage.getStore();
  if (!report) return;
  report[outcome] += 1;
  if (outcome === "failed" && !report.reason) report.reason = publicSendError(rawError || "send failed") ?? undefined;
};

export const smsReportMiddleware: RequestHandler = (_req, res, next) => {
  const report: SmsReport = { sent: 0, failed: 0, queued: 0 };
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    if ((report.sent || report.failed || report.queued) && !res.headersSent) {
      // Encoded: header values can't carry Bangla.
      res.setHeader(SMS_REPORT_HEADER, encodeURIComponent(JSON.stringify(report)));
    }
    return json(body);
  };
  storage.run(report, next);
};
