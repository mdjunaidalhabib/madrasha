import { Prisma } from "@prisma/client";
import { TransactionClient } from "../../shared/database/transaction";
import { studentRepository, StudentRepository } from "./student.repository";
import { isValidDate, clean, toNumber, toGenderNumber, toDateOrNull, toOrphanFlag } from "../../shared/utils/parse.util";
import { BadRequestError } from "../../shared/errors";
import { STUDENT_REQUIRED_FIELDS, STUDENT_FIELD_MAP, STUDENT_BULK_UPDATE_FIELD_MAP } from "./student.constants";
import {
  AdmissionResult,
  BulkAdmissionResult,
  BulkAdmissionRow,
  BulkUpdateResult,
  BulkUpdateRow,
  MissingFieldsError,
  PreviousStudentLookup,
  StudentListFilters,
  StudentListItem,
  StudentNotFoundError,
  TenantNotResolvedError,
} from "./student.types";
import { toStudentApiDto } from "./student.mapper";
import { StudentAdmissionRequestDto, StudentBulkUpdateRowDto } from "./student.dto";
import { guardianService } from "../guardian/guardian.service";
import { feeService } from "../fee/fee.service";
import { notificationService } from "../notifications/notification.service";
import { logger } from "../../shared/logger/logger";
import { logActivity } from "../../shared/utils/activity.util";
import { admissionTypeBn, describeStudentsByClass } from "../../shared/utils/activityDetails";
import { t } from "../../shared/i18n";
import { publishSidebarChange } from "../sidebar/sidebar.events";
import { assertStudentCapacity } from "../../shared/subscription/student-limit";
import { normalizeStudentPhoneFields, validateStudentFieldLimits } from "./student.field-limits";

/** Counted against the plan's student limit (see shared/subscription/student-limit.ts). */
const isCountedStudent = (s: { isActive?: number | null; admissionStatus?: string | null } | null | undefined) =>
  !!s && s.isActive === 1 && s.admissionStatus === "APPROVED";

/** API key -> Prisma column for every name the নাম (৩ ভাষা) page may edit. */
/** Bulk admission writes every row in one all-or-nothing transaction; Prisma's
 * 5s default is far too short for a few hundred rows against a remote DB. */
const BULK_ADMISSION_TX_OPTIONS = { maxWait: 10_000, timeout: 120_000 };

const STUDENT_NAME_FIELDS = {
  name_bn: "nameBn",
  arabic_name: "arabicName",
  name_en: "nameEn",
  father_name: "fatherName",
  father_arabic_name: "fatherArabicName",
  father_name_en: "fatherNameEn",
  mother_name: "motherName",
  mother_arabic_name: "motherArabicName",
  mother_name_en: "motherNameEn",
} as const;

export type StudentNamesItem = { id: number } & Partial<Record<keyof typeof STUDENT_NAME_FIELDS, string | null>>;

const validateRequiredFields =(body: Record<string, unknown>): string[] => {
  return STUDENT_REQUIRED_FIELDS.filter((field) => {
    const value = body[field];
    if (typeof value === "string") return value.trim() === "";
    return value === undefined || value === null;
  });
};

const assertRollIsServerManaged = (body: Record<string, any>, rowLabel?: string) => {
  const suppliedRoll = body.roll;
  const hasRollValue =
    suppliedRoll !== undefined && suppliedRoll !== null && String(suppliedRoll).trim() !== "";
  const manualOverrideRequested =
    body.manual_roll_override === true ||
    String(body.manual_roll_override || "")
      .trim()
      .toLowerCase() === "true";

  if (hasRollValue || manualOverrideRequested) {
    const prefix = rowLabel ? `${rowLabel}: ` : "";
    throw new BadRequestError(
      t({ bn: `${prefix}রোল নম্বর ম্যানুয়ালি দেওয়া যাবে না। শ্রেণি ও শিক্ষাবর্ষ অনুযায়ী সিস্টেম স্বয়ংক্রিয়ভাবে রোল তৈরি করবে`, en: `${prefix}Roll numbers cannot be entered manually. The system generates them automatically by class and academic year` }),
    );
  }
};

const makeStudentData = (body: Record<string, any>, madrasaId: number) => ({
  madrasaId,
  nameBn: String(body.name_bn || "").trim(),
  arabicName: clean(body.arabic_name),
  nameEn: clean(body.name_en),
  nid: clean(body.nid),
  gender: toGenderNumber(body.gender),
  dob: body.dob ? new Date(body.dob) : null,
  age: toNumber(body.age),
  bloodGroup: clean(body.blood_group),
  residencyType: toNumber(body.residency_type),
  isOrphan: toOrphanFlag(body.is_orphan),
  // Roll is assigned explicitly below by the server. Client-provided roll values
  // are rejected before this function is called.
  roll: null as number | null,

  divisionId: toNumber(body.division_id),
  classId: toNumber(body.class_id),
  // sessionId + academicYear are set by the caller after resolving the
  // target Session (see StudentService.resolveSession) - not derivable
  // from body alone since session_id takes priority over academic_year.
  previousClassId: toNumber(body.previous_class_id),
  previousInstitution: clean(body.previous_institution),
  previousResult: clean(body.previous_result),
  admissionDate: body.admission_date ? toDateOrNull(body.admission_date) : undefined,

  fatherName: clean(body.father_name),
  fatherArabicName: clean(body.father_arabic_name),
  fatherNameEn: clean(body.father_name_en),
  fatherNid: clean(body.father_nid),
  fatherOccupation: clean(body.father_occupation),

  motherName: clean(body.mother_name),
  motherArabicName: clean(body.mother_arabic_name),
  motherNameEn: clean(body.mother_name_en),
  motherNid: clean(body.mother_nid),
  motherOccupation: clean(body.mother_occupation),

  guardianPhone: clean(body.guardian_phone),
  guardianPhone2: clean(body.guardian_phone_2),

  altGuardianName: clean(body.alt_guardian_name),
  altGuardianArabicName: clean(body.alt_guardian_arabic_name),
  altGuardianNameEn: clean(body.alt_guardian_name_en),
  altGuardianRelation: clean(body.alt_guardian_relation),
  altGuardianNid: clean(body.alt_guardian_nid),
  altGuardianAddress: clean(body.alt_guardian_address),
  altGuardianPhone: clean(body.alt_guardian_phone),

  referenceName: clean(body.reference_name),
  referencePhone: clean(body.reference_phone),

  division: clean(body.division),
  district: clean(body.district),
  thana: clean(body.thana),
  village: clean(body.village),

  image: clean(body.image),
});

/** "পুরাতন শিক্ষার্থী" flag from the form / Excel (হ্যাঁ, yes, 1, true). */
const isOldStudentFlag = (value: unknown) =>
  value === true ||
  ["1", "true", "yes", "y", "হ্যাঁ", "হ্যা", "১", "পুরাতন"].includes(String(value ?? "").trim().toLowerCase());

export class StudentService {
  constructor(private readonly repository: StudentRepository = studentRepository) {}

  /** Resolves the Session a request refers to: session_id takes priority
   * (the forward-looking, authoritative field); academic_year is accepted
   * as a fallback for any caller still on the legacy free-text field, by
   * matching it against an existing Session's name. Never auto-creates a
   * session - admins manage sessions explicitly via the Session page. */
  private async resolveSession(
    madrasaId: number,
    body: Record<string, any>,
    divisionId?: number | null,
  ) {
    const sessionId = toNumber(body.session_id);
    if (sessionId) {
      const session = await this.repository.findSessionForTenant(madrasaId, sessionId);
      if (!session) throw new BadRequestError(t({ bn: "নির্বাচিত সেশন পাওয়া যায়নি", en: "Selected session not found" }));
      return session;
    }
    const academicYear = clean(body.academic_year) as string | null;
    if (academicYear) {
      const session = await this.repository.findSessionByNameForTenant(madrasaId, academicYear, divisionId);
      if (session) return session;
    }
    throw new BadRequestError(t({ bn: "session_id আবশ্যক", en: "session_id is required" }));
  }

  private async resolveSessionOnTx(
    tx: TransactionClient,
    madrasaId: number,
    body: Record<string, any>,
    divisionId?: number | null,
  ) {
    const sessionId = toNumber(body.session_id);
    if (sessionId) {
      const session = await this.repository.findSessionForTenantOnTx(tx, madrasaId, sessionId);
      if (!session) throw new BadRequestError(t({ bn: "নির্বাচিত সেশন পাওয়া যায়নি", en: "Selected session not found" }));
      return session;
    }
    const academicYear = clean(body.academic_year) as string | null;
    if (academicYear) {
      const session = await this.repository.findSessionByNameForTenantOnTx(
        tx,
        madrasaId,
        academicYear,
        divisionId,
      );
      if (session) return session;
    }
    throw new BadRequestError(t({ bn: "session_id আবশ্যক", en: "session_id is required" }));
  }

