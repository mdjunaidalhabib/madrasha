import { comparePassword } from "../../shared/utils/hash.util";
import { madrasaCleanRepository, MadrasaCleanRepository } from "./madrasa-clean.repository";
import { superAdminRepository, SuperAdminRepository } from "./superadmin.repository";
import { superAdminAccountRepository, SuperAdminAccountRepository } from "./superadmin-account.repository";
import { MADRASA_ACTIVITY } from "./superadmin.constants";
import { MadrasaNotFoundError, TrashedMadrasaOperationError } from "./superadmin.types";
import {
  CleanConfirmNameMismatchError,
  CleanPasswordIncorrectError,
  CleanPasswordRequiredError,
  InvalidCleanModeError,
} from "./madrasa-clean.types";
import { CleanMadrasaDataRequestDto, MADRASA_CLEAN_SECTIONS, MadrasaCleanSection, resolveCleanSections } from "./madrasa-clean.dto";
import { t } from "../../shared/i18n";
import { TransactionClient } from "../../shared/database/transaction";
import { EXAM_FEE_CATEGORY_NAME } from "../fee/fee.constants";
import { BadRequestError } from "../../shared/errors";
import { superAdminService, SuperAdminService } from "./superadmin.service";
import { isMuhtamimRole } from "../../shared/permissions";
import { assignMissingRegistrationBlocksOnTx } from "../students/registration-block.provisioner";
import { parseInstitutionType } from "../../shared/utils/institution.util";
import { remapFeeTemplates } from "./tenant-academic.service";
import { queueTenantImageCleanup } from "../../shared/storage/image-cleanup";
import { tenantPrefix } from "../../shared/storage/r2.service";
import { logger } from "../../shared/logger/logger";

