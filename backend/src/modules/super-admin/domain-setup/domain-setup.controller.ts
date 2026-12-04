import type { RequestHandler } from "express";
import { BadRequestError } from "../../../shared/errors";
import { t } from "../../../shared/i18n";
import { domainSetupService, parseKind } from "./domain-setup.service";

const id = (value: string) => {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) throw new BadRequestError(t({ bn: "আইডি সঠিক নয়।", en: "Invalid ID." }));
  return number;
};
const handle =
  (fn: RequestHandler): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

export const getDomainSetup = handle(async (req, res) => {
  res.json({ data: await domainSetupService.status(id(req.params.id)) });
});

export const verifyDomainSetup = handle(async (req, res) => {
  const data = await domainSetupService.verify(id(req.params.id), parseKind(req.params.kind), req.body || {});
  // The UI polls this while SSL is issued - only audit calls that changed something.
  if (!data.changed) res.locals.skipActivityLog = true;
  res.json({ data });
});

export const disconnectDomainSetup = handle(async (req, res) => {
  res.json({ data: await domainSetupService.disconnect(id(req.params.id), parseKind(req.params.kind), req.query.domain) });
});

export const redeployDomainApp = handle(async (req, res) => {
  res.json({ data: await domainSetupService.redeploy(id(req.params.id), parseKind(req.params.kind)) });
});