  async listStudents(
    madrasaId: number | undefined,
    filters: StudentListFilters,
  ): Promise<StudentListItem[]> {
    if (!madrasaId) throw new TenantNotResolvedError();

    // Only fully-approved students show up here (Student List, attendance,
    // exam, promotion, ID cards...) - an admission stays invisible to every
    // other module until a Muhtamim approves it (see approveAdmission).
    // PENDING/REJECTED applicants are only reachable via listPendingAdmissions.
    const where: Prisma.StudentWhereInput = { madrasaId, admissionStatus: "APPROVED" };
    if (filters.divisionId !== undefined) where.divisionId = filters.divisionId;
    if (filters.classId !== undefined) where.classId = filters.classId;
    if (filters.academicYear !== undefined) where.academicYear = filters.academicYear;
    if (filters.sessionId !== undefined) where.sessionId = filters.sessionId;
    if (filters.gender !== undefined) where.gender = filters.gender;

    const rows = await this.repository.findMany(madrasaId, where);

    return rows.map(toStudentApiDto);
  }

  async getStudentDetail(id: number, madrasaId: number | undefined) {
    if (!madrasaId) throw new TenantNotResolvedError();

    const row = await this.repository.findByIdForTenant(id, madrasaId);
    if (!row) throw new StudentNotFoundError();

    return toStudentApiDto(row);
  }

  async resolveIdByRegistrationNo(registrationNo: number, madrasaId: number | undefined) {
    if (!madrasaId) throw new TenantNotResolvedError();

    const row = await this.repository.findIdByRegistrationNo(madrasaId, registrationNo);
    if (!row) throw new StudentNotFoundError();

    return { id: row.id };
  }

  async searchForAdmission(query: string, madrasaId: number | undefined) {
    if (!madrasaId) throw new TenantNotResolvedError();
    const term = query.trim().replace(/[০-৯]/g, (digit) => String("০১২৩৪৫৬৭৮৯".indexOf(digit)));
    if (term.length < 2 && !/^\d+$/.test(term)) return [];
    const rows = await this.repository.searchForAdmission(madrasaId, term.slice(0, 100));
    return rows.map(toStudentApiDto);
  }

  async lookupByNid(
    nid: string,
    madrasaId: number | undefined,
  ): Promise<PreviousStudentLookup | null> {
    if (!madrasaId) throw new TenantNotResolvedError();

    const cleanedNid = clean(nid) as string | null;
    if (!cleanedNid) return null;

    const row = await this.repository.findByNid(madrasaId, cleanedNid);
    if (!row) return null;

    return toStudentApiDto(row);
  }

  async admitStudent(
    body: StudentAdmissionRequestDto,
    madrasaId: number | undefined,
    createdById?: number,
    admissionSource: "ADMIN" | "WEBSITE" = "ADMIN",
  ): Promise<AdmissionResult> {
    if (!madrasaId) throw new TenantNotResolvedError();

    normalizeStudentPhoneFields(body as Record<string, any>);

    if (!body || Object.keys(body).length === 0) {
      throw new BadRequestError(t({ bn: "অনুরোধের বডি খালি", en: "Empty request body (Check express.json())" }));
    }

    const selectedId = body.existing_student_id == null ? null : Number(body.existing_student_id);
    if (selectedId !== null && (!createdById || !Number.isSafeInteger(selectedId) || selectedId <= 0)) {
      throw new BadRequestError(t({ bn: "পুরাতন শিক্ষার্থী সঠিকভাবে নির্বাচন করুন", en: "Select a valid existing student" }));
    }
    if (body.admission_mode === "existing" && selectedId === null) {
      throw new BadRequestError(t({ bn: "আগে পুরাতন শিক্ষার্থী নির্বাচন করুন", en: "Select an existing student first" }));
    }

    const missing = validateRequiredFields(body);
    if (missing.length > 0) {
      throw new MissingFieldsError(missing, body);
    }

    if (body.dob && !isValidDate(body.dob)) {
      throw new BadRequestError(t({ bn: "জন্মতারিখ সঠিক নয়", en: "Invalid DOB" }));
    }

    assertRollIsServerManaged(body);
    const classId = toNumber(body.class_id);
    if (!classId) throw new BadRequestError(t({ bn: "class_id আবশ্যক", en: "class_id is required" }));

    // division_id is a required admission field (see STUDENT_REQUIRED_FIELDS,
    // already validated above) - resolving the academic_year name within the
    // student's own বিভাগ avoids ambiguity now that a session name can exist
    // once per division.
    const session = await this.resolveSession(madrasaId, body, toNumber(body.division_id));
    const academicYear = session.name;

    const result = await this.repository.runTransaction(async (tx) => {
      const nid = clean(body.nid) as string | null;

      if (nid) {
        await this.repository.lockStudentIdentityOnTx(tx, madrasaId, nid);
      }

      const matchedByNid = nid ? await this.repository.findByNidOnTx(tx, madrasaId, nid) : null;
      let existing = selectedId !== null
        ? await this.repository.findByIdForTenantOnTx(tx, selectedId, madrasaId)
        : matchedByNid;
      if (selectedId !== null && !existing) throw new StudentNotFoundError();
      if (selectedId !== null && matchedByNid && matchedByNid.id !== selectedId) {
        throw new BadRequestError(t({ bn: "এই জন্ম নিবন্ধন/NID অন্য শিক্ষার্থীর নামে আছে", en: "This NID belongs to another student" }));
      }
      if (body.admission_mode === "new" && existing) {
        throw new BadRequestError(t({ bn: "এই শিক্ষার্থী আগে ভর্তি আছে। পুরাতন শিক্ষার্থী নির্বাচন করে পুনঃভর্তি করুন", en: "This student already exists. Select existing student to re-admit." }));
      }
      if (existing) {
        await this.repository.lockStudentRecordOnTx(tx, madrasaId, existing.id);
        existing = await this.repository.findByIdForTenantOnTx(tx, existing.id, madrasaId);
        if (!existing) throw new StudentNotFoundError();
      }

      // Admin-entered admissions stop at the student limit (an application
      // that could never be approved). Website applications still arrive and
      // wait - approval is where the limit is enforced for them.
      if (admissionSource === "ADMIN" && !isCountedStudent(existing)) {
        await assertStudentCapacity(madrasaId, 1, tx);
      }

      const data = makeStudentData(body, madrasaId) as Record<string, any>;
      data.sessionId = session.id;
      data.academicYear = academicYear;
      validateStudentFieldLimits(data);

      // Auto-derived, never a manual client input (see AdmissionType doc-comment
      // on the Prisma model): a matching NID lookup means this is a returning
      // student being re-admitted, not a brand new one.
      data.admissionType =
        existing || isOldStudentFlag(body.is_old_student) ? "RE_ADMISSION" : "NEW";
      // Every admission - admin panel or public site - lands PENDING and
      // waits on a Muhtamim to review the fee + approve (see approveAdmission).
      data.admissionStatus = "PENDING";
      data.admissionSource = admissionSource;

      if (
        existing &&
        existing.classId === classId &&
        existing.academicYear === academicYear &&
        existing.roll
      ) {
        // Re-submitting the same class/session must not unnecessarily change
        // the student's existing roll (they already hold it - this isn't a
        // fresh allocation, see the else branch below).
        data.roll = existing.roll;
      } else {
        // No roll is handed out at submission time anymore - a PENDING (or
        // later REJECTED) application must not occupy a class/session roll
        // slot. A roll is only assigned once a Muhtamim approves this
        // admission (see approveAdmission), which is also where it's
        // actually allocated via getNextAvailableRollOnTx.
        data.roll = null;
      }

      // Each class has its own registration-number block - a returning student
      // applying into a different class gives up the old class's number and
      // gets the next one of the new class's block on approval (see approveAdmission).
      if (existing && existing.classId !== classId) {
        data.registrationNo = null;
      }

      if (existing) {
        const updateData = { ...data } as Record<string, any>;
        delete updateData.madrasaId;
        await this.repository.updateManyForTenantOnTx(tx, existing.id, madrasaId, updateData);

        return {
          studentId: existing.id,
          action: "re_admitted" as const,
          previousAcademicYear: existing.academicYear,
          roll: data.roll as number | null,
          registrationNo: "registrationNo" in data ? null : existing.registrationNo,
        };
      }

      // No registration number is handed out at submission time anymore -
      // a PENDING (or later REJECTED) application must not occupy one. A
      // registration number is only assigned once a Muhtamim approves this
      // admission (see approveAdmission), which is also where it's
      // actually allocated via allocateRegistrationNoOnTx.
      const created = await this.repository.createOnTx(tx, {
        ...data,
        registrationNo: null,
      } as Prisma.StudentUncheckedCreateInput);

      return {
        studentId: created.id,
        action: "created" as const,
        roll: data.roll as number | null,
        registrationNo: created.registrationNo,
      };
    });

    publishSidebarChange(madrasaId);
    // Hand-logged (not the generic body-field auto-logger - see
    // SELF_LOGGED_ENTITY_PATHS in activityLogger.middleware.ts) so the
    // details column carries the student's id/name/class instead of just
    // whatever name field happened to be in the request body. Non-fatal -
    // the admission already committed above.
    try {
      const student = await this.repository.findByIdForTenant(result.studentId, madrasaId);
      if (student) {
        const actionText =
          result.action === "re_admitted"
            ? "পুরনো শিক্ষার্থীকে পুনরায় ভর্তি আবেদন জমা দেওয়া হয়েছে"
            : "শিক্ষার্থী ভর্তির আবেদন জমা দেওয়া হয়েছে";
        await logActivity({
          madrasa_id: madrasaId,
          user_id: createdById ?? null,
          action: "CREATE",
          entity: "students/admission",
          entity_id: result.studentId,
          details: `নাম: ${student.nameBn}, শ্রেণি: ${(student as any).classRef?.nameBn || "অজানা"}, ভর্তির ধরন: ${admissionTypeBn(student.admissionType)} — ${actionText} (অবস্থা: পেন্ডিং, মুহতামিমের অনুমোদনের অপেক্ষায়)`,
        });
      }
    } catch (err) {
      logger.error("Activity log for student admission failed:", err);
    }

    // A PENDING admission isn't a real enrolled student yet - no roll and no
    // invoices (not even the admission fee) are created until a Muhtamim
    // actually approves it (see approveAdmission). Guardian provisioning
    // and all billing happen there, together with the roll assignment.
    return { ...result, admissionStatus: "PENDING", invoices: [] };
  }