// অদৃশ্য পার্থক্য (ইউনিকোড রূপ, zero-width, বাড়তি/nbsp স্পেস) উপেক্ষা — CleanMadrasaModal-এর সাথে একই নিয়ম।
const normalizeConfirmName = (value: string | null | undefined) =>
  (value || "")
    .normalize("NFC")
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export class MadrasaCleanService {
  constructor(
    private readonly repository: MadrasaCleanRepository = madrasaCleanRepository,
    private readonly superAdminRepo: SuperAdminRepository = superAdminRepository,
    private readonly accountRepo: SuperAdminAccountRepository = superAdminAccountRepository,
    private readonly provisioner: SuperAdminService = superAdminService,
  ) {}

  async getCleanStats(id: number) {
    const [students, invoices, exams, attendanceRecords, users, staff, teachers] =
      await this.repository.countCleanStats(id);
    return { students, invoices, exams, attendanceRecords, users, staff, teachers };
  }

  /** Double-confirmed, password-verified, irreversible tenant data wipe -
   * see madrasa-clean.repository.ts for exactly what each mode removes.
   * actingSuperAdminId is whoever is logged in and calling this (from the
   * JWT, not the tenant being wiped) - their OWN password is re-verified
   * here as the second confirmation factor. */
  async cleanMadrasaData(id: number, actingSuperAdminId: number, dto: CleanMadrasaDataRequestDto) {
    if (dto.mode !== "operational" && dto.mode !== "full") throw new InvalidCleanModeError();
    if (dto.mode === "operational" && (
      !Array.isArray(dto.sections) || dto.sections.length === 0 ||
      dto.sections.some((section) => !MADRASA_CLEAN_SECTIONS.includes(section))
    )) {
      throw new BadRequestError(t({ bn: "ক্লিন করার জন্য অন্তত একটি সঠিক অংশ নির্বাচন করুন।", en: "Select at least one valid section to clean." }));
    }
    const sections = dto.mode === "full" ? [...MADRASA_CLEAN_SECTIONS] : resolveCleanSections(dto.sections!);

    const madrasa = await this.repository.findMadrasaForClean(id);
    if (!madrasa) throw new MadrasaNotFoundError();
    if (madrasa.deletedAt) {
      throw new TrashedMadrasaOperationError(t({ bn: "ট্র্যাশে থাকা প্রতিষ্ঠানের ডেটা ক্লিন করা যাবে না", en: "A trashed institution's data cannot be cleaned" }));
    }

    if (normalizeConfirmName(dto.confirm_name) !== normalizeConfirmName(madrasa.name)) {
      throw new CleanConfirmNameMismatchError();
    }

    if (!dto.password) throw new CleanPasswordRequiredError();
    const admin = await this.accountRepo.findById(actingSuperAdminId);
    if (!admin) throw new CleanPasswordIncorrectError();
    const validPassword = await comparePassword(dto.password, admin.passwordHash);
    if (!validPassword) throw new CleanPasswordIncorrectError();

    // Wipe + re-seed in ONE transaction: a failure part-way rolls everything
    // back instead of leaving the tenant half-empty.
    const institutionType = parseInstitutionType(madrasa.institutionType) ?? "MADRASA";
    await this.repository.runTransaction(async (tx) => {
      if (dto.mode === "full") {
        // Factory reset = "as if just created": read what this institution
        // was set up with BEFORE wiping it, wipe, then rebuild it with the
        // very same provisioning code createMadrasa uses - from the current
        // catalogue, so renamed/self-added classes and books don't survive.
        const { templateDivisionIds, ...snapshot } = await this.snapshotProvisioningInputOnTx(tx, id);
        await this.repository.wipeFullDataOnTx(tx, id);
        const academic = await this.provisioner.catalogAcademicSelectionOnTx(
          tx,
          institutionType,
          templateDivisionIds,
        );
        await this.provisioner.provisionTenantOnTx(tx, id, {
          institutionType,
          ...snapshot,
          ...academic,
        });
        // Plan/subscription survived the wipe; lay the registration-number
        // blocks out again from it, exactly like creation does.
        await assignMissingRegistrationBlocksOnTx(tx, id);
      } else {
        await this.repository.wipeOperationalDataOnTx(tx, id, sections);
        if (sections.includes("structure")) {
          await this.provisioner.reseedDefaultAcademicStructureOnTx(tx, id, institutionType);
        }
        if (sections.includes("exams") || sections.includes("fees")) {
          await this.reseedDefaultsOnTx(tx, id, madrasa.institutionType, sections);
        }
      }
      // Keep the new audit after the wipe, in the same atomic operation.
      await this.superAdminRepo.createActivityLogOnTx(tx, {
        madrasaId: id,
        action: MADRASA_ACTIVITY.DATA_CLEANED,
        entity: "madrasa",
        entityId: id,
        details: JSON.stringify({ mode: dto.mode, sections, superAdminId: actingSuperAdminId }),
      });
    });

    // Only after the wipe committed: the institution's uploaded images
    // (photos, logo, gallery...) are no longer referenced - delete them now
    // rather than after the storage sweep's 24h grace. Background, best effort.
    if (dto.mode === "full" && madrasa.slug) {
      void queueTenantImageCleanup(tenantPrefix(madrasa.slug)).catch((error) =>
        logger.error("[STORAGE:cleanup] tenant image cleanup deferred to sweep", error),
      );
    }
  }
  /** What the institution was provisioned with, read before a factory reset
   * so the rebuild gives back the same divisions/classes/books/modules and a
   * working admin login (the creation form's selections aren't stored
   * anywhere else).
   *
   * Logins: only the Muhtamim (main admin) accounts come back, with their
   * existing password hash - so the institution is usable straight away with
   * the same credentials, like right after creation. Other staff logins and
   * custom roles were tenant data and are not restored. */
  private async snapshotProvisioningInputOnTx(tx: TransactionClient, madrasaId: number) {
    const [divisions, modules, users] = await Promise.all([
      tx.madrasaDivision.findMany({
        where: { madrasaId, isActive: 1, deletedAt: null },
        select: { divisionId: true, division: { select: { sourceTemplateId: true, ownerMadrasaId: true } } },
      }),
      tx.madrasaModule.findMany({ where: { madrasaId, isActive: 1 }, select: { moduleId: true } }),
      tx.user.findMany({
        where: { madrasaId },
        select: { name: true, email: true, passwordHash: true, isActive: true, role: { select: { keyName: true } } },
        orderBy: { id: "asc" },
      }),
    ]);
    return {
      // Which catalogue divisions the institution runs (a private copy maps
      // back to its catalogue row; a self-made division has none). Classes
      // and books are rebuilt from the catalogue under these divisions.
      templateDivisionIds: [...new Set(divisions.flatMap((d) => {
        const templateId = d.division.sourceTemplateId ?? (d.division.ownerMadrasaId === null ? d.divisionId : null);
        return templateId == null ? [] : [templateId];
      }))],
      moduleIds: modules.map((m) => m.moduleId),
      users: users
        .filter((u) => u.role?.keyName && isMuhtamimRole(u.role.keyName))
        .map((u) => ({ role: u.role!.keyName!, name: u.name, email: u.email, passwordHash: u.passwordHash })),
    };
  }

  /** Restore defaults only for the sections that were cleared. Exam-only
   * cleaning keeps regular fees; fees-only cleaning keeps existing exams. */
  private async reseedDefaultsOnTx(tx: TransactionClient, madrasaId: number, institutionType: string | null, sections: readonly MadrasaCleanSection[]) {
    const repo = this.superAdminRepo;
    const defaultExams = await repo.findDefaultExamsOnTx(tx);
    if (!defaultExams.length) {
      throw new BadRequestError(
        t({
          bn: "ডিফল্ট টেমপ্লেট নেই। ক্লিনের আগে npx prisma db seed চালান।",
          en: "Default templates are missing. Run npx prisma db seed before cleaning.",
        }),
      );
    }
    const currentYear = String(new Date().getFullYear());
    const examNames = defaultExams.map((e) => e.name);
    if (sections.includes("exams")) await repo.createDefaultExamsOnTx(tx, madrasaId, examNames, currentYear);

    const session =
      (await tx.session.findFirst({ where: { madrasaId, isActive: true }, select: { id: true } })) ??
      (await repo.createDefaultSessionOnTx(tx, madrasaId, currentYear, institutionType === "COLLEGE" ? 6 : 0));
    const activeClasses = await tx.madrasaClass.findMany({
      where: { madrasaId, isActive: 1, deletedAt: null },
      select: { classId: true, class: { select: { sourceTemplateId: true } } },
    });
    const classIds = activeClasses.map((c) => c.classId);
    const classMap = new Map(activeClasses.map((c) => [c.class.sourceTemplateId ?? c.classId, c.classId]));
    const templates = remapFeeTemplates(await repo.findDefaultFeeStructuresOnTx(tx), classMap);
    const exams = await repo.findExamsByNamesOnTx(tx, madrasaId, examNames);
    const examTemplates = templates.filter((s) => s.feeType === EXAM_FEE_CATEGORY_NAME);
    const examRows = exams.flatMap((exam) =>
      classIds.flatMap((classId) => {
        const tpl = examTemplates.find((x) => x.classId === classId) ?? examTemplates.find((x) => x.classId === null);
        return tpl ? [{ ...tpl, classId, examId: exam.id, isActive: false }] : [];
      }),
    );
    const rows = [
      ...(sections.includes("fees") ? templates.filter(
        (s) => s.feeType !== EXAM_FEE_CATEGORY_NAME && (s.classId === null || classIds.includes(s.classId)),
      ) : []),
      ...examRows,
    ];
    if (rows.length) await repo.createDefaultFeeStructuresOnTx(tx, madrasaId, rows, currentYear, session.id);
  }
}

export const madrasaCleanService = new MadrasaCleanService();
