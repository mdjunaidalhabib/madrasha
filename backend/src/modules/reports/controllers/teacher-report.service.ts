import { reportsRepository, ReportsRepository } from "../reports.repository";
import { createQrToken } from "../../attendance-qr/attendance-qr.token";

/** আইডি কার্ডের row-তে `attendance_qr` (QR হাজিরা স্টেশনের সাইন করা টোকেন) ও `person_type` যোগ করে। */
const withAttendanceQr = (madrasaId: number, type: "TEACHER" | "STAFF", rows: Record<string, any>[]) =>
  rows.map((row) => {
    const id = Number(row.id);
    return {
      ...row,
      person_type: type,
      ...(Number.isInteger(id) && id > 0 ? { attendance_qr: createQrToken(madrasaId, type, id) } : {}),
    };
  });

export class TeacherReportService {
  constructor(private readonly repository: ReportsRepository = reportsRepository) {}

  getList(madrasaId: number, divisionId?: number) {
    return this.repository.findTeacherList(madrasaId, divisionId);
  }

  getPhones(madrasaId: number, divisionId?: number) {
    return this.repository.findTeacherPhones(madrasaId, divisionId);
  }

  async getIdCards(madrasaId: number, divisionId?: number) {
    return withAttendanceQr(madrasaId, "TEACHER", await this.repository.findTeacherIdCards(madrasaId, divisionId));
  }

  async getStaffIdCards(madrasaId: number) {
    return withAttendanceQr(madrasaId, "STAFF", await this.repository.findStaffIdCards(madrasaId));
  }
}

export const teacherReportService = new TeacherReportService();