  async admitStudentsBulk(
    students: StudentAdmissionRequestDto[],
    madrasaId: number | undefined,
    createdById?: number,
  ): Promise<BulkAdmissionResult> {
    if (!madrasaId) throw new TenantNotResolvedError();

    if (!Array.isArray(students) || students.length === 0) {
      throw new BadRequestError(t({ bn: "শিক্ষার্থীদের তালিকা আবশ্যক", en: "Students array is required" }));
    }

    students.forEach((student) => normalizeStudentPhoneFields(student as Record<string, any>));

    const prepared: { student: StudentAdmissionRequestDto; classId: number; academicYear: string; sessionId: number }[] =
      [];
    for (let index = 0; index < students.length; index++) {
      const student = students[index];
      const missing = validateRequiredFields(student);
      if (missing.length > 0) {
        throw new BadRequestError(
          t({ bn: `সারি ${index + 1}: আবশ্যক তথ্য নেই - ${missing.join(", ")}`, en: `Row ${index + 1}: Required fields missing - ${missing.join(", ")}` }),
        );
      }
      if (student.dob && !isValidDate(student.dob)) {
        throw new BadRequestError(t({ bn: `সারি ${index + 1}: জন্মতারিখ সঠিক নয়`, en: `Row ${index + 1}: Invalid DOB` }));
      }

      assertRollIsServerManaged(student, `Row ${index + 1}`);

      const classId = toNumber(student.class_id);
      if (!classId) throw new BadRequestError(t({ bn: `সারি ${index + 1}: class_id আবশ্যক`, en: `Row ${index + 1}: class_id is required` }));

      // division_id is required per-row here too (validated above via
      // validateRequiredFields) - same reasoning as admitStudent.
      const session = await this.resolveSession(madrasaId, student, toNumber(student.division_id));

      prepared.push({ student, classId, academicYear: session.name, sessionId: session.id });
    }

    const result = await this.repository.runTransaction(async (tx) => {
      // Use one consistent lock order across all student write flows:
      // identity -> student record -> roll scope -> registration scope.
      // Stable sorting prevents deadlocks between concurrent bulk requests.
      const uniqueNids = [
        ...new Set(
          prepared
            .map((row) => clean(row.student.nid) as string | null)
            .filter((nid): nid is string => Boolean(nid)),
        ),
      ].sort();

      for (const nid of uniqueNids) {
        await this.repository.lockStudentIdentityOnTx(tx, madrasaId, nid);
      }

      const existingByNid = new Map<string, any>();
      for (const nid of uniqueNids) {
        existingByNid.set(nid, await this.repository.findByNidOnTx(tx, madrasaId, nid));
      }

      const existingIds = [
        ...new Set(
          [...existingByNid.values()].filter(Boolean).map((student) => Number(student.id)),
        ),
      ].sort((a, b) => a - b);

      for (const studentId of existingIds) {
        await this.repository.lockStudentRecordOnTx(tx, madrasaId, studentId);
      }

      // Refresh after record locks in case a profile update completed between
      // the initial identity lookup and acquiring the record lock.
      for (const nid of uniqueNids) {
        existingByNid.set(nid, await this.repository.findByNidOnTx(tx, madrasaId, nid));
      }

      // Rows that would become new counted students once approved.
      const adding = prepared.filter(({ student }) => {
        const nid = clean(student.nid) as string | null;
        return !isCountedStudent(nid ? existingByNid.get(nid) : null);
      }).length;
      await assertStudentCapacity(madrasaId, adding, tx);

      let inserted = 0;
      let updated = 0;
      const preview: BulkAdmissionRow[] = [];

      for (let index = 0; index < prepared.length; index++) {
        const { student, classId, academicYear, sessionId } = prepared[index];
        const nid = clean(student.nid) as string | null;
        const existing = nid ? existingByNid.get(nid) || null : null;
        const data = makeStudentData(student, madrasaId) as Record<string, any>;
        data.sessionId = sessionId;
        data.academicYear = academicYear;
        validateStudentFieldLimits(data, index + 1);
        data.admissionType = existing || isOldStudentFlag(student.is_old_student) ? "RE_ADMISSION" : "NEW";
        // Same as admitStudent: every bulk row lands PENDING too and waits on
        // a Muhtamim. Roll, registration number, guardian, invoices and the
        // admission SMS all happen in approveAdmission, never here.
        data.admissionStatus = "PENDING";
        data.admissionSource = "ADMIN";

        data.roll =
          existing &&
          existing.classId === classId &&
          existing.academicYear === academicYear &&
          existing.roll
            ? existing.roll
            : null;

        // Moving into another class - the old class's number doesn't carry
        // over; the new class's block hands one out on approval.
        if (existing && existing.classId !== classId) {
          data.registrationNo = null;
        }

        if (existing) {
          const updateData = { ...data } as Record<string, any>;
          delete updateData.madrasaId;
          const changes = Object.entries(updateData)
            .map(([field, value]) => ({ field, old: (existing as any)[field], new: value }))
            .filter((change) => String(change.old ?? "") !== String(change.new ?? ""));

          if (changes.length) {
            await this.repository.updateOnTx(tx, existing.id, updateData);
          }
          updated++;
          preview.push({
            row: index + 1,
            action: "update",
            id: existing.id,
            nid,
            name: data.nameBn,
            previousAcademicYear: existing.academicYear ?? null,
            academicYear: data.academicYear,
            roll: data.roll,
            registrationNo: "registrationNo" in data ? null : existing.registrationNo ?? null,
            changes,
          });

          if (nid) {
            existingByNid.set(nid, { ...existing, ...updateData });
          }
        } else {
          const created = await this.repository.createOnTx(tx, {
            ...data,
            registrationNo: null,
          } as Prisma.StudentUncheckedCreateInput);
          inserted++;
          preview.push({
            row: index + 1,
            action: "create",
            id: created.id,
            nid,
            name: data.nameBn,
            previousAcademicYear: null,
            academicYear: data.academicYear,
            roll: null,
            registrationNo: null,
            changes: [],
          });

          if (nid) {
            existingByNid.set(nid, created);
          }
        }
      }

      return { inserted, updated, preview };
    }, BULK_ADMISSION_TX_OPTIONS);

    publishSidebarChange(madrasaId);
    // One activity row for the whole upload - every applicant listed
    // class-wise (the route is self-logged - see SELF_LOGGED_ENTITY_PATHS).
    // Non-fatal: the admissions already committed above.
    try {
      if (result.preview.length) {
        // The saved type, not created/updated: a first-time row can still be
        // marked পুরাতন in the sheet.
        const { notes, oldCount: reAdmitted } = await this.admissionTypeNotes(
          madrasaId,
          result.preview.map((row) => row.id),
        );
        const headline =
          `মোট ${result.preview.length} জন শিক্ষার্থীর ভর্তি আবেদন জমা দেওয়া হয়েছে` +
          ` (নতুন: ${notes.size - reAdmitted}, পুরাতন: ${reAdmitted})` +
          ` — অবস্থা: পেন্ডিং, মুহতামিমের অনুমোদনের অপেক্ষায়`;
        await logActivity({
          madrasa_id: madrasaId,
          user_id: createdById ?? null,
          action: "CREATE",
          entity: "students/admission/bulk",
          entity_id: null,
          details: await describeStudentsByClass(madrasaId, [...notes.keys()], headline, notes),
        });
      }
    } catch (err) {
      logger.error("Activity log for bulk admission failed:", err);
    }

    return result;
  }

