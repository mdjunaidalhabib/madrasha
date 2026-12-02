import { Request, Response } from "express";
import { fail, getDivisionClassFilters, getOptionalExamId, ok, requireTenant } from "../reports.response";
import { studentReportService } from "./student-report.service";

export const getStudentIdCardsReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;

  try {
    const rows = await studentReportService.getIdCards(madrasaId, getDivisionClassFilters(req));
    return ok(res, Array.isArray(rows) ? rows : []);
  } catch (error) {
    return fail(res, error);
  }
};

export const getStudentMarksheetsReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;

  try {
    const { rows, warning } = await studentReportService.getMarksheets(
      madrasaId,
      getOptionalExamId(req),
      getDivisionClassFilters(req),
    );
    return ok(res, rows, warning);
  } catch (error) {
    return fail(res, error);
  }
};

export const getStudentCertificatesReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;

  try {
    const rows = await studentReportService.getCertificates(madrasaId, getDivisionClassFilters(req));
    return ok(res, Array.isArray(rows) ? rows : []);
  } catch (error) {
    return fail(res, error);
  }
};

export const getStudentAdmitCardsReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;

  try {
    const { rows, warning } = await studentReportService.getAdmitCards(
      madrasaId,
      getOptionalExamId(req),
      getDivisionClassFilters(req),
    );
    return ok(res, rows, warning);
  } catch (error) {
    return fail(res, error);
  }
};

export const getStudentSanadsReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;

  try {
    const { rows, warning } = await studentReportService.getSanads(madrasaId, getDivisionClassFilters(req));
    return ok(res, rows, warning);
  } catch (error) {
    return fail(res, error);
  }
};

export const getStudentTransferLettersReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;

  try {
    const rows = await studentReportService.getTransferLetters(madrasaId, getDivisionClassFilters(req));
    return ok(res, Array.isArray(rows) ? rows : []);
  } catch (error) {
    return fail(res, error);
  }
};

export const getStudentAdmissionFormsReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;

  try {
    const rows = await studentReportService.getAdmissionForms(madrasaId, getDivisionClassFilters(req));
    return ok(res, Array.isArray(rows) ? rows : []);
  } catch (error) {
    return fail(res, error);
  }
};

/** ফাঁকা ভর্তি ফরম - কোনো শিক্ষার্থীর ডাটা লাগে না; রিপোর্ট পেজের প্যাজিনেশন যাতে
 * একটি পাতা রেন্ডার করে (খালি রো হলে কিছুই আঁকা হয় না) তাই একটি খালি রো ফেরত যায়। */
export const getBlankAdmissionFormReport = async (req: Request, res: Response) => {
  const madrasaId = requireTenant(req, res);
  if (!madrasaId) return;
  return ok(res, [{ id: 0 }]);
};
