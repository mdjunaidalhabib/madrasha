import { settingsService } from "../settings/settings.service";
import { subscriptionsService } from "./subscriptions.service";
import { invalidateSubscriptionCache } from "../../shared/subscription/subscription-state";
import {
  invalidateServicePackageCache,
  isServicePackage,
  isWebsiteOnly,
  normalizeServicePackage,
  WEBSITE_ONLY_MODULES,
} from "../../shared/subscription/service-package";
import { InstitutionType, Prisma, WebsiteStatus } from "@prisma/client";
import { buildDemoClassRoutines } from "./demo-class-routine";
import { provisionWebsiteOnTx } from "../public-website/website-template.service";
import { hashPassword } from "../../shared/utils/hash.util";
import { buildPeriodExpr } from "../../shared/utils/period-expr.util";
import { normalizeHost } from "../../shared/utils/host.util";
import {
  languagesForInstitution,
  parseInstitutionType,
  parseLanguage,
  resolveDefaultLanguage,
} from "../../shared/utils/institution.util";
import { BadRequestError, NotFoundError } from "../../shared/errors";
import { parseSuspendInput } from "../../shared/subscription/suspension";
import { TransactionClient } from "../../shared/database/transaction";
import { superAdminRepository, SuperAdminRepository } from "./superadmin.repository";
import {
  ALWAYS_PROVISIONED_ROLE_KEYS,
  DEFAULT_MADRASA_ROLES,
  DEFAULT_STUDENT_LIMIT,
  DEFAULT_USER_LIMIT,
  MADRASA_ACTIVITY,
  SUPER_ADMIN_TREND_DEFAULT_LIMIT,
  SUPER_ADMIN_TREND_ROW_LIMIT,
  WEBSITE_STATUSES,
} from "./superadmin.constants";
import { DEFAULT_ROLE_PERMISSION_KEYS } from "../../shared/permissions/baseline-role-permissions";
import { isMuhtamimRole } from "../../shared/permissions";
import { EXAM_FEE_CATEGORY_NAME } from "../fee/fee.constants";
import { snapshotTenantAcademicOnTx, remapFeeTemplates } from "./tenant-academic.service";
import { assignMissingRegistrationBlocksOnTx } from "../students/registration-block.provisioner";
import {
  CustomDomainConflictError,
  DefaultUserProtectedError,
  InvalidCustomDomainError,
  InvalidMadrasaIdError,
  InvalidPlanError,
  InvalidRoleError,
  InvalidWebsiteStatusError,
  MadrasaNotFoundError,
  MuhtamimAlreadyExistsError,
  MuhtamimRoleImmutableError,
  PlanIdRequiredError,
  SlugConflictError,
  TrashedMadrasaOperationError,
  UserEmailConflictError,
  UserEmailRequiredError,
  UserNameRequiredError,
  UserNotFoundError,
  UserPasswordTooShortError,
} from "./superadmin.types";

/** The role that always represents a madrasa's default/owner account (created on madrasa setup). */
const DEFAULT_PROTECTED_ROLE_KEY = "MUHTAMIM";

import {
  AssignPlanRequestDto,
  CreateMadrasaRequestDto,
  UpdateMadrasaRequestDto,
} from "./superadmin.dto";
import { t } from "../../shared/i18n";

/** Automatic login codes start here and count up: 501, 502, 503, ... */
const FIRST_INSTITUTION_CODE = 501;

function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

const cleanNumberArray = (v: unknown): number[] => {
  if (!Array.isArray(v)) return [];
  return v.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0);
};

/** A from/to pair for the activity log when a field actually changed. */
const changeOf = (from: string | null | undefined, to: string | null | undefined) =>
  to && to !== from ? { from: from ?? "", to } : undefined;

export class SuperAdminService {
  constructor(private readonly repository: SuperAdminRepository = superAdminRepository) {}

  /** For the detail page's quick search and previous/next buttons. */
  async listMadrasaNav() {
    const rows = await this.repository.findMadrasaNav();
    return rows.map((m) => ({ id: m.id, madrasa_no: m.madrasaNo, name: m.name, slug: m.slug, phone: m.phone, is_active: m.isActive }));
  }

  async listMadrasas(query: { q?: string; page?: unknown; limit?: unknown; service_package?: unknown }) {
    const q = String(query.q || "");
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Number(query.limit || 10));
    const offset = (page - 1) * limit;

    const where: Prisma.MadrasaWhereInput = {
      deletedAt: null,
      ...(q ? { OR: [{ name: { contains: q } }, { slug: { contains: q } }] } : {}),
      ...(isServicePackage(query.service_package) ? { servicePackage: query.service_package } : {}),
    };

    const total = await this.repository.countMadrasas(where);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const madrasas = await this.repository.findMadrasas(where, offset, limit);
    const people = await this.repository.countPeopleByMadrasa(madrasas.map((m) => m.id));

    const rows = madrasas.map((m) => {
      const sub = m.subscriptions[0];
      return {
        counts: people.get(m.id) ?? { students: 0, expelled: 0, teachers: 0, staff: 0, users: 0 },
        id: m.id,
        madrasa_no: m.madrasaNo,
        name: m.name,
        slug: m.slug,
        address: m.address,
        phone: m.phone,
        student_limit: m.studentLimit,
        user_limit: m.userLimit,
        is_active: m.isActive,
        suspension: m.isActive === 0 && m.suspendedAt
          ? { reason: m.suspensionReason, note: m.suspensionNote, since: m.suspendedAt }
          : null,
        website_status: m.websiteStatus,
        institution_type: m.institutionType,
        service_package: normalizeServicePackage(m.servicePackage),
        default_language: resolveDefaultLanguage(m.institutionType, m.defaultLanguage),
        custom_domain: m.customDomain,
        admin_domain: m.adminDomain,
        plan_id: sub?.planId ?? null,
        plan_name: sub?.plan.name ?? null,
        start_date: sub?.startDate ?? null,
        end_date: sub?.endDate ?? null,
      };
    });