  /**
   * Bulk-update existing students via an Excel round-trip (export -> edit ->
   * re-upload). Unlike admitStudentsBulk this is per-row partial success, not
   * all-or-nothing: every field written is pre-validated in JS before any
   * Prisma call (a real Postgres error mid-$transaction would poison every
   * statement after it), so one bad row never rolls back the good ones.
   * class_id/division_id/academic_year/roll are structurally locked out via
   * STUDENT_BULK_UPDATE_FIELD_MAP - changing those must go through Promotion.
   */
  async updateStudentsBulk(
    rows: StudentBulkUpdateRowDto[],
    madrasaId: number | undefined,
  ): Promise<BulkUpdateResult> {
    if (!madrasaId) throw new TenantNotResolvedError();

    if (!Array.isArray(rows) || rows.length === 0) {
      throw new BadRequestError(t({ bn: "শিক্ষার্থীদের তালিকা আবশ্যক", en: "Students array is required" }));
    }

    rows.forEach((row) => normalizeStudentPhoneFields(row as Record<string, any>));

    if (!rows.some((r) => toNumber(r.id) !== null)) {
      throw new BadRequestError(
        t({ bn: "id কলাম পাওয়া যায়নি বা সব সারি খালি — সঠিক এক্সপোর্ট করা ফাইল আপলোড করুন", en: "The id column was not found or all rows are empty — upload a correctly exported file" }),
      );
    }

    type PreparedRow = {
      row: number;
      id: number | null;
      data: Record<string, any>;
      notes: string[];
      skipReason: string | null;
    };

    const prepared: PreparedRow[] = rows.map((row, index) => {
      const rowNumber = index + 1;
      const id = toNumber(row.id);
      const notes: string[] = [];

      if (!id) {
        return { row: rowNumber, id: null, data: {}, notes, skipReason: "id নেই বা সঠিক নয়" };
      }

      const data: Record<string, any> = {};
      for (const key of Object.keys(STUDENT_BULK_UPDATE_FIELD_MAP)) {
        const field = STUDENT_BULK_UPDATE_FIELD_MAP[key];
        // A column that isn't in the uploaded sheet at all (older export, or a
        // field the sheet never carried) leaves the stored value untouched -
        // only a column that is present but blank means "clear it".
        if (!Object.prototype.hasOwnProperty.call(row, key)) continue;
        const value = (row as Record<string, unknown>)[key];

        if (key === "dob" || key === "admission_date") {
          const cleaned = clean(value);
          if (cleaned && !isValidDate(cleaned as string)) {
            notes.push(
              key === "dob"
                ? "জন্ম তারিখ সঠিক নয়, পরিবর্তন উপেক্ষা করা হয়েছে"
                : "ভর্তির তারিখ সঠিক নয়, পরিবর্তন উপেক্ষা করা হয়েছে",
            );
            continue; // keep the existing value untouched
          }
          data[field] = cleaned ? new Date(cleaned as string) : null;
        } else if (key === "gender") {
          data[field] = toGenderNumber(value);
        } else if (key === "previous_class_id") {
          const cleaned = clean(value);
          if (cleaned === null) {
            data[field] = null; // blank cell = intentional clear
          } else {
            const num = toNumber(cleaned);
            if (num === null) {
              notes.push("পূর্ববর্তী শ্রেণির আইডি সঠিক নয়, উপেক্ষা করা হয়েছে");
              continue;
            }
            data[field] = num; // existence re-checked against real class ids below
          }
        } else if (key === "is_orphan") {
          data[field] = toOrphanFlag(value);
        } else if (key === "age" || key === "residency_type") {
          data[field] = toNumber(value);
        } else {
          data[field] = clean(value);
        }
      }

      if (!data.nameBn || !String(data.nameBn).trim()) {
        return { row: rowNumber, id, data: {}, notes, skipReason: "নাম (name_bn) খালি রাখা যাবে না" };
      }

      try {
        validateStudentFieldLimits(data, rowNumber);
      } catch (error) {
        return {
          row: rowNumber,
          id,
          data: {},
          notes,
          skipReason: error instanceof Error ? error.message : "তথ্যের দৈর্ঘ্য অনুমোদিত সীমা ছাড়িয়েছে",
        };
      }

      return { row: rowNumber, id, data, notes, skipReason: null };
    });

    const result = await this.repository.runTransaction(async (tx) => {
      const validIds = [
        ...new Set(
          prepared.filter((r): r is PreparedRow & { id: number } => r.id !== null && !r.skipReason)
            .map((r) => r.id),
        ),
      ].sort((a, b) => a - b);

      for (const id of validIds) {
        await this.repository.lockStudentRecordOnTx(tx, madrasaId, id);
      }

      const existingRows = await this.repository.findManyByIdsForTenantOnTx(tx, validIds, madrasaId);
      const existingById = new Map(existingRows.map((s) => [s.id, s as Record<string, any>]));
      const validClassIds = await this.repository.findClassIdsForTenantOnTx(tx, madrasaId);

      let updated = 0;
      let unchanged = 0;
      let skipped = 0;
      const preview: BulkUpdateRow[] = [];

      for (const item of prepared) {
        const rawName = String((rows[item.row - 1] as Record<string, unknown>)?.name_bn ?? "");

        if (item.skipReason || item.id === null) {
          skipped++;
          preview.push({
            row: item.row,
            id: item.id ?? 0,
            name: rawName,
            status: "skipped",
            changes: [],
            notes: item.notes,
            error: item.skipReason ?? "id নেই বা সঠিক নয়",
          });
          continue;
        }

        const existing = existingById.get(item.id);
        if (!existing) {
          skipped++;
          preview.push({
            row: item.row,
            id: item.id,
            name: rawName,
            status: "skipped",
            changes: [],
            notes: item.notes,
            error: t({ bn: "এই আইডির শিক্ষার্থী পাওয়া যায়নি", en: "No student found with this ID" }),
          });
          continue;
        }

        const notes = [...item.notes];
        const data = { ...item.data };

        if (
          "previousClassId" in data &&
          data.previousClassId != null &&
          !validClassIds.has(data.previousClassId)
        ) {
          delete data.previousClassId;
          notes.push("পূর্ববর্তী শ্রেণির আইডি সঠিক নয়, উপেক্ষা করা হয়েছে");
        }

        const source = rows[item.row - 1] as Record<string, unknown>;
        const lockedTamperKeys: Array<[string, string]> = [
          ["class_id", "classId"],
          ["division_id", "divisionId"],
          ["academic_year", "academicYear"],
          ["roll", "roll"],
        ];
        const tampered = lockedTamperKeys.some(([snakeKey, camelKey]) => {
          const raw = source[snakeKey];
          if (raw === undefined || raw === null || String(raw).trim() === "") return false;
          return String(raw) !== String(existing[camelKey] ?? "");
        });
        if (tampered) {
          notes.push(
            "ক্লাস/বিভাগ/সেশন/রোল পরিবর্তনের চেষ্টা উপেক্ষা করা হয়েছে — এর জন্য 'প্রমোশন' ফিচার ব্যবহার করুন",
          );
        }

        const changes = Object.entries(data)
          .map(([field, value]) => ({ field, old: existing[field], new: value }))
          .filter((change) => String(change.old ?? "") !== String(change.new ?? ""));

        if (!changes.length) {
          unchanged++;
          preview.push({
            row: item.row,
            id: item.id,
            name: existing.nameBn,
            status: "unchanged",
            changes: [],
            notes,
          });
          continue;
        }

        await this.repository.updateManyForTenantOnTx(tx, item.id, madrasaId, data);
        updated++;
        preview.push({
          row: item.row,
          id: item.id,
          name: data.nameBn ?? existing.nameBn,
          status: "updated",
          changes,
          notes,
        });
      }

      return { updated, unchanged, skipped, preview };
    });

    // Outside the transaction, same reasoning as admitStudentsBulk(): a
    // guardian-provisioning failure must not roll back already-committed
    // student rows - log and continue per row.
    for (const row of result.preview) {
      if (row.status === "skipped") continue;
      const source = rows[row.row - 1] as Record<string, unknown> | undefined;
      if (!source) continue;
      await guardianService.ensureGuardianForStudent(
        madrasaId,
        row.id,
        source.guardian_phone as string | undefined,
        (source.father_name as string | undefined) || (source.mother_name as string | undefined),
      );
    }

    return result;
  }

