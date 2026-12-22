import { reportsRepository, ReportsRepository, RosterFilters } from "../reports.repository";
import { createQrToken } from "../../attendance-qr/attendance-qr.token";

export class StudentReportService {
  constructor(private readonly repository: ReportsRepository = reportsRepository) {}

  /**
   * ID-card rows + `attendance_qr`: the signed value (MQ1-S<id>-<hmac>) the QR
   * attendance station verifies; every ID-card design prints it as its QR badge.
   */
  async getIdCards(madrasaId: number, filters: RosterFilters = {}) {
    const rows = await this.repository.findStudentIdCards(madrasaId, filters);
    return rows.map((row: Record<string, any>) => {
      const id = Number(row.student_id ?? row.id);
      return Number.isInteger(id) && id > 0 ? { ...row, attendance_qr: createQrToken(madrasaId, "STUDENT", id) } : row;
    });
  }

  getMarksheets(madrasaId: number, examId?: number, filters: RosterFilters = {}) {
    return this.repository.findStudentMarksheets(madrasaId, examId, filters);
  }

  getCertificates(madrasaId: number, filters: RosterFilters = {}) {
    return this.repository.findStudentCertificates(madrasaId, filters);
  }

  getAdmitCards(madrasaId: number, examId?: number, filters: RosterFilters = {}) {
    return this.repository.findStudentAdmitCards(madrasaId, examId, filters);
  }

  getSanads(madrasaId: number, filters: RosterFilters = {}) {
    return this.repository.findStudentSanads(madrasaId, filters);
  }

  getAdmissionForms(madrasaId: number, filters: RosterFilters = {}) {
    return this.repository.findStudentAdmissionForms(madrasaId, filters);
  }

  getTransferLetters(madrasaId: number, filters: RosterFilters = {}) {
    return this.repository.findStudentTransferLetters(madrasaId, filters);
  }
}

export const studentReportService = new StudentReportService();