    return { rows, meta: { page, limit, total, totalPages } };
  }

  listPlans() {
    return this.repository.findActivePlans();
  }

  /** An institution can only be given a plan of its own service package. */
  private async assertPlanForPackage(planId: number, servicePackage: string) {
    const plan = await this.repository.findActivePlan(planId);
    if (!plan) throw new InvalidPlanError(t({ bn: "plan_id সঠিক নয়", en: "Invalid plan_id" }));
    if (normalizeServicePackage(plan.servicePackage) !== normalizeServicePackage(servicePackage)) {
      throw new BadRequestError(t({
        bn: "নির্বাচিত প্ল্যানটি এই সার্ভিস প্যাকেজের জন্য নয়",
        en: "The selected plan does not belong to this service package",
      }));
    }
    return plan;
  }

  async assignPlanToMadrasa(madrasaId: number, dto: AssignPlanRequestDto) {
    if (!madrasaId) throw new InvalidMadrasaIdError();
    if (!dto.plan_id) throw new PlanIdRequiredError();
    const madrasa = await this.repository.findMadrasaNameSlug(madrasaId);
    if (!madrasa) throw new MadrasaNotFoundError();
    await this.assertPlanForPackage(Number(dto.plan_id), madrasa.servicePackage);

    await this.repository.runTransaction(async (tx) => {
      const subscription = await subscriptionsService.purchaseOnTx(tx, madrasaId, dto);
      await assignMissingRegistrationBlocksOnTx(tx, madrasaId, subscription.planId);
    });
    invalidateSubscriptionCache(madrasaId);
  }

  async createMadrasa(dto: CreateMadrasaRequestDto) {
    if (!dto.name)
      throw new BadRequestError(
        t({ bn: "প্রতিষ্ঠানের নাম আবশ্যক", en: "Institution name required" }),
      );

    if (dto.service_package !== undefined && dto.service_package !== null && dto.service_package !== "" && !isServicePackage(dto.service_package)) {
      throw new BadRequestError(t({ bn: "সার্ভিস প্যাকেজ সঠিক নয়", en: "Invalid service package" }));
    }
    const servicePackage = normalizeServicePackage(dto.service_package);
    const websiteOnly = isWebsiteOnly(servicePackage);
    // WEBSITE_ONLY links no academic structure; modules are forced in provisioning.
    const divisionIds = websiteOnly ? [] : cleanNumberArray(dto.divisions);
    const moduleIds = websiteOnly ? [] : cleanNumberArray(dto.modules);
    const classIds = websiteOnly ? [] : cleanNumberArray(dto.classes);
    const bookIds = websiteOnly ? [] : cleanNumberArray(dto.books);
    const default_users = dto.default_users || [];

    const institutionType = parseInstitutionType(dto.institution_type) ?? "MADRASA";

    // Checked before anything is provisioned: a website institution can't be
    // given a full-software plan, or the other way round.
    if (dto.plan_id) await this.assertPlanForPackage(Number(dto.plan_id), servicePackage);

    const rawRequestedCode = dto.slug === undefined || dto.slug === null ? "" : String(dto.slug).trim();
    const requestedCode = rawRequestedCode ? slugify(rawRequestedCode) : "";
    if (rawRequestedCode && !requestedCode) {
      throw new BadRequestError(t({
        bn: "লগইন কোডে ইংরেজি অক্ষর, সংখ্যা ও হাইফেন ব্যবহার করুন",
        en: "Use English letters, digits, and hyphens in the login code",
      }));
    }
    if (requestedCode && (await this.repository.findAllMadrasaSlugs()).some(({ slug }) => slug === requestedCode)) {
      throw new BadRequestError(t({ bn: "এই লগইন কোডটি ইতিমধ্যে ব্যবহৃত হচ্ছে। অন্য কোড দিন।", en: "This login code is already in use. Choose another code." }));
    }
    // Automatic codes remain the default. Explicit codes are checked against
    // every institution, including trashed ones, because slugs are unique.
    for (let attempt = 1; ; attempt++) {
      const finalSlug = requestedCode || await this.nextInstitutionCode();
      try {
        return await this.createMadrasaWithSlug(dto, finalSlug, {
          institutionType, servicePackage, divisionIds, moduleIds, classIds, bookIds, default_users,
        });
      } catch (err: any) {
        const slugTaken = err?.code === "P2002" && String(err?.meta?.target ?? "").includes("slug");
        if (slugTaken && requestedCode) {
          throw new BadRequestError(t({
            bn: "এই লগইন কোডটি ইতিমধ্যে ব্যবহৃত হচ্ছে। অন্য কোড দিন।",
            en: "This login code is already in use. Choose another code.",
          }));
        }
        if (!slugTaken || attempt >= 5) throw err;
      }
    }
  }

  /** The next free automatic login code: one past the highest all-digit code
   * ever used (trashed institutions included, so a code is never reused),
   * starting at FIRST_INSTITUTION_CODE. */
  async nextInstitutionCode(): Promise<string> {
    const rows = await this.repository.findAllMadrasaSlugs();
    const highest = rows.reduce((max, { slug }) => (/^\d+$/.test(slug) ? Math.max(max, Number(slug)) : max), FIRST_INSTITUTION_CODE - 1);
    return String(highest + 1);
  }

  async checkInstitutionCode(rawCode: unknown, excludeId?: number) {
    const raw = String(rawCode ?? "").trim();
    const code = slugify(raw);
    if (!raw || !code) return { code, valid: false, available: false };
    const used = excludeId
      ? await this.repository.findSlugConflict(code, excludeId)
      : (await this.repository.findAllMadrasaSlugs()).some(({ slug }) => slug === code);
    return { code, valid: true, available: !used };
  }

  private async createMadrasaWithSlug(
    dto: CreateMadrasaRequestDto,
    finalSlug: string,
    { institutionType, servicePackage, divisionIds, moduleIds, classIds, bookIds, default_users }: {
      institutionType: NonNullable<ReturnType<typeof parseInstitutionType>>;
      servicePackage: string;
      divisionIds: number[];
      moduleIds: number[];
      classIds: number[];
      bookIds: number[];
      default_users: NonNullable<CreateMadrasaRequestDto["default_users"]>;
    },
  ) {
    const result = await this.repository.runTransaction(async (tx) => {
      const madrasa = await this.repository.createMadrasaOnTx(tx, {
        name: dto.name,
        address: dto.address || null,
        phone: dto.phone || null,
        slug: finalSlug,
        studentLimit: Number(dto.student_limit) || DEFAULT_STUDENT_LIMIT,
        userLimit: Number(dto.user_limit) || DEFAULT_USER_LIMIT,
        institutionType,
        servicePackage,
        defaultLanguage: parseLanguage(dto.default_language) ?? null,
        isActive: 1,
      });
      const madrasaId = madrasa.id;

      await this.provisionTenantOnTx(tx, madrasaId, {
        institutionType,
        servicePackage,
        divisionIds,
        moduleIds,
        classIds,
        bookIds,
        users: default_users,
      });

      /* ========================= PLAN ========================= */
      if (dto.plan_id) {
        const plan = await this.repository.findActivePlanOnTx(tx, Number(dto.plan_id));
        if (!plan) throw new InvalidPlanError(t({ bn: "plan_id সঠিক নয়", en: "Invalid plan_id" }));

        await subscriptionsService.purchaseOnTx(tx, madrasaId, dto);

        // Every activated class gets its registration-number block from the
        // plan (default: 50 numbers per madrasa class), one after
        // another - the madrasa admin can change them later.
        // (WEBSITE_ONLY has no classes, so there is nothing to lay out.)
        if (!isWebsiteOnly(servicePackage)) await assignMissingRegistrationBlocksOnTx(tx, madrasaId, plan.id);
      }

      /* ========================= LOG ========================= */
      await this.repository.createActivityLogOnTx(tx, {
        madrasaId,
        action: MADRASA_ACTIVITY.CREATED,
        entity: "madrasa",
        entityId: madrasaId,
        details: JSON.stringify({ name: dto.name, slug: finalSlug }),
      });

      return { madrasaId, finalSlug };
    });

    invalidateSubscriptionCache(result.madrasaId);
    invalidateServicePackageCache(result.madrasaId);
    return result;
  }

  /** Everything a freshly created institution receives AFTER its Madrasa row
   * exists: default roles + permissions, default users, the division/module/
   * class/book selection, the seeded exam/grade/setting/session/fee-structure
   * templates and the demo exam routines.
   *
   * Single source of truth, used by BOTH createMadrasa and the Super Admin
   * "ক্লিন → সব কিছু (ফ্যাক্টরি রিসেট)" flow (madrasa-clean.service.ts), so a
   * factory-reset institution is rebuilt by exactly the code that built it
   * the first time and the two can never drift apart. Plan/subscription
   * handling stays with the caller (createMadrasa assigns one; a reset keeps
   * the existing one). Must run on an institution with none of these rows. */
  async provisionTenantOnTx(
    tx: TransactionClient,
    madrasaId: number,
    input: {
      institutionType: NonNullable<ReturnType<typeof parseInstitutionType>>;
      /** Omitted = read from the Madrasa row (factory reset keeps the package). */
      servicePackage?: string;
      divisionIds: number[];
      moduleIds: number[];
      classIds: number[];
      bookIds: number[];
      users: {
        role: string;
        name?: string;
        email: string;
        password?: string;
        passwordHash?: string;
      }[];
    },
  ) {
    const { institutionType, divisionIds, moduleIds, bookIds } = input;
    let { classIds } = input;
    const default_users = input.users;

    /* ========================= ROLES ========================= */
    const roleMap: Record<string, number> = {};
    const requestedRoleKeys = new Set(default_users.map((u) => u.role?.toUpperCase()));
    const rolesToCreate = DEFAULT_MADRASA_ROLES.filter(
      (r) => ALWAYS_PROVISIONED_ROLE_KEYS.includes(r.key) || requestedRoleKeys.has(r.key),
    );
    for (const r of rolesToCreate) {
      const role = await this.repository.createRoleOnTx(tx, madrasaId, r.key, r.name);
      roleMap[r.key] = role.id;

      // MUHTAMIM bypasses permission checks entirely (isMuhtamimRole
      // short-circuit) and can never actually be restricted by these rows -
      // it's seeded with the full catalog purely so the Roles & Permissions
      // UI shows an accurate "all permissions" count instead of a
      // misleading empty one. TALIMAT/ACCOUNTANT get their real, editable
      // default set from DEFAULT_ROLE_PERMISSION_KEYS.
      const permissionRows = isMuhtamimRole(r.key)
        ? await this.repository.findAllPermissionIdsOnTx(tx)
        : DEFAULT_ROLE_PERMISSION_KEYS[r.key]?.length
          ? await this.repository.findPermissionIdsByKeysOnTx(
              tx,
              DEFAULT_ROLE_PERMISSION_KEYS[r.key],
            )
          : [];

      if (permissionRows.length) {
        await this.repository.setRolePermissionsOnTx(
          tx,
          role.id,
          permissionRows.map((p) => p.id),
        );
      }
    }

    /* ========================= USERS ========================= */
    for (const u of default_users) {
      const roleKey = u.role?.toUpperCase();
      const roleId = roleMap[roleKey];
      if (!roleId) continue;

      const hashed = u.passwordHash ?? (await hashPassword(u.password as string));

      await this.repository.createUserOnTx(tx, {
        madrasaId,
        name: u.name || roleKey,
        email: u.email,
        passwordHash: hashed,
        roleId,
        isActive: 1,
      });
    }

    // WEBSITE_ONLY package: no academic structure or academic seeding at all -
    // only the website modules, roles/users (above) and the website itself.
    const servicePackage = normalizeServicePackage(
      input.servicePackage ??
        (await tx.madrasa.findUnique({ where: { id: madrasaId }, select: { servicePackage: true } }))?.servicePackage,
    );
    if (isWebsiteOnly(servicePackage)) {
      await this.activateWebsiteOnlyModulesOnTx(tx, madrasaId, { seedRows: true });
      await provisionWebsiteOnTx(tx, madrasaId);
      return;
    }

    const { classMap } = await this.seedAndActivate(tx, madrasaId, divisionIds, moduleIds, classIds, bookIds);
    await this.provisionAcademicDefaultsOnTx(tx, madrasaId, institutionType, classMap);
    await provisionWebsiteOnTx(tx, madrasaId);
  }

  /** WEBSITE_ONLY: exactly dashboard/settings/website active, every other
   * module row inactive. Academic data is never touched. */
  private async activateWebsiteOnlyModulesOnTx(tx: TransactionClient, madrasaId: number, options: { seedRows?: boolean } = {}) {
    const [allModules, websiteModules] = await Promise.all([
      this.repository.findAllModuleIdsOnTx(tx),
      this.repository.findModuleIdsByKeysOnTx(tx, WEBSITE_ONLY_MODULES),
    ]);
    if (allModules.length) {
      await this.repository.seedMadrasaModulesOnTx(
        tx,
        allModules.map((m) => ({ madrasaId, moduleId: m.id, isActive: 0 })),
      );
    }
    if (!options.seedRows) await this.repository.deactivateAllMadrasaModulesOnTx(tx, madrasaId);
    await this.repository.activateMadrasaModulesOnTx(tx, madrasaId, websiteModules.map((m) => m.id));
  }

  /** Exams, grades, settings, the default session, fee structures and the
   * demo class/exam routines - everything academic a FULL institution gets.
   * Runs at creation, and once when a WEBSITE_ONLY institution is upgraded
   * to FULL (it never received these). */
  private async provisionAcademicDefaultsOnTx(
    tx: TransactionClient,
    madrasaId: number,
    institutionType: NonNullable<ReturnType<typeof parseInstitutionType>>,
    classMap: Map<number, number>,
  ) {
    let classIds: number[];
    classIds = (await tx.madrasaClass.findMany({
      where: { madrasaId, isActive: 1, deletedAt: null }, select: { classId: true },
    })).map((row) => row.classId);

    /* ================= SEEDED PROVISIONING TEMPLATES =================
       prisma seed stores reusable defaults only; it never creates a
       madrasa. Every new madrasa receives a snapshot of the active
       templates, so later seed changes affect future madrasas only. */
    const defaultExams = await this.repository.findDefaultExamsOnTx(tx);
    const defaultGeneralGrades = await this.repository.findDefaultGeneralGradesOnTx(tx);
    const defaultMadrasaGrades = await this.repository.findDefaultMadrasaGradesOnTx(tx);
    const defaultSettings = await this.repository.findDefaultSettingsOnTx(tx);

    const templatesReady =
      defaultExams.length > 0 &&
      defaultGeneralGrades.length > 0 &&
      defaultMadrasaGrades.length > 0 &&
      defaultSettings.some((setting) => setting.name === "fail_mark");
    if (!templatesReady) {
      throw new BadRequestError(
        t({
          bn: "নতুন প্রতিষ্ঠানের টেমপ্লেট নেই। প্রতিষ্ঠান তৈরির আগে npx prisma db seed চালান।",
          en: "New-institution templates are missing. Run npx prisma db seed before creating an institution.",
        }),
      );
    }

    const currentYear = String(new Date().getFullYear());
    await this.repository.createDefaultExamsOnTx(
      tx,
      madrasaId,
      defaultExams.map((exam) => exam.name),
      currentYear,
    );
    await this.repository.createDefaultGeneralGradesOnTx(tx, madrasaId, defaultGeneralGrades);
    // মুমতাজ-ধরনের madrasa grade শুধু মাদ্রাসার জন্য; স্কুল/কলেজ/কিন্ডারগার্টেন কেবল general grade পায়।
    if (institutionType === "MADRASA") {
      await this.repository.createDefaultMadrasaGradesOnTx(tx, madrasaId, defaultMadrasaGrades);
    }
    await this.repository.createDefaultSettingsOnTx(tx, madrasaId, defaultSettings);

    // Which just-created Exam.id(s) every পরীক্ষার ফি structure below should
    // link to. Fanned out one dormant row per exam so each activates
    // independently once that specific exam is scheduled/activated - see
    // DormantExams spec §3.
    const createdExams = await this.repository.findExamsByNamesOnTx(
      tx,
      madrasaId,
      defaultExams.map((exam) => exam.name),
    );

    /* ================= DEFAULT SESSION =================
       Every madrasa needs at least one Session before students can be
       admitted or fee structures attached - seed "the current calendar
       year" and mark it current. */
    // Colleges run a July-June academic year ("2026-2027"); everyone else a
    // calendar year.
    const defaultSession = await this.repository.createDefaultSessionOnTx(
      tx,
      madrasaId,
      currentYear,
      institutionType === "COLLEGE" ? 6 : 0,
    );

    /* ================= DEFAULT FEE STRUCTURE TEMPLATES =================
       Optional, unlike the templates above - an empty set never blocks
       madrasa creation. Only copies class-specific templates for classes
       this madrasa actually activated (classIds); generic ones
       (classId null) always copy.

       পরীক্ষার ফি is laid out exactly like ExamFeeService keeps it later
       (dynamic, বিভাগভিত্তিক): one dormant row (isActive: false) per
       created exam x activated class, each linked to its own Exam.id and
       class - the class's own template amount, else the generic one. A
       new student is never billed for an exam that hasn't been scheduled
       yet, and each exam's fee activates independently of the others,
       only by ইহতেমাম (PATCH /fee-structures/exam-fees/:examId/status),
       and only while তা'লীমাত has the exam itself switched on - an
       exam's first routine switches the exam on, never its fee.
       Default exams cover সকল বিভাগ, so every
       activated class gets a row. */
    const defaultFeeStructures = remapFeeTemplates(
      await this.repository.findDefaultFeeStructuresOnTx(tx), classMap,
    );
    const examFeeTemplates = defaultFeeStructures.filter(
      (s) => s.feeType === EXAM_FEE_CATEGORY_NAME,
    );
    const examFeeRows = createdExams.flatMap((exam) =>
      classIds.flatMap((classId) => {
        const template =
          examFeeTemplates.find((t) => t.classId === classId) ??
          examFeeTemplates.find((t) => t.classId === null);
        return template ? [{ ...template, classId, examId: exam.id, isActive: false }] : [];
      }),
    );
    const relevantFeeStructures = [
      ...defaultFeeStructures.filter(
        (s) =>
          s.feeType !== EXAM_FEE_CATEGORY_NAME &&
          (s.classId === null || classIds.includes(s.classId)),
      ),
      ...examFeeRows,
    ];
    if (relevantFeeStructures.length) {
      await this.repository.createDefaultFeeStructuresOnTx(
        tx,
        madrasaId,
        relevantFeeStructures,
        currentYear,
        defaultSession.id,
      );
    }

    /* ================= DEFAULT EXAM ROUTINE (DEMO) =================
       Gives every freshly created madrasa a ready-to-edit exam schedule
       instead of a blank one - one placeholder routine per class/subject
       per default exam, spaced a month+ apart so the four exams don't
       collide on the calendar. Deliberately does NOT touch Exam.isActive:
       these default exams stay dormant (see DormantExams note above)
       until an admin genuinely activates one, exactly like today - a demo
       routine existing is not the same as an admin scheduling a real one,
       so it must never itself trigger fee/invoice/guardian-notification
       side effects. Written straight to the DB (not through
       routineService.createExamRoutine) specifically to bypass those
       hooks. All rows land as DRAFT so nothing looks "published" to
       students/guardians until an admin reviews and publishes it. */
    const routineSeedBooks = await this.repository.findBooksForRoutineSeedOnTx(tx, madrasaId);
    const booksByClassId = new Map<number, { subject: string; divisionId: number | null }[]>();
    for (const b of routineSeedBooks) {
      const list = booksByClassId.get(b.classId) ?? [];
      list.push({
        subject: b.nameBn || b.name || "বিষয়",
        divisionId: b.class?.divisionId ?? null,
      });
      booksByClassId.set(b.classId, list);
    }

    await this.repository.createClassRoutinesOnTx(
      tx,
      buildDemoClassRoutines(madrasaId, [...booksByClassId.keys()], booksByClassId),
    );

    const examIdByName = new Map(createdExams.map((e) => [e.name, e.id]));
    // Days from madrasa-creation date to that exam's first demo day - kept
    // a month+ apart purely so the four exams don't overlap on the
    // calendar; admins are expected to edit these to real dates anyway.
    const DEMO_EXAM_START_OFFSET_DAYS: Record<string, number> = {
      monthly: 7,
      first_term: 45,
      second_term: 135,
      annual: 225,
    };

    const routineRows: Prisma.ExamRoutineCreateManyInput[] = [];
    for (const defExam of defaultExams) {
      const examId = examIdByName.get(defExam.name);
      if (!examId) continue;

      const baseDate = new Date();
      baseDate.setDate(baseDate.getDate() + (DEMO_EXAM_START_OFFSET_DAYS[defExam.keyName] ?? 30));

      for (const [classId, books] of booksByClassId) {
        books.forEach((book, dayIndex) => {
          const examDate = new Date(baseDate);
          examDate.setDate(examDate.getDate() + dayIndex);
          routineRows.push({
            madrasaId,
            examId,
            classId,
            divisionId: book.divisionId,
            subject: book.subject,
            examDate,
            startTime: "10:00",
            endTime: "12:00",
            status: "DRAFT",
          });
        });
      }
    }

    await this.repository.createExamRoutinesOnTx(tx, routineRows);
  }

  private async seedAndActivate(
    tx: TransactionClient,
    madrasaId: number,
    divisionIds: number[],
    moduleIds: number[],
    classIds: number[],
    bookIds: number[],
    options: { resetFirst?: boolean } = {},
  ) {
    const academic = await snapshotTenantAcademicOnTx(tx, madrasaId, {
      divisionIds, classIds, bookIds,
    }, { replace: options.resetFirst });
    if (options.resetFirst) await this.repository.deactivateAllMadrasaModulesOnTx(tx, madrasaId);

    /* ========================= MODULES ========================= */
    const allModules = await this.repository.findAllModuleIdsOnTx(tx);
    if (allModules.length) {
      await this.repository.seedMadrasaModulesOnTx(
        tx,
        allModules.map((m) => ({
          madrasaId,
          moduleId: m.id,
          isActive: options.resetFirst ? 0 : 1,
        })),
      );
    }
    await this.repository.activateMadrasaModulesOnTx(tx, madrasaId, moduleIds);

    return academic;
  }

  /** The catalogue selection a brand-new institution of this type gets, the
   * way the create form builds it: the given catalogue divisions (all of the
   * type when none is given or none of them is still in the catalogue), with
   * every active class and every book under them. */
  async catalogAcademicSelectionOnTx(
    tx: TransactionClient,
    institutionType: InstitutionType,
    templateDivisionIds: number[] = [],
  ) {
    const findDivisions = (ids?: number[]) =>
      tx.division.findMany({
        where: { ownerMadrasaId: null, institutionType, ...(ids ? { id: { in: ids } } : {}) },
        select: { id: true },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      });
    let divisions = templateDivisionIds.length ? await findDivisions(templateDivisionIds) : [];
    if (!divisions.length) divisions = await findDivisions();
    const divisionIds = divisions.map((row) => row.id);
    const classes = await tx.class.findMany({
      where: { ownerMadrasaId: null, isActive: true, divisionId: { in: divisionIds } },
      select: { id: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    const classIds = classes.map((row) => row.id);
    const books = await tx.book.findMany({
      where: { ownerMadrasaId: null, classId: { in: classIds } },
      select: { id: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    return { divisionIds, classIds, bookIds: books.map((row) => row.id) };
  }

  /** Restore the institution-type catalogue structure after a section clean. */
  async reseedDefaultAcademicStructureOnTx(
    tx: TransactionClient,
    madrasaId: number,
    institutionType: InstitutionType,
  ) {
    const selection = await this.catalogAcademicSelectionOnTx(tx, institutionType);
    await snapshotTenantAcademicOnTx(tx, madrasaId, selection, { replace: true, institutionType });
    await assignMissingRegistrationBlocksOnTx(tx, madrasaId, undefined, { fillFreeRangesFromOne: true });
  }

  async updateMadrasa(id: number, dto: UpdateMadrasaRequestDto) {
    if (!id) throw new InvalidMadrasaIdError();

    if (
      dto.website_status &&
      !(WEBSITE_STATUSES as readonly string[]).includes(String(dto.website_status))
    ) {
      throw new InvalidWebsiteStatusError();
    }

    // The slug is the login code: tenant lookup lowercases it and keeps only
    // a-z, 0-9 and "-", so it must be stored in exactly that form - a raw
    // "Arqam" saved here could never be logged into.
    let normalizedSlug: string | undefined;
    if (dto.slug !== undefined && dto.slug !== null && String(dto.slug).trim() !== "") {
      normalizedSlug = slugify(String(dto.slug));
      if (!normalizedSlug) {
        throw new BadRequestError(t({
          bn: "কোডে শুধু ইংরেজি অক্ষর (a-z), সংখ্যা (0-9) ও হাইফেন (-) ব্যবহার করুন।",
          en: "Use only English letters (a-z), digits (0-9) and hyphens (-) in the code.",
        }));
      }
      if (await this.repository.findSlugConflict(normalizedSlug, id)) {
        throw new BadRequestError(t({
          bn: `"${normalizedSlug}" কোডটি অন্য একটি প্রতিষ্ঠান ব্যবহার করছে। অন্য কোড দিন।`,
          en: `The code "${normalizedSlug}" is already used by another institution. Choose another code.`,
        }));
      }
    }

    // undefined = "not part of this update" (unchanged), null/"" = "clear it".
    let normalizedCustomDomain: string | null | undefined;
    if (dto.custom_domain !== undefined) {
      if (dto.custom_domain === null || dto.custom_domain === "") {
        normalizedCustomDomain = null;
      } else {
        normalizedCustomDomain = normalizeHost(dto.custom_domain);
        if (!normalizedCustomDomain) throw new InvalidCustomDomainError();

        const conflict = await this.repository.findActiveCustomDomainConflict(
          normalizedCustomDomain,
          id,
        );
        if (conflict) throw new CustomDomainConflictError();
      }
    }

    let normalizedAdminDomain: string | null | undefined;
    if (dto.admin_domain !== undefined) {
      if (dto.admin_domain !== null && typeof dto.admin_domain !== "string") throw new InvalidCustomDomainError();
      normalizedAdminDomain = dto.admin_domain?.trim() ? normalizeHost(dto.admin_domain) : null;
      if (dto.admin_domain?.trim() && !normalizedAdminDomain) throw new InvalidCustomDomainError();
      if (normalizedAdminDomain && (normalizedAdminDomain.length > 190 || normalizedAdminDomain.split(".").some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))) throw new InvalidCustomDomainError();
      if (normalizedAdminDomain && normalizedAdminDomain === normalizedCustomDomain) {
        throw new BadRequestError(t({ bn: "ওয়েবসাইট ও অ্যাডমিন প্যানেলের জন্য আলাদা ডোমেইন দিন।", en: "Use separate domains for the website and admin panel." }));
      }
      if (normalizedAdminDomain && await this.repository.findAdminDomainConflict(normalizedAdminDomain, id)) {
        throw new CustomDomainConflictError();
      }
    }

    // Only touch divisions/modules/classes/books when the client actually
    // sent them (edit form) — undefined means "not part of this update".
    const divisionIds = dto.divisions !== undefined ? cleanNumberArray(dto.divisions) : null;
    const moduleIds = dto.modules !== undefined ? cleanNumberArray(dto.modules) : null;
    const classIds = dto.classes !== undefined ? cleanNumberArray(dto.classes) : null;
    const bookIds = dto.books !== undefined ? cleanNumberArray(dto.books) : null;

    // Current values, so the log can show "old → new" for what changed.
    const before = await this.repository.findMadrasaNameSlug(id);
    const beforePlan = before?.subscriptions[0];

    if (dto.service_package !== undefined && dto.service_package !== null && dto.service_package !== "" && !isServicePackage(dto.service_package)) {
      throw new BadRequestError(t({ bn: "সার্ভিস প্যাকেজ সঠিক নয়", en: "Invalid service package" }));
    }
    // Omitted = unchanged. WEBSITE_ONLY -> FULL is an upgrade: the request's
    // divisions/modules/classes/books then apply and the academic defaults the
    // institution never received are provisioned once.
    const requestedPackage = isServicePackage(dto.service_package) ? dto.service_package : undefined;
    const beforePackage = normalizeServicePackage(before?.servicePackage);
    const afterPackage = requestedPackage ?? beforePackage;
    const websiteOnlyAfter = isWebsiteOnly(afterPackage);
    const upgrading = isWebsiteOnly(beforePackage) && !websiteOnlyAfter;
    const downgrading = !isWebsiteOnly(beforePackage) && websiteOnlyAfter;

    // A package switch needs a plan of the new package in the same request,
    // and any plan sent must belong to the (new) package.
    if ((upgrading || downgrading) && !dto.plan_id) {
      throw new BadRequestError(upgrading
        ? t({ bn: "পূর্ণ সফটওয়্যারে আপগ্রেডের জন্য একটি পূর্ণ সফটওয়্যার প্ল্যান বাছুন", en: "Choose a full-software plan to upgrade" })
        : t({ bn: "শুধু ওয়েবসাইটে পরিবর্তনের জন্য একটি ওয়েবসাইট প্ল্যান বাছুন", en: "Choose a website plan to switch to website only" }));
    }
    if (dto.plan_id) await this.assertPlanForPackage(Number(dto.plan_id), afterPackage);

    // The institution type is fixed for FULL institutions: grading (GPA vs
    // madrasa grades), print language, session month and the academic
    // catalogue all hang off it, so a later switch would silently corrupt
    // existing data. A WEBSITE_ONLY institution has none of that (the type
    // only sets the website's language/wording), so its type can change -
    // while it stays WEBSITE_ONLY or in the very request that upgrades it, so
    // the academic catalogue below is provisioned for the new type.
    // Re-sending the unchanged type is always fine.
    const requestedType = parseInstitutionType(dto.institution_type);
    const typeChanging = !!before && !!requestedType && requestedType !== before.institutionType;
    if (typeChanging && !isWebsiteOnly(beforePackage)) {
      throw new BadRequestError(t({
        bn: "প্রতিষ্ঠান তৈরির পর ধরন পরিবর্তন করা যায় না।",
        en: "The institution type cannot be changed after creation.",
      }));
    }
    const institutionType = (typeChanging ? requestedType : before?.institutionType) ?? "MADRASA";
    // Keep the language override only when the (new) type offers it.
    const requestedLanguage = parseLanguage(dto.default_language);
    let defaultLanguage = requestedLanguage;
    if (typeChanging) {
      const stored = requestedLanguage === undefined ? before?.defaultLanguage ?? null : requestedLanguage;
      defaultLanguage = stored && (languagesForInstitution(institutionType) as string[]).includes(stored) ? (stored as typeof requestedLanguage) : null;
    }

    let newPlanId: number | null = null;
    let newPlanName: string | null = null;

    await this.repository.runTransaction(async (tx) => {
      let purchased = false;
      await this.repository.updateMadrasaFieldsOnTx(tx, id, {
        ...(dto.name ? { name: dto.name } : {}),
        ...(normalizedSlug ? { slug: normalizedSlug } : {}),
        address: dto.address || null,
        phone: dto.phone || null,
        ...(Number(dto.student_limit) ? { studentLimit: Number(dto.student_limit) } : {}),
        ...(Number(dto.user_limit) ? { userLimit: Number(dto.user_limit) } : {}),
        ...(dto.is_active === undefined ? {} : { isActive: Number(dto.is_active) }),
        ...(dto.website_status ? { websiteStatus: dto.website_status as WebsiteStatus } : {}),
        ...(normalizedCustomDomain === undefined ? {} : { customDomain: normalizedCustomDomain }),
        ...(normalizedAdminDomain === undefined ? {} : { adminDomain: normalizedAdminDomain }),
        ...(defaultLanguage === undefined ? {} : { defaultLanguage }),
        ...(requestedPackage ? { servicePackage: requestedPackage } : {}),
        // Saved before the upgrade provisioning below, which reads the type.
        ...(typeChanging ? { institutionType } : {}),
      });

      if (dto.plan_id) {
        const plan = await this.repository.findActivePlanOnTx(tx, Number(dto.plan_id));
        if (!plan) throw new InvalidPlanError();
        newPlanId = plan.id;
        newPlanName = plan.name;

        const current = await tx.madrasaSubscription.findFirst({
          where: { madrasaId: id, isActive: 1 },
          orderBy: { id: "desc" },
        });
        // Existing edit forms submit the unchanged plan on every save.
        if (current?.planId !== plan.id) {
          const subscription = await subscriptionsService.purchaseOnTx(tx, id, dto);
          newPlanId = subscription.planId;
          purchased = true;
        }
      }
      // A purchase already took the discount; otherwise it applies to the current term.
      const discountChange = dto.discount_amount !== undefined && !purchased
        ? await subscriptionsService.updateDiscountOnTx(tx, id, dto.discount_amount)
        : null;
      const termChange = dto.subscription_term
        ? await subscriptionsService.updateTermOnTx(tx, id, dto.subscription_term)
        : null;

      if (websiteOnlyAfter) {
        // WEBSITE_ONLY: divisions/classes/books are ignored (never touched) and
        // the active modules are forced to dashboard/settings/website.
        await this.activateWebsiteOnlyModulesOnTx(tx, id);
      } else if (upgrading || divisionIds !== null || moduleIds !== null || classIds !== null || bookIds !== null) {
        const [currentDivisions, currentClasses, currentBooks, currentModules] = await Promise.all([
          tx.madrasaDivision.findMany({ where: { madrasaId: id, isActive: 1, deletedAt: null }, select: { divisionId: true, division: { select: { sourceTemplateId: true } } } }),
          tx.madrasaClass.findMany({ where: { madrasaId: id, isActive: 1, deletedAt: null }, select: { classId: true, class: { select: { sourceTemplateId: true } } } }),
          tx.madrasaBook.findMany({ where: { madrasaId: id, isActive: 1, deletedAt: null }, select: { bookId: true, book: { select: { sourceTemplateId: true } } } }),
          tx.madrasaModule.findMany({ where: { madrasaId: id, isActive: 1 }, select: { moduleId: true } }),
        ]);
        let selection = {
          divisionIds: divisionIds ?? currentDivisions.map((r) => r.division.sourceTemplateId ?? r.divisionId),
          classIds: classIds ?? currentClasses.map((r) => r.class.sourceTemplateId ?? r.classId),
          bookIds: bookIds ?? currentBooks.map((r) => r.book.sourceTemplateId ?? r.bookId),
        };
        if (upgrading) {
          // Only catalogue divisions of the (possibly just changed) type can be
          // linked; none of them chosen = the type's whole catalogue, the same
          // default a new institution gets.
          const validDivisions = await tx.division.findMany({
            where: { ownerMadrasaId: null, institutionType, id: { in: selection.divisionIds } },
            select: { id: true },
          });
          if (!validDivisions.length) selection = await this.catalogAcademicSelectionOnTx(tx, institutionType);
        }
        // The snapshot reads the type saved above on this transaction.
        const academic = await this.seedAndActivate(
          tx,
          id,
          selection.divisionIds,
          moduleIds ?? currentModules.map((r) => r.moduleId),
          selection.classIds,
          selection.bookIds,
          { resetFirst: true },
        );
        if (upgrading && before) {
          const [examCount, sessionCount] = await Promise.all([
            tx.exam.count({ where: { madrasaId: id } }),
            tx.session.count({ where: { madrasaId: id } }),
          ]);
          if (!examCount && !sessionCount) {
            await this.provisionAcademicDefaultsOnTx(tx, id, institutionType, academic.classMap);
          }
        }
      }

      // Newly activated classes (or a new plan) - fill in any missing
      // registration-number blocks from the current plan.
      await assignMissingRegistrationBlocksOnTx(tx, id);

      await this.repository.createActivityLogOnTx(tx, {
        madrasaId: id,
        action: MADRASA_ACTIVITY.UPDATED,
        entity: "madrasa",
        entityId: id,
        details: JSON.stringify({
          name: changeOf(before?.name, dto.name),
          slug: changeOf(before?.slug, normalizedSlug),
          // The edit form re-sends status/plan on every save - log them only
          // when they actually changed, so unchanged values don't show up.
          website_status: changeOf(before?.websiteStatus, dto.website_status),
          service_package: changeOf(before?.servicePackage, requestedPackage),
          institution_type: typeChanging ? changeOf(before?.institutionType, institutionType) : undefined,
          plan:
            newPlanName && newPlanId !== beforePlan?.planId
              ? { from: beforePlan?.plan?.name ?? "", to: newPlanName }
              : undefined,
          ...(discountChange ?? {}),
          ...(termChange ?? {}),
        }),
      });
    });
    invalidateSubscriptionCache(id);
    invalidateServicePackageCache(id);
  }

  async getMadrasaDetail(id: number) {
    if (!id) throw new InvalidMadrasaIdError();

    const madrasa = await this.repository.findMadrasaDetail(id);
    if (!madrasa) throw new MadrasaNotFoundError();
    const [subscription, stats] = await Promise.all([
      settingsService.getMyPlan(id),
      this.repository.countPeopleDetail(id),
    ]);

    return {
      id: madrasa.id,
      madrasa_no: madrasa.madrasaNo,
      name: madrasa.name,
      slug: madrasa.slug,
      address: madrasa.address,
      phone: madrasa.phone,
      student_limit: madrasa.studentLimit,
      user_limit: madrasa.userLimit,
      is_active: madrasa.isActive,
      suspension: madrasa.isActive === 0 && madrasa.suspendedAt
        ? { reason: madrasa.suspensionReason, note: madrasa.suspensionNote, since: madrasa.suspendedAt }
        : null,
      website_status: madrasa.websiteStatus,
      institution_type: madrasa.institutionType,
      service_package: normalizeServicePackage(madrasa.servicePackage),
      default_language: madrasa.defaultLanguage ?? null,
      custom_domain: madrasa.customDomain,
      admin_domain: madrasa.adminDomain,
      subscription,
      stats,
      created_at: madrasa.createdAt,
      plan_id: madrasa.subscriptions[0]?.planId ?? null,
      start_date: madrasa.subscriptions[0]?.startDate ?? null,
      end_date: madrasa.subscriptions[0]?.endDate ?? null,
      divisions: madrasa.madrasaDivisions.flatMap((d) => {
        const templateId = d.division.sourceTemplateId ?? (d.division.ownerMadrasaId === null ? d.divisionId : null);
        return templateId === null ? [] : [templateId];
      }),
      modules: madrasa.madrasaModules.map((m) => m.moduleId),
    };
  }

  async activateMadrasa(id: number) {
    const result = await this.repository.activateMadrasa(id);

    if (!result.count) {
      const madrasa = await this.repository.findMadrasaDeletedAt(id);
      if (!madrasa) throw new MadrasaNotFoundError();
      if (madrasa.deletedAt) {
        throw new TrashedMadrasaOperationError(
          t({
            bn: "এই প্রতিষ্ঠানটি ট্র্যাশে আছে। আগে ট্র্যাশ পেজ থেকে পুনরুদ্ধার করুন।",
            en: "This institution is in trash. Restore it from the Trash page first.",
          }),
        );
      }
    }
  }

  async suspendMadrasa(id: number, body?: unknown) {
    const result = await this.repository.suspendMadrasa(id, parseSuspendInput(body));

    if (!result.count) {
      const madrasa = await this.repository.findMadrasaDeletedAt(id);
      if (!madrasa) throw new MadrasaNotFoundError();
      if (madrasa.deletedAt) {
        throw new TrashedMadrasaOperationError(
          t({
            bn: "এই প্রতিষ্ঠানটি ইতিমধ্যে ট্র্যাশে আছে।",
            en: "This institution is already in trash.",
          }),
        );
      }
    }
  }

  /** Temporary student-limit exemption (shared/subscription/student-limit.ts):
   * for `days` days new admissions/approvals are allowed past the limit.
   * days = 0 removes it (limit enforced again). Returns the new end time. */
  async setStudentLimitExemption(id: number, body: { days?: unknown } | undefined) {
    const days = Number(body?.days);
    if (!Number.isInteger(days) || days < 0 || days > 365) {
      throw new BadRequestError(t({ bn: "ছাড়ের দিন ০ থেকে ৩৬৫ এর মধ্যে দিন", en: "Exemption days must be 0 to 365" }));
    }
    const until = days === 0 ? null : new Date(Date.now() + days * 86_400_000);
    const result = await this.repository.setStudentLimitExemption(id, until);
    if (!result.count) throw new MadrasaNotFoundError();
    return { exempt_until: until };
  }

  async trashMadrasa(id: number) {
    await this.repository.trashMadrasa(id);
  }

  async listTrash() {
    const rows = await this.repository.findTrash();
    return rows.map((m) => ({
      id: m.id,
      name: m.name,
      slug: m.slug,
      deleted_at: m.deletedAt,
      created_at: m.createdAt,
      is_active: m.isActive,
    }));
  }

  async restoreMadrasa(id: number) {
    const madrasa = await this.repository.findTrashedMadrasaSlug(id);
    if (!madrasa)
      throw new NotFoundError(
        t({ bn: "ট্র্যাশে থাকা প্রতিষ্ঠান পাওয়া যায়নি", en: "Trashed institution not found" }),
      );

    // Safety net: a trashed madrasa's slug is reserved (see nextInstitutionCode),
    // so this should never actually find a conflict — but we keep the check
    // in case a slug was ever changed manually while the madrasa was trashed.
    const conflict = await this.repository.findActiveSlugConflict(madrasa.slug, id);
    if (conflict) throw new SlugConflictError();

    await this.repository.restoreMadrasa(id);
  }

  /* ================= MADRASA USERS (Super Admin setup) ================= */

  async listMadrasaRoles(madrasaId: number) {
    if (!madrasaId) throw new InvalidMadrasaIdError();
    const roles = await this.repository.findMadrasaRoles(madrasaId);
    return roles.map((r) => ({ id: r.id, key: r.keyName, name: r.nameBn }));
  }

  async listMadrasaUsers(madrasaId: number) {
    if (!madrasaId) throw new InvalidMadrasaIdError();
    const users = await this.repository.findMadrasaUsers(madrasaId);
    return users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      is_active: u.isActive,
      role_id: u.roleId,
      role_key: u.role?.keyName ?? null,
      role_name: u.role?.nameBn ?? null,
      created_at: u.createdAt,
    }));
  }

  async createMadrasaUser(
    madrasaId: number,
    dto: { name?: string; email?: string; password?: string; role_id?: number | string },
  ) {
    if (!madrasaId) throw new InvalidMadrasaIdError();

    const madrasa = await this.repository.findMadrasaForUserLimit(madrasaId);
    if (!madrasa) throw new MadrasaNotFoundError();

    const name = (dto.name || "").trim();
    const email = (dto.email || "").trim();
    const password = dto.password || "";
    const roleId = Number(dto.role_id);

    if (!name) throw new UserNameRequiredError();
    if (!email) throw new UserEmailRequiredError();
    if (password.length < 6) throw new UserPasswordTooShortError();
    if (!roleId) throw new InvalidRoleError();

    const role = await this.repository.findMadrasaRoleById(madrasaId, roleId);
    if (!role) throw new InvalidRoleError();
    // Every madrasa gets its one Muhtamim at setup time (or via the
    // dedicated credential-reset flow if that slot is ever empty) - creating
    // a second login under the MUHTAMIM role here would leave two users
    // sharing the role that every other guard in this file assumes is
    // unique per madrasa.
    if (role.keyName === DEFAULT_PROTECTED_ROLE_KEY) throw new MuhtamimAlreadyExistsError();

    const existing = await this.repository.findMadrasaUserByEmail(madrasaId, email);
    if (existing) throw new UserEmailConflictError();

    const passwordHash = await hashPassword(password);

    const created = await this.repository.createMadrasaUser({
      madrasaId,
      name,
      email,
      passwordHash,
      roleId,
      isActive: 1,
    });

    await this.repository.createActivityLog({
      madrasaId,
      action: "SUPER_ADMIN_USER_CREATED",
      entity: "user",
      entityId: created.id,
      details: JSON.stringify({ name, email, role_id: roleId }),
    });

    return { id: created.id };
  }

  async deleteMadrasaUser(madrasaId: number, userId: number) {
    if (!madrasaId) throw new InvalidMadrasaIdError();
    if (!userId)
      throw new BadRequestError(t({ bn: "ব্যবহারকারীর id সঠিক নয়", en: "Invalid user id" }));

    const user = await this.repository.findMadrasaUserById(userId, madrasaId);
    if (!user) throw new UserNotFoundError();

    // Every madrasa's default/owner (Muhtamim) account must always exist and
    // can never be removed via this endpoint, no matter what the client sends.
    if (user.role?.keyName === DEFAULT_PROTECTED_ROLE_KEY) {
      throw new DefaultUserProtectedError();
    }

    const result = await this.repository.deleteMadrasaUser(userId, madrasaId);
    if (!result.count) throw new UserNotFoundError();

    await this.repository.createActivityLog({
      madrasaId,
      action: "SUPER_ADMIN_USER_DELETED",
      entity: "user",
      entityId: userId,
      details: JSON.stringify({ user_id: userId }),
    });
  }

  // Super admin is the platform's trusted, privileged actor - unlike the
  // tenant-side user.service.ts#adminResetPassword (which deliberately
  // BLOCKS a fellow tenant admin from resetting the Muhtamim's password),
  // this endpoint intentionally allows resetting the Muhtamim's email/
  // password too. It's the only recovery path when a Muhtamim is locked
  // out and can't use the tenant-side forgot-password email flow.
  async updateMadrasaUserCredentials(
    madrasaId: number,
    userId: number,
    dto: { name?: string; email?: string; password?: string },
  ) {
    if (!madrasaId) throw new InvalidMadrasaIdError();
    if (!userId)
      throw new BadRequestError(t({ bn: "ব্যবহারকারীর id সঠিক নয়", en: "Invalid user id" }));

    const user = await this.repository.findMadrasaUserById(userId, madrasaId);
    if (!user) throw new UserNotFoundError();

    const name = dto.name?.trim();
    const email = dto.email?.trim();
    const password = dto.password || "";

    if (!name && !email && !password) {
      throw new BadRequestError(
        t({
          bn: "name, email বা password অন্তত একটা দিতে হবে",
          en: "Provide at least one of name, email or password",
        }),
      );
    }

    const data: Prisma.UserUncheckedUpdateInput = {};

    if (name) data.name = name;

    if (email) {
      const existing = await this.repository.findMadrasaUserByEmail(madrasaId, email);
      if (existing && existing.id !== userId) throw new UserEmailConflictError();
      data.email = email;
    }

    if (password) {
      if (password.length < 6) throw new UserPasswordTooShortError();
      data.passwordHash = await hashPassword(password);
    }

    await this.repository.updateMadrasaUserCredentials(userId, data);

    await this.repository.createActivityLog({
      madrasaId,
      action: "SUPER_ADMIN_USER_CREDENTIALS_RESET",
      entity: "user",
      entityId: userId,
      details: JSON.stringify({
        user_id: userId,
        name: changeOf(user.name, name),
        email: changeOf(user.email, email),
        // Never the password itself - only that it was changed.
        password_changed: !!password,
      }),
    });
  }

  // Lets the super admin change a staff member's role and/or active status
  // - the tenant-facing Users page (user.service.ts#updateUser) refuses
  // both for the Muhtamim ("only Super Admin may change it", see that
  // file's comment); this is that promised override. Status may be
  // toggled even for the Muhtamim (e.g. suspending a problematic owner),
  // but their role is kept permanently immutable here too - reassigning
  // it away would leave the madrasa with zero Muhtamims, an invariant every
  // other guard in this module (deleteMadrasaUser, createMadrasaUser)
  // assumes holds.
  async updateMadrasaUserRoleStatus(
    madrasaId: number,
    userId: number,
    dto: { role_id?: number | string; is_active?: boolean | number },
  ) {
    if (!madrasaId) throw new InvalidMadrasaIdError();
    if (!userId)
      throw new BadRequestError(t({ bn: "ব্যবহারকারীর id সঠিক নয়", en: "Invalid user id" }));

    const user = await this.repository.findMadrasaUserById(userId, madrasaId);
    if (!user) throw new UserNotFoundError();

    const data: Prisma.UserUncheckedUpdateInput = {};

    if (dto.role_id !== undefined) {
      if (user.role?.keyName === DEFAULT_PROTECTED_ROLE_KEY) {
        throw new MuhtamimRoleImmutableError();
      }
      const roleId = Number(dto.role_id);
      const role = await this.repository.findMadrasaRoleById(madrasaId, roleId);
      if (!role) throw new InvalidRoleError();
      if (role.keyName === DEFAULT_PROTECTED_ROLE_KEY) throw new MuhtamimAlreadyExistsError();
      data.roleId = roleId;
    }

    if (dto.is_active !== undefined) data.isActive = dto.is_active ? 1 : 0;

    if (!Object.keys(data).length)
      throw new BadRequestError(
        t({
          bn: "role_id বা is_active অন্তত একটা দিতে হবে",
          en: "Provide at least one of role_id or is_active",
        }),
      );

    await this.repository.updateMadrasaUserCredentials(userId, data);

    await this.repository.createActivityLog({
      madrasaId,
      action: "SUPER_ADMIN_USER_ROLE_STATUS_UPDATED",
      entity: "user",
      entityId: userId,
      details: JSON.stringify(dto),
    });
  }

  async getMadrasaDeleteStats(id: number) {
    const [students, users, accounts] = await this.repository.countDeleteStats(id);
    return { students, users, accounts };
  }

  async getSuperAdminStats() {
    const [
      [active, inactive, trashed, totalMadrasas, students],
      recentActivities,
      expiringPlans,
      expiredPlans,
    ] = await Promise.all([
      this.repository.countDashboardStats(),
      this.repository.findRecentActivities(),
      this.repository.findExpiringPlans(),
      this.repository.findExpiredPlans(),
    ]);

    return {
      totalMadrasas,
      activeMadrasas: active,
      inactiveMadrasas: inactive,
      trashedMadrasas: trashed,
      totalStudents: students,
      recentActivities: recentActivities || [],
      expiringPlans: expiringPlans || [],
      expiredPlans: expiredPlans || [],
    };
  }

  async getDashboardTrends(groupBy: string) {
    const limit = SUPER_ADMIN_TREND_ROW_LIMIT[groupBy] ?? SUPER_ADMIN_TREND_DEFAULT_LIMIT;
    const periodExpr = buildPeriodExpr(groupBy, "created_at");

    const [growthRows, revenueRows] = await Promise.all([
      this.repository.findMadrasaGrowthTrend(periodExpr, limit),
      this.repository.findRevenueTrend(periodExpr, limit),
    ]);

    return {
      madrasaGrowth: growthRows
        .map((row) => ({ period: String(row.period), count: Number(row.count || 0) }))
        .reverse(),
      revenue: revenueRows
        .map((row) => ({ period: String(row.period), total: Number(row.total || 0) }))
        .reverse(),
    };
  }

  async permanentDeleteMadrasa(id: number) {
    await this.repository.runTransaction((tx) =>
      this.repository.permanentDeleteCascadeOnTx(tx, id),
    );
  }
}

export const superAdminService = new SuperAdminService();