  async updateStudent(id: number, madrasaId: number | undefined, body: Record<string, any>) {
    if (!madrasaId) throw new TenantNotResolvedError();

    normalizeStudentPhoneFields(body);

    if (body.dob && !isValidDate(body.dob)) {
      throw new BadRequestError(t({ bn: "জন্মতারিখ সঠিক নয়", en: "Invalid DOB" }));
    }

    const { count, guardianPhone, guardianFallbackName } = await this.repository.runTransaction(async (tx) => {
      await this.repository.lockStudentRecordOnTx(tx, madrasaId, id);
      const existing = await this.repository.findByIdForTenantOnTx(tx, id, madrasaId);
      if (!existing) throw new StudentNotFoundError();

      const suppliedRegistration = body.registration_no ?? body.registrationNo;
      if (suppliedRegistration !== undefined && String(suppliedRegistration) !== String(existing.registrationNo)) {
        throw new BadRequestError(t({ bn: "রেজিস্ট্রেশন নম্বর সরাসরি পরিবর্তন করা যাবে না", en: "Registration numbers cannot be changed manually" }));
      }
      const requestedRoll = body.roll === undefined ? undefined : Number(body.roll);
      if (requestedRoll !== undefined && (!Number.isSafeInteger(requestedRoll) || requestedRoll < 1 || requestedRoll > 2147483647)) {
        throw new BadRequestError(t({ bn: "সঠিক ধনাত্মক রোল নম্বর দিন", en: "Enter a valid positive roll number" }));
      }
      if (requestedRoll !== undefined && !existing.roll) {
        throw new BadRequestError(t({ bn: "ভর্তি অনুমোদনের পর রোল সংশোধন করুন", en: "Approve admission before adjusting the roll" }));
      }

      const data: Record<string, any> = {};
      for (const key of Object.keys(body)) {
        // Roll is validated separately. academic_year/session_id are resolved together below (must
        // stay mirrored - sessionId is authoritative, academicYear is derived).
        if (key === "roll" || key === "manual_roll_override" || key === "academic_year") continue;

        const field = STUDENT_FIELD_MAP[key];
        if (!field) continue;

        if (key === "gender") {
          data[field] = toGenderNumber(body[key]);
        } else if (
          key === "age" ||
          key === "division_id" ||
          key === "class_id" ||
          key === "previous_class_id" ||
          key === "residency_type"
        ) {
          data[field] = toNumber(body[key]);
        } else if (key === "is_orphan") {
          data[field] = toOrphanFlag(body[key]);
        } else if (key === "dob" || key === "admission_date") {
          const v = clean(body[key]);
          data[field] = v ? new Date(v as string) : null;
        } else {
          data[field] = clean(body[key]);
        }
      }

      let targetSessionId = existing.sessionId;
      let targetAcademicYear = existing.academicYear;
      if (body.session_id !== undefined || body.academic_year !== undefined) {
        // Only thread a divisionId through when this request body actually
        // carries one - an edit that touches session/academic_year without
        // also sending division_id shouldn't have its division guessed from
        // the existing record; undefined here falls back to a division-blind
        // name lookup, matching today's existing (division-blind) behavior.
        const divisionId = body.division_id !== undefined ? toNumber(body.division_id) : undefined;
        const session = await this.resolveSessionOnTx(tx, madrasaId, body, divisionId);
        targetSessionId = session.id;
        targetAcademicYear = session.name;
        data.sessionId = session.id;
        data.academicYear = session.name;
      }

      const targetClassId = Number(data.classId ?? existing.classId);
      validateStudentFieldLimits(data);
      const scopeChanged = targetClassId !== existing.classId || targetSessionId !== existing.sessionId;

      if (scopeChanged || requestedRoll !== undefined) {
        await this.repository.lockRollScopeOnTx(tx, madrasaId, targetClassId, targetAcademicYear);
        if (requestedRoll !== undefined) {
          const taken = await tx.student.findFirst({
            where: { madrasaId, classId: targetClassId, academicYear: targetAcademicYear, roll: requestedRoll, id: { not: id } },
            select: { id: true },
          });
          if (taken) throw new BadRequestError(t({ bn: "এই রোল নম্বর ইতিমধ্যে ব্যবহৃত হচ্ছে", en: "This roll number is already in use" }));
          data.roll = requestedRoll;
        } else {
          data.roll = await this.repository.getNextAvailableRollOnTx(tx, madrasaId, targetClassId, targetAcademicYear);
        }
      }

      // Each class has its own registration-number block - a class change
      // hands out the next number of the new class's block. A still-PENDING
      // applicant has none yet and gets it on approval instead.
      if (targetClassId !== existing.classId && existing.registrationNo) {
        await this.repository.lockRegistrationScopeOnTx(tx, madrasaId);
        data.registrationNo = await this.repository.allocateRegistrationNoOnTx(tx, madrasaId, targetClassId);
      }

      if (!Object.keys(data).length) {
        throw new BadRequestError(t({ bn: "আপডেট করার মতো কোনো সঠিক তথ্য নেই", en: "No valid data to update" }));
      }

      const result = await this.repository.updateManyForTenantOnTx(tx, id, madrasaId, data);
      return {
        count: result.count,
        // Resolve the *current* phone: this request's value if it touched
        // the field, otherwise whatever was already on file. That second
        // case is what backfills a guardian account for older students who
        // already had a phone number saved before this account-linking
        // existed, the first time anyone edits them.
        guardianPhone: ("guardianPhone" in data ? data.guardianPhone : existing.guardianPhone) as
          | string
          | null,
        guardianFallbackName: data.fatherName || data.motherName || existing.fatherName || existing.motherName,
      };
    });

    // Outside the transaction, same as admitStudent: guardian provisioning
    // does its own writes and shouldn't be nested in the student-row lock.
    // ensureGuardianForStudent no-ops safely when guardianPhone is empty.
    await guardianService.ensureGuardianForStudent(madrasaId, id, guardianPhone, guardianFallbackName);

    // Fire-and-forget: a failure here (including the lookup) must never turn
    // an already-successful update into an error response.
    try {
      const updated = await this.repository.findByIdForTenant(id, madrasaId);
      if (updated) {
        await notificationService.triggerEvent(madrasaId, "INFO_UPDATE", guardianPhone, {
          name: updated.nameBn,
          // Still-PENDING applicants have no roll yet (see approveAdmission) -
          // fall back to blank rather than "null" showing up in the SMS text.
          roll: updated.roll ?? "",
        });
      }
    } catch (err) {
      logger.error("INFO_UPDATE notification lookup failed:", err);
    }

    return count;
  }

  async getNextRoll(
    madrasaId: number | undefined,
    classId: number | undefined,
    academicYear: string | undefined,
  ): Promise<number> {
    if (!madrasaId) throw new TenantNotResolvedError();
    if (!classId) throw new BadRequestError(t({ bn: "class_id আবশ্যক", en: "class_id is required" }));

    const year = academicYear || String(new Date().getFullYear());
    return this.repository.getNextAvailableRoll(madrasaId, classId, year);
  }

  /** Aggregate stats for the শিক্ষার্থী module's own dashboard - active
   * student count, gender/class/admission-status breakdowns and a 12-month
   * admission trend. Separate from the tenant-wide GET /dashboard summary,
   * which only carries a couple of student numbers alongside every other
   * module's stats. */
  async getDashboardSummary(madrasaId: number | undefined) {
    if (!madrasaId) throw new TenantNotResolvedError();

    const [totalActive, genderGroups, classGroups, admissionStatusGroups, trend, pendingAdmissionsCount] =
      await Promise.all([
        this.repository.countApprovedActive(madrasaId),
        this.repository.groupByGender(madrasaId),
        this.repository.groupByClass(madrasaId),
        this.repository.groupByAdmissionStatus(madrasaId),
        this.repository.findAdmissionTrend(madrasaId, 12),
        this.repository.countPendingAdmissions(madrasaId),
      ]);

    const byGender = genderGroups.reduce(
      (acc, group) => {
        const count = group._count._all;
        if (group.gender === 1) acc.male += count;
        else if (group.gender === 2) acc.female += count;
        else acc.unspecified += count;
        return acc;
      },
      { male: 0, female: 0, unspecified: 0 },
    );

    const classIds = classGroups
      .map((group) => group.classId)
      .filter((id): id is number => id !== null);
    const classNames = classIds.length ? await this.repository.findClassNames(madrasaId, classIds) : [];
    const classNameById = new Map(classNames.map((c) => [c.id, c.nameBn]));
    const byClass = classGroups
      .map((group) => ({
        classId: group.classId,
        className: group.classId ? classNameById.get(group.classId) || "" : "অনির্ধারিত",
        count: group._count._all,
      }))
      .sort((a, b) => b.count - a.count);

    const byAdmissionStatus = {
      pending: admissionStatusGroups.find((g) => g.admissionStatus === "PENDING")?._count._all || 0,
      approved: admissionStatusGroups.find((g) => g.admissionStatus === "APPROVED")?._count._all || 0,
      rejected: admissionStatusGroups.find((g) => g.admissionStatus === "REJECTED")?._count._all || 0,
    };

    return {
      totalActiveStudents: totalActive,
      byGender,
      byClass,
      byAdmissionStatus,
      admissionTrend: trend
        .map((row) => ({ period: row.period, count: Number(row.count || 0) }))
        .reverse(),
      pendingAdmissionsCount,
    };
  }

  async deleteStudent(id: number, madrasaId: number | undefined) {
    if (!madrasaId) throw new TenantNotResolvedError();

    const result = await this.repository.deleteManyForTenant(id, madrasaId);
    return result.count;
  }

  /** Bulk soft delete — moves many students to Trash at once (Student List bulk action). */
  async bulkDeleteStudents(madrasaId: number | undefined, ids: number[]) {
    if (!madrasaId) throw new TenantNotResolvedError();
    if (!ids.length) throw new BadRequestError(t({ bn: "ids আবশ্যক", en: "ids is required" }));

    const result = await this.repository.softDeleteManyByIds(madrasaId, ids);
    return result.count;
  }

  /** Flips the Expel status without touching Trash. */
  async setExpelStatus(id: number, madrasaId: number | undefined, expelled: boolean) {
    if (!madrasaId) throw new TenantNotResolvedError();

    return this.setActiveFlag(id, madrasaId, expelled ? 0 : 1);
  }

