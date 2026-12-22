import { Request, Response } from "express";
import { fail, ok, requireTenant } from "../reports.response";
import { donorReportService, parseDonorIdCardQuery } from "./donor-report.service";

/** GET /reports/donor/id-cards ?typeId&areaId&collectorId&status&memberNos=101,102 */
export const getDonorIdCardsReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;

  try {
    return ok(res, await donorReportService.getIdCards(madrasaId, parseDonorIdCardQuery(req.query as Record<string, unknown>)));
  } catch (error) {
    return fail(res, error);
  }
};
