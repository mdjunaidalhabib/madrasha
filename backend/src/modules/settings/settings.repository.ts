import { TransactionClient } from "../../shared/database/transaction";
import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";

export class SettingsRepository {
  findActiveDivisions(madrasaId: number) {
    return prisma.madrasaDivision.findMany({
      where: { madrasaId, isActive: 1 },
      select: { nameBn: true, division: { select: { id: true, nameBn: true, name: true } } },
      // This madrasa's own serial (তালিমাত সেটিংসে সাজানো ক্রম), not the global id.
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findActiveClassesByDivision(madrasaId: number, divisionId: number) {
    return prisma.madrasaClass.findMany({
      where: { madrasaId, isActive: 1, class: { divisionId } },
      select: { nameBn: true, class: { select: { id: true, nameBn: true, name: true } } },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  findBranding(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: {
        name: true,
        address: true,
        brandingPhones: true,
        brandingEmails: true,
        brandingSocialLinks: true,
        reportLogo: true,
        reportBanner: true,
        reportWatermark: true,
        reportWatermarkOpacity: true,
        reportHeaderFooterEnabled: true,
        reportHeaderImage: true,
        reportFooterImage: true,
        reportPrintMode: true,
        reportBrandLayout: true,
        marksheetFieldLayout: true,
        admitCardFieldLayout: true,
        reportSignatures: true,
      },
    });
  }

  updateBranding(madrasaId: number, data: Prisma.MadrasaUpdateInput) {
    return prisma.madrasa.update({ where: { id: madrasaId }, data });
  }

  updateField(
    madrasaId: number,
    field: "reportLogo" | "reportBanner" | "reportWatermark" | "reportHeaderImage" | "reportFooterImage",
    value: null,
  ) {
    return prisma.madrasa.update({ where: { id: madrasaId }, data: { [field]: value } });
  }

  findDocumentTemplates(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: {
        sanadTemplate: true,
        testimonialTemplate: true,
        transferLetterTemplate: true,
        admitCardRules: true,
        customNoticeTemplate: true,
      },
    });
  }

  updateDocumentTemplates(madrasaId: number, data: Prisma.MadrasaUpdateInput) {
    return prisma.madrasa.update({ where: { id: madrasaId }, data });
  }

  findIdCardBack(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: { idCardBackSettings: true },
    });
  }

  /** শিক্ষাবর্ষের শেষ তারিখ - আইডি কার্ডের মেয়াদের ডিফল্ট। */
  findSessionEndDates(madrasaId: number) {
    return prisma.session.findMany({
      where: { madrasaId },
      select: { name: true, endDate: true, isActive: true, divisions: { select: { divisionId: true } } },
      orderBy: { startDate: "desc" },
    });
  }

  updateIdCardBack(madrasaId: number, data: Prisma.MadrasaUpdateInput) {
    return prisma.madrasa.update({ where: { id: madrasaId }, data });
  }

  findIdCardDesign(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: { idCardDesign: true, idCardBackgroundImage: true },
    });
  }

  updateIdCardDesign(madrasaId: number, data: Prisma.MadrasaUpdateInput) {
    return prisma.madrasa.update({ where: { id: madrasaId }, data });
  }

  findAdmitCardDesign(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: { admitCardDesign: true, admitCardBackgroundImage: true },
    });
  }

  updateAdmitCardDesign(madrasaId: number, data: Prisma.MadrasaUpdateInput) {
    return prisma.madrasa.update({ where: { id: madrasaId }, data });
  }

  findLetterDesign(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: { letterDesign: true, letterBackgroundImage: true },
    });
  }

  updateLetterDesign(madrasaId: number, data: Prisma.MadrasaUpdateInput) {
    return prisma.madrasa.update({ where: { id: madrasaId }, data });
  }

  findBookLabelDesign(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: { bookLabelDesign: true, bookLabelBackgroundImage: true },
    });
  }

  updateBookLabelDesign(madrasaId: number, data: Prisma.MadrasaUpdateInput) {
    return prisma.madrasa.update({ where: { id: madrasaId }, data });
  }

  findMadrasaLimits(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: { studentLimit: true, studentLimitExemptUntil: true, userLimit: true, planStatus: true, isActive: true, suspendedAt: true, suspensionReason: true, suspensionNote: true },
    });
  }

  /** Latest subscription remains visible after cancellation so the plan page
   * can explain suspension and show payment/refund information. See
   * assignPlanToMadrasa in superadmin.service.ts, which is the only place
   * this row is created/replaced (fully super-admin controlled). */
  findActiveSubscription(madrasaId: number) {
    return prisma.madrasaSubscription.findFirst({
      where: { madrasaId },
      orderBy: { id: "desc" },
      select: {
        id: true, isActive: true, pricePaid: true, agreedAmount: true, discountAmount: true, cancelledAt: true, refundedAt: true,
        payments: { where: { status: "paid" }, select: { amount: true } },
        cycle: true,
        startDate: true,
        endDate: true,
        plan: true,
      },
    });
  }

  findFirstSubscription(madrasaId: number) {
    return prisma.madrasaSubscription.findFirst({ where: { madrasaId }, orderBy: { id: "asc" }, select: { id: true } });
  }

  findDomainSubscription(madrasaId: number) {
    return prisma.madrasaDomainSubscription.findFirst({ where: { madrasaId }, orderBy: { id: "desc" } });
  }

  findSubscriptionPayments(madrasaId: number) {
    return prisma.subscriptionPayment.findMany({ where: { madrasaId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10,
      select: { id: true, subscriptionId: true, amount: true, paymentMethod: true, status: true, createdAt: true } });
  }

  /** Active plans of one service package - an institution is only ever
   * priced against plans of its own package. */
  findAvailablePricingPlans(servicePackage: string) {
    return prisma.plan.findMany({ where: { isActive: 1, deletedAt: null, servicePackage }, orderBy: { studentLimit: "asc" } });
  }

  countActiveStudents(madrasaId: number, tx?: TransactionClient) {
    // Applications keep isActive = 1 while awaiting admission approval.
    // Only enrolled students contribute to plan usage and pricing.
    return (tx ?? prisma).student.count({
      where: { madrasaId, isActive: 1, admissionStatus: "APPROVED", deletedAt: null },
    });
  }

  countActiveUsers(madrasaId: number) {
    return prisma.user.count({ where: { madrasaId, isActive: 1 } });
  }

  findSectionToggles(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: { settingsSectionToggles: true },
    });
  }

  updateSectionToggles(madrasaId: number, toggles: Record<string, boolean>) {
    return prisma.madrasa.update({
      where: { id: madrasaId },
      data: { settingsSectionToggles: toggles },
    });
  }

  findDisplaySettings(madrasaId: number) {
    return prisma.madrasa.findUnique({
      where: { id: madrasaId },
      select: { institutionType: true, defaultLanguage: true, uiLanguage: true, uiTheme: true },
    });
  }

  updateDisplaySettings(madrasaId: number, data: { uiLanguage?: string | null; uiTheme?: string | null }) {
    return prisma.madrasa.update({ where: { id: madrasaId }, data });
  }
}

export const settingsRepository = new SettingsRepository();