  /** Flips the Inactive (নিষ্ক্রিয়, isActive = 2) status without touching Trash.
   * Every roster/attendance/exam query filters `is_active = 1`, so an inactive
   * student drops out of them exactly like an expelled one. */
  async setInactiveStatus(id: number, madrasaId: number | undefined, inactive: boolean) {
    if (!madrasaId) throw new TenantNotResolvedError();

    return this.setActiveFlag(id, madrasaId, inactive ? 2 : 1);
  }

  /** Writes isActive; turning an approved student back to active (1) takes a
   * seat, so it is checked against the student limit first. */
  private async setActiveFlag(id: number, madrasaId: number, isActive: number) {
    const count = await this.repository.runTransaction(async (tx) => {
      if (isActive === 1) {
        await this.repository.lockStudentRecordOnTx(tx, madrasaId, id);
        const current = await this.repository.findByIdForTenantOnTx(tx, id, madrasaId);
        if (!current) throw new StudentNotFoundError();
        if (current.admissionStatus === "APPROVED" && current.isActive !== 1) {
          await assertStudentCapacity(madrasaId, 1, tx);
        }
      }
      const result = await this.repository.setActiveStatus(id, madrasaId, isActive, tx);
      return result.count;
    });
    if (count === 0) throw new StudentNotFoundError();
    return count;
  }

  /** Sets (or clears, with null/"") only the student's photo - used by the
   * ছবি আপলোড page, so no other field is ever re-validated or overwritten. */
  async setPhoto(id: number, madrasaId: number | undefined, image: string | null) {
    if (!madrasaId) throw new TenantNotResolvedError();

    const value = image && image.trim() ? image.trim() : null;
    const result = await this.repository.setImage(id, madrasaId, value);
    if (result.count === 0) throw new StudentNotFoundError();
    return { id, image: value };
  }

  /** নাম (৩ ভাষা) page: saves many students' name trios in one transaction.
   * Only the columns in STUDENT_NAME_FIELDS are ever written; every id must
   * belong to this madrasa or nothing is saved. */
  async updateNamesBulk(madrasaId: number | undefined, items: StudentNamesItem[]) {
    if (!madrasaId) throw new TenantNotResolvedError();
    if (!items.length) throw new BadRequestError(t({ bn: "items আবশ্যক", en: "items is required" }));

    const ids = items.map((i) => Number(i.id));
    const found = new Set((await this.repository.findIdsForTenant(madrasaId, ids)).map((r) => r.id));
    const missing = ids.filter((id) => !found.has(id));
    if (missing.length) throw new BadRequestError(t({ bn: `শিক্ষার্থী পাওয়া যায়নি: ${missing.join(", ")}`, en: `Student(s) not found: ${missing.join(", ")}` }));

    const updates = items.map((item) => {
      const data: Record<string, string | null> = {};
      for (const [key, column] of Object.entries(STUDENT_NAME_FIELDS)) {
        const raw = (item as Record<string, unknown>)[key];
        if (raw === undefined) continue;
        const value = typeof raw === "string" ? raw.trim() : null;
        if (key === "name_bn" && !value) throw new BadRequestError(t({ bn: "বাংলা নাম আবশ্যক", en: "Bangla name is required" }));
        data[column] = value || null;
      }
      return { id: Number(item.id), data };
    });

    const updated = await this.repository.runTransaction(async (tx) => {
      let count = 0;
      for (const { id, data } of updates) {
        if (!Object.keys(data).length) continue;
        const result = await this.repository.updateManyForTenantOnTx(tx, id, madrasaId, data);
        count += result.count;
      }
      return count;
    });

    return { updated };
  }

  /* ================= ADMISSION APPROVAL WORKFLOW ================= */

  /** Admission requests still waiting for admin review. */
  /** Pending admissions plus each applicant's admission-fee status, so the
   * Muhtamim's review queue can badge/gate on it (see approveAdmission).
   * One statement lookup per row instead of duplicating the due-calculation
   * formula here - this list is bounded by real pending-admission volume, so
   * the N+1 is cheap. */
  async listPendingAdmissions(madrasaId: number | undefined) {
    if (!madrasaId) throw new TenantNotResolvedError();
    const rows = await this.repository.findPendingForTenant(madrasaId);

    return Promise.all(
      rows.map(async (row) => {
        const { summary } = await feeService.getStudentStatement(madrasaId, row.id);
        const feeDue = summary.totalDue;
        const feeStatus =
          summary.totalBilled === 0
            ? ("NONE" as const)
            : feeDue > 0.01
              ? ("DUE" as const)
              : summary.totalWaived > 0
                ? ("WAIVED" as const)
                : ("PAID" as const);

        const session = row.sessionRef;
        return {
          ...toStudentApiDto(row),
          fee_due: feeDue,
          fee_status: feeStatus,
          session_name: session?.name ?? row.academicYear ?? null,
          // CURRENT = running session, ADMISSION = upcoming session opened
          // for next-year admission, OTHER = any other (past) session.
          session_status: session?.isActive
            ? ("CURRENT" as const)
            : session?.isAdmissionOpen
              ? ("ADMISSION" as const)
              : ("OTHER" as const),
        };
      }),
    );
  }

  /** Rejected admissions - unlike pending ones, never billed (see
   * admitStudent), so there's no fee-status column to compute here. */
  async listRejectedAdmissions(madrasaId: number | undefined) {
    if (!madrasaId) throw new TenantNotResolvedError();
    const rows = await this.repository.findRejectedForTenant(madrasaId);
    return rows.map(toStudentApiDto);
  }

  /** Permanently removes a rejected application - see
   * StudentRepository.permanentDeleteRejectedApplication for why this is a
   * hard delete rather than the usual soft-delete-to-Trash. */
  async permanentlyDeleteRejectedApplication(id: number, madrasaId: number | undefined) {
    if (!madrasaId) throw new TenantNotResolvedError();

    const result = await this.repository.permanentDeleteRejectedApplication(id, madrasaId);
    if (!result.count) throw new StudentNotFoundError();
    return result.count;
  }

  /** Permanently deletes many rejected applications; one that fails doesn't
   * stop the rest. Logged as one row by the activity logger's bulk
   * describer ("students/admission/rejected-bulk"). */
  async permanentlyDeleteRejectedApplicationsBulk(madrasaId: number | undefined, rawIds: number[]) {
    if (!madrasaId) throw new TenantNotResolvedError();
    const ids = [...new Set((rawIds || []).map(Number))].filter((id) => Number.isInteger(id) && id > 0);
    if (!ids.length) throw new BadRequestError(t({ bn: "ids আবশ্যক", en: "ids is required" }));

    const succeeded: number[] = [];
    const failed: { id: number; message: string }[] = [];
    for (const id of ids) {
      try {
        await this.permanentlyDeleteRejectedApplication(id, madrasaId);
        succeeded.push(id);
      } catch (err) {
        failed.push({ id, message: err instanceof Error ? err.message : String(err) });
      }
    }
    return { succeeded, failed };
  }

