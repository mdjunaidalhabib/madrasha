import { Request, Response } from "express";
import { fail, getDivisionClassFilters, ok, requireTenant } from "../reports.response";
import { teacherReportService } from "./teacher-report.service";

export const getTeacherListReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;

  try {
    const rows = await teacherReportService.getList(madrasaId, getDivisionClassFilters(req).divisionId);
    return ok(res, Array.isArray(rows) ? rows : []);
  } catch (error) {
    return fail(res, error);
  }
};

export const getTeacherPhoneReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;

  try {
    const rows = await teacherReportService.getPhones(madrasaId, getDivisionClassFilters(req).divisionId);
    return ok(res, Array.isArray(rows) ? rows : []);
  } catch (error) {
    return fail(res, error);
  }
};

export const getTeacherIdCardsReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;

  try {
    return ok(res, await teacherReportService.getIdCards(madrasaId, getDivisionClassFilters(req).divisionId));
  } catch (error) {
    return fail(res, error);
  }
};

export const getStaffIdCardsReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;

  try {
    return ok(res, await teacherReportService.getStaffIdCards(madrasaId));
  } catch (error) {
    return fail(res, error);
  }
};