  /** Approves a pending admission. Nothing is allocated for it at
   * submission time anymore (see admitStudent) - approval is what actually
   * turns the applicant into a real enrolled student: a roll and a
   * registration number are assigned (reusing the applicant's existing
   * roll/registration number if a resubmission already had one), then
   * every fee gets billed, including the admission fee.
   * Deliberately does NOT require the admission fee to be paid/waived first
   * - a Muhtamim approves on the merits of the application, and হিসাব
   * বিভাগ collects the fee afterward (through the "ভর্তি ফি পেন্ডিং" page,
   * unaffected by admission approval status - see fee.repository.ts's
   * findPendingInvoices). */
  async approveAdmission(
    id: number,
    madrasaId: number | undefined,
    reviewerId: number | undefined,
    options: { skipActivityLog?: boolean } = {},
  ) {
    if (!madrasaId) throw new TenantNotResolvedError();

    const existing = await this.repository.findByIdForTenant(id, madrasaId);
    if (!existing) throw new StudentNotFoundError();
    if (existing.admissionStatus === "APPROVED") {
      throw new BadRequestError(t({ bn: "এই ভর্তি ইতিমধ্যে অনুমোদিত", en: "This admission is already approved" }));
    }
    // বাতিল হওয়া আবেদন → পুনরায় অনুমোদন (RejectedAdmissionsPage) goes through
    // this same path; the log must say so, since the reason is cleared below.
    const reapproved = existing.admissionStatus === "REJECTED";
    const previousRejectionReason = existing.rejectionReason;

    const { roll: assignedRoll, registrationNo: assignedRegistrationNo } = await this.repository.runTransaction(async (tx) => {
      // Re-check inside the lock in case another request approved/changed
      // this record between the read above and now.
      await this.repository.lockStudentRecordOnTx(tx, madrasaId, id);
      const locked = await this.repository.findByIdForTenantOnTx(tx, id, madrasaId);
      if (!locked) throw new StudentNotFoundError();
      if (locked.admissionStatus === "APPROVED") {
        throw new BadRequestError(t({ bn: "এই ভর্তি ইতিমধ্যে অনুমোদিত", en: "This admission is already approved" }));
      }

      let roll = locked.roll;
      if (!roll) {
        await this.repository.lockRollScopeOnTx(tx, madrasaId, locked.classId, locked.academicYear);
        roll = await this.repository.getNextAvailableRollOnTx(
          tx,
          madrasaId,
          locked.classId,
          locked.academicYear,
        );
      }

      let registrationNo = locked.registrationNo;
      if (!registrationNo) {
        await this.repository.lockRegistrationScopeOnTx(tx, madrasaId);
        registrationNo = await this.repository.allocateRegistrationNoOnTx(tx, madrasaId, locked.classId);
      }

      // Last lock of this transaction (after record/roll/registration).
      if (locked.isActive === 1) await assertStudentCapacity(madrasaId, 1, tx);

      const result = await this.repository.updateManyForTenantOnTx(tx, id, madrasaId, {
        admissionStatus: "APPROVED",
        reviewedBy: reviewerId ?? null,
        reviewedAt: new Date(),
        rejectionReason: null,
        roll,
        registrationNo,
      });
      if (!result.count) throw new StudentNotFoundError();

      return { roll, registrationNo };
    });

    publishSidebarChange(madrasaId);
    await guardianService.ensureGuardianForStudent(
      madrasaId,
      id,
      existing.guardianPhone,
      existing.fatherName || existing.motherName,
    );

    // Now that the student is a real enrolled student (not just an
    // applicant) with a real roll, bill every fee for their class/session -
    // admission fee included, since nothing was billed at submission time
    // anymore (see admitStudent). Non-fatal: approval must not fail just
    // because billing hiccuped.
    try {
      // Admitted into the upcoming (আগামী ভর্তি) session whose fees were never
      // set up? Carry the current session's fees over first, or nothing bills.
      await feeService.ensureSessionFeeStructures(madrasaId, existing.sessionId);
      await feeService.autoGenerateInvoicesForStudent(
        madrasaId,
        id,
        existing.classId,
        existing.sessionId,
        existing.admissionDate ?? new Date(),
      );
    } catch (err) {
      logger.error("AUTO-GENERATE INVOICES ON ADMISSION APPROVAL ERROR:", err);
    }

    await notificationService.triggerEvent(madrasaId, "ADMISSION", existing.guardianPhone, {
      name: existing.nameBn,
      class: (existing as any).classRef?.nameBn || "",
      roll: assignedRoll,
    });

    // Hand-logged (not the generic body-field auto-logger - see
    // SELF_LOGGED_ENTITY_PATHS in activityLogger.middleware.ts) since this
    // route has no request body to derive details from - it's just a bare
    // PATCH by id. Non-fatal - the approval already committed above.
    // The bulk path (approveAdmissionsBulk) writes one row for the batch instead.
    if (!options.skipActivityLog) try {
      const who = `নাম: ${existing.nameBn}, শ্রেণি: ${(existing as any).classRef?.nameBn || "অজানা"}, ভর্তির ধরন: ${admissionTypeBn(existing.admissionType)}`;
      const numbers = `(রোল: ${assignedRoll}, রেজিস্ট্রেশন নম্বর: ${assignedRegistrationNo})`;
      await logActivity({
        madrasa_id: madrasaId,
        user_id: reviewerId ?? null,
        action: "UPDATE",
        entity: reapproved ? "students/reapprove" : "students/approve",
        entity_id: id,
        details: reapproved
          ? [
              `${who} — মুহতামিম কর্তৃক বাতিল হওয়া ভর্তি আবেদন পুনরায় অনুমোদন করা হয়েছে ${numbers}`,
              "কাজ: আগে বাতিল করা ভর্তি আবেদন পুনরায় অনুমোদন করা হয়েছে",
              ...(previousRejectionReason ? [`আগের বাতিলের কারণ: ${previousRejectionReason}`] : []),
            ].join("\n")
          : `${who} — মুহতামিম কর্তৃক ভর্তি অনুমোদন করা হয়েছে ${numbers}`,
      });
    } catch (err) {
      logger.error("Activity log for admission approval failed:", err);
    }

    return { reapproved };
  }

  /** Rejects a pending admission with a reason, keeping the record (rather
   * than deleting it) so the applicant/guardian can be told why. */
  async rejectAdmission(
    id: number,
    madrasaId: number | undefined,
    reviewerId: number | undefined,
    reason: string | undefined,
    options: { skipActivityLog?: boolean } = {},
  ) {
    if (!madrasaId) throw new TenantNotResolvedError();
    if (!reason || !reason.trim()) throw new BadRequestError(t({ bn: "প্রত্যাখ্যানের কারণ আবশ্যক", en: "Rejection reason is required" }));

    const existing = await this.repository.findByIdForTenant(id, madrasaId);
    if (!existing) throw new StudentNotFoundError();
    if (existing.admissionStatus === "REJECTED") {
      throw new BadRequestError(t({ bn: "এই ভর্তি ইতিমধ্যে প্রত্যাখ্যাত", en: "This admission is already rejected" }));
    }

    const result = await this.repository.updateManyForTenant(id, madrasaId, {
      admissionStatus: "REJECTED",
      reviewedBy: reviewerId ?? null,
      reviewedAt: new Date(),
      rejectionReason: reason.trim(),
    });
    if (!result.count) throw new StudentNotFoundError();
    publishSidebarChange(madrasaId);

    // Hand-logged (not the generic body-field auto-logger - see
    // SELF_LOGGED_ENTITY_PATHS in activityLogger.middleware.ts) so the
    // details column carries the student's id/name/class and the rejection
    // reason. Non-fatal - the rejection already committed above.
    // The bulk path (rejectAdmissionsBulk) writes one row for the batch instead.
    if (!options.skipActivityLog) try {
      await logActivity({
        madrasa_id: madrasaId,
        user_id: reviewerId ?? null,
        action: "UPDATE",
        entity: "students/reject",
        entity_id: id,
        details: `নাম: ${existing.nameBn}, শ্রেণি: ${(existing as any).classRef?.nameBn || "অজানা"}, ভর্তির ধরন: ${admissionTypeBn(existing.admissionType)} — মুহতামিম কর্তৃক ভর্তির আবেদন বাতিল করা হয়েছে, কারণ: ${reason.trim()}`,
      });
    } catch (err) {
      logger.error("Activity log for admission rejection failed:", err);
    }
  }

  /** Approves/rejects many pending admissions (বাছাই করে অনুমোদন/বাতিল).
   * Each one goes through the single-student path - so every roll/reg
   * number, invoice and SMS is exactly as if done one by one - and one that
   * fails doesn't stop the rest. The activity log gets ONE row for the whole
   * batch, applicants listed class-wise (like bulk admission). */
  /** নতুন ↔ পুরাতন before approval ("পেন্ডিং ভর্তি অনুমোদন"): decides which
   * ভর্তি ফি bills (FeeService.applyBillingRules reads admissionType). Only a
   * not-yet-approved application - an approved student's invoices exist
   * already and are fixed from ফি গ্রহণ. */
  async setAdmissionType(id: number, madrasaId: number | undefined, admissionType: unknown) {
    if (!madrasaId) throw new TenantNotResolvedError();
    if (admissionType !== "NEW" && admissionType !== "RE_ADMISSION") {
      throw new BadRequestError(t({ bn: "ভর্তির ধরন NEW অথবা RE_ADMISSION হতে হবে", en: "admission_type must be NEW or RE_ADMISSION" }));
    }
    return this.repository.runTransaction(async (tx) => {
      await this.repository.lockStudentRecordOnTx(tx, madrasaId, id);
      const locked = await this.repository.findByIdForTenantOnTx(tx, id, madrasaId);
      if (!locked) throw new StudentNotFoundError();
      if (locked.admissionStatus === "APPROVED") {
        throw new BadRequestError(t({ bn: "অনুমোদিত ভর্তির ধরন বদলানো যায় না — ফি গ্রহণ পেজ থেকে ফি ঠিক করুন", en: "An approved admission's type can't be changed — fix the fees from fee collection" }));
      }
      if (locked.admissionType !== admissionType) await this.repository.updateOnTx(tx, id, { admissionType });
      return { id, admission_type: admissionType };
    });
  }

  async approveAdmissionsBulk(madrasaId: number | undefined, reviewerId: number | undefined, ids: number[]) {
    return this.reviewAdmissionsBulk(madrasaId, reviewerId, ids, "approve");
  }

  async rejectAdmissionsBulk(
    madrasaId: number | undefined,
    reviewerId: number | undefined,
    ids: number[],
    reason: string | undefined,
  ) {
    if (!reason || !reason.trim()) throw new BadRequestError(t({ bn: "প্রত্যাখ্যানের কারণ আবশ্যক", en: "Rejection reason is required" }));
    return this.reviewAdmissionsBulk(madrasaId, reviewerId, ids, "reject", reason.trim());
  }

  /** Per-student নতুন / পুরাতন suffix for describeStudentsByClass. */
  private async admissionTypeNotes(madrasaId: number, ids: number[]) {
    const rows = await this.repository.findAdmissionTypesForTenant(madrasaId, ids);
    return {
      notes: new Map(rows.map((row) => [row.id, admissionTypeBn(row.admissionType)] as const)),
      oldCount: rows.filter((row) => row.admissionType === "RE_ADMISSION").length,
    };
  }

  private async reviewAdmissionsBulk(
    madrasaId: number | undefined,
    reviewerId: number | undefined,
    rawIds: number[],
    mode: "approve" | "reject",
    reason?: string,
  ) {
    if (!madrasaId) throw new TenantNotResolvedError();
    // Ascending id = application order. The pending list is shown newest-first,
    // so without this the latest applicant got the first roll/registration no.
    const ids = [...new Set((rawIds || []).map(Number))]
      .filter((id) => Number.isInteger(id) && id > 0)
      .sort((a, b) => a - b);
    if (!ids.length) throw new BadRequestError(t({ bn: "ids আবশ্যক", en: "ids is required" }));

    const succeeded: number[] = [];
    const reapprovedIds: number[] = [];
    const failed: { id: number; message: string }[] = [];
    // Sequential on purpose: approvals allocate roll/registration numbers
    // under row locks, and parallel batches only fight over them.
    for (const id of ids) {
      try {
        if (mode === "approve") {
          const { reapproved } = await this.approveAdmission(id, madrasaId, reviewerId, { skipActivityLog: true });
          if (reapproved) reapprovedIds.push(id);
        } else await this.rejectAdmission(id, madrasaId, reviewerId, reason, { skipActivityLog: true });
        succeeded.push(id);
      } catch (err) {
        failed.push({ id, message: err instanceof Error ? err.message : String(err) });
      }
    }

    if (succeeded.length) {
      try {
        // Whole batch came from বাতিল হওয়া আবেদন → its own log title/headline;
        // a mixed batch keeps the plain one and lists the re-approved below.
        const allReapproved = mode === "approve" && reapprovedIds.length === succeeded.length;
        const headline =
          allReapproved
            ? `মুহতামিম কর্তৃক মোট ${succeeded.length}টি বাতিল হওয়া ভর্তি আবেদন একসাথে পুনরায় অনুমোদন করা হয়েছে`
            : mode === "approve"
            ? `মুহতামিম কর্তৃক মোট ${succeeded.length} জন শিক্ষার্থীর ভর্তি একসাথে অনুমোদন করা হয়েছে`
            : `মুহতামিম কর্তৃক মোট ${succeeded.length} জন শিক্ষার্থীর ভর্তির আবেদন একসাথে বাতিল করা হয়েছে, কারণ: ${reason}`;
        const failedNames = failed.length
          ? new Map((await this.repository.findNamesForTenant(madrasaId, failed.map((f) => f.id))).map((s) => [s.id, s.nameBn]))
          : new Map<number, string>();
        const { notes, oldCount } = await this.admissionTypeNotes(madrasaId, succeeded);
        const typeCounts = `নতুন: ${notes.size - oldCount} জন, পুরাতন: ${oldCount} জন`;
        const text = await describeStudentsByClass(
          madrasaId,
          succeeded,
          `${headline} (${typeCounts}${failed.length ? `, ব্যর্থ: ${failed.length} জন` : ""})`,
          notes,
        );
        const reapprovedNames = reapprovedIds.length && !allReapproved
          ? (await this.repository.findNamesForTenant(madrasaId, reapprovedIds)).map((s) => s.nameBn)
          : [];
        await logActivity({
          madrasa_id: madrasaId,
          user_id: reviewerId ?? null,
          action: "UPDATE",
          entity: allReapproved
            ? "students/admission/reapprove-bulk"
            : mode === "approve"
              ? "students/admission/approve-bulk"
              : "students/admission/reject-bulk",
          entity_id: null,
          details: [
            // কাজ: line sits right under the headline, like actionNote() in the auto-logger.
            ...(allReapproved
              ? [
                  text.split("\n")[0],
                  "কাজ: আগে বাতিল করা ভর্তি আবেদন পুনরায় অনুমোদন করা হয়েছে",
                  ...text.split("\n").slice(1),
                ]
              : [text]),
            ...(reapprovedNames.length
              ? [
                  `• এর মধ্যে আগে বাতিল হওয়া আবেদন পুনরায় অনুমোদন — ${reapprovedNames.length} জন`,
                  ...reapprovedNames.map((name, i) => `    ${i + 1}. ${name}`),
                ]
              : []),
            ...(failed.length ? [`• ব্যর্থ — ${failed.length} জন`] : []),
            ...failed.map((f, i) => `    ${i + 1}. ${failedNames.get(f.id) ?? `আইডি ${f.id}`}: ${f.message}`),
          ].join("\n"),
        });
      } catch (err) {
        logger.error(`Activity log for bulk admission ${mode} failed:`, err);
      }
    }

    return { succeeded, failed };
  }

  /* ================= SESSION TRANSFER ================= */

  /** Directly reassigns a student to a different session (সেশন ট্রান্সফার).
   * Unlike PromotionRecord's audit-only TRANSFERRED status, this actually
   * moves the student: roll is re-resolved within the new session's scope
   * and a StudentSessionHistory row records the change. Fee generation for
   * the new session is triggered afterward, billing forward from today
   * only - invoices already generated under the old session are never
   * touched (waive/delete them manually via the existing invoice endpoints
   * if needed). */
  async transferSession(
    id: number,
    madrasaId: number | undefined,
    transferredById: number | undefined,
    dto: { session_id?: number | string; roll?: number | string; reason?: string },
  ) {
    if (!madrasaId) throw new TenantNotResolvedError();
    const targetSessionId = toNumber(dto.session_id);
    if (!targetSessionId) throw new BadRequestError(t({ bn: "session_id আবশ্যক", en: "session_id is required" }));

    const result = await this.repository.runTransaction(async (tx) => {
      await this.repository.lockStudentRecordOnTx(tx, madrasaId, id);
      const existing = await this.repository.findByIdForTenantOnTx(tx, id, madrasaId);
      if (!existing) throw new StudentNotFoundError();

      const targetSession = await this.repository.findSessionForTenantOnTx(tx, madrasaId, targetSessionId);
      if (!targetSession) throw new BadRequestError(t({ bn: "নির্বাচিত সেশন পাওয়া যায়নি", en: "Selected session not found" }));
      if (!targetSession.isActive) throw new BadRequestError(t({ bn: "নিষ্ক্রিয় সেশনে স্থানান্তর করা যাবে না", en: "Cannot transfer into an inactive session" }));
      if (existing.sessionId === targetSessionId) {
        throw new BadRequestError(t({ bn: "শিক্ষার্থী ইতিমধ্যে এই সেশনে আছে", en: "Student is already in this session" }));
      }

      await this.repository.lockRollScopeOnTx(tx, madrasaId, existing.classId, targetSession.name);

      const requestedRoll = toNumber(dto.roll);
      let newRoll: number;
      if (requestedRoll) {
        const rollTaken = await tx.student.findFirst({
          where: { madrasaId, classId: existing.classId, sessionId: targetSessionId, roll: requestedRoll },
          select: { id: true },
        });
        if (rollTaken) throw new BadRequestError(t({ bn: `লক্ষ্য সেশনে রোল ${requestedRoll} ইতিমধ্যে ব্যবহৃত`, en: `Roll ${requestedRoll} is already taken in the target session` }));
        newRoll = requestedRoll;
      } else {
        newRoll = await this.repository.getNextAvailableRollOnTx(
          tx,
          madrasaId,
          existing.classId,
          targetSession.name,
        );
      }

      await this.repository.updateOnTx(tx, id, {
        sessionId: targetSessionId,
        academicYear: targetSession.name,
        roll: newRoll,
      });

      await this.repository.createSessionHistoryOnTx(tx, {
        madrasaId,
        studentId: id,
        fromSessionId: existing.sessionId,
        toSessionId: targetSessionId,
        fromRoll: existing.roll,
        toRoll: newRoll,
        reason: dto.reason?.trim() || null,
        transferredById: transferredById ?? null,
      });

      return { classId: existing.classId, newRoll, fromSessionId: existing.sessionId };
    });

    try {
      // New session without fees yet? Start it with the previous session's fees.
      await feeService.ensureSessionFeeStructures(madrasaId, targetSessionId);
      await feeService.autoGenerateInvoicesForStudent(madrasaId, id, result.classId, targetSessionId, new Date());
    } catch (err) {
      logger.error("AUTO-GENERATE INVOICES ON SESSION TRANSFER ERROR:", err);
    }
    try {
      // আগের সেশনের বকেয়া follows the student (pointer only, never copied).
      const { carryForwardService } = await import("../fee/carry-forward.service");
      await carryForwardService.carryForStudent(madrasaId, id, {
        source: "SESSION_TRANSFER",
        userId: transferredById ?? null,
        fallbackFromSessionId: result.fromSessionId,
      });
    } catch (err) {
      logger.error("CARRY FORWARD DUES ON SESSION TRANSFER ERROR:", err);
    }

    return { roll: result.newRoll };
  }
}

export const studentService = new StudentService();
