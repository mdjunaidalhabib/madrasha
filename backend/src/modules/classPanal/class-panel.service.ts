import { BadRequestError, NotFoundError } from "../../shared/errors";
import { resultPanelService, ResultPanelService } from "../ResultPanel/result-panel.service";
import { classPanelRepository, ClassPanelRepository } from "./class-panel.repository";
import { TenantNotFoundInPanelError } from "./class-panel.types";
import { examFeeService } from "../fee/exam-fee.service";
import { logger } from "../../shared/logger/logger";
import { linkName } from "../../shared/utils/tenant-name.util";
import { withTransaction } from "../../shared/database/transaction";
import { assignMissingRegistrationBlocksOnTx } from "../students/registration-block.provisioner";
import { lockStudentRegistrationScopeOnTx, registrationRangeFrom } from "../students/registration-no.allocator";
import { createAvailableNumberPool } from "../../shared/utils/available-number.util";
import {
  AddDivisionRequestDto,
  AddClassRequestDto,
  AddSubjectRequestDto,
  UpdateClassRequestDto,
  UpdateSubjectRequestDto,
  UpdateMiyariSubjectsRequestDto,
  ReorderSubjectsRequestDto,
  ReorderClassesRequestDto,
  UpdateDivisionRequestDto,
  ReorderDivisionsRequestDto,
  UpdateClassRegistrationBlockRequestDto,
  UpdateClassRegistrationBlocksRequestDto,
  AddClassRegistrationExtraBlockRequestDto,
} from "./class-panel.dto";
import { t } from "../../shared/i18n";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const bnDigits = (n: number) => String(n).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);

/** Smallest/largest of the given issued numbers, or null when none. */
const usedRange = (numbers: number[]) =>
  numbers.length
    ? { min: numbers.reduce((a, b) => Math.min(a, b)), max: numbers.reduce((a, b) => Math.max(a, b)) }
    : null;

const MAX_REG_NO = 999_999_999;

/** Next number a range hands out - same rule as the allocator (after its
 * high-water mark, skipping every reserved number). */
const rangeNextNo = (start: number, end: number, lastIssued: number | null, inside: number[]) =>
  createAvailableNumberPool(inside, registrationRangeFrom(start, lastIssued), end).next();

type RegistrationRangeRow = {
  classId: number;
  regNoStart: number | null;
  regNoEnd: number | null;
  nameBn: string | null;
  class: { nameBn: string | null; name: string | null };
  regExtraBlocks: Array<{ id: number; regNoStart: number; regNoEnd: number }>;
};

/** Every main block and অতিরিক্ত ব্লক as a flat, named list. */
const flattenRanges = (rows: RegistrationRangeRow[]) =>
  rows.flatMap((row) => {
    const name = linkName(row, row.class) ?? "";
    return [
      ...(row.regNoStart != null && row.regNoEnd != null
        ? [{ classId: row.classId, extraId: null as number | null, name, start: row.regNoStart, end: row.regNoEnd }]
        : []),
      ...row.regExtraBlocks.map((x) => ({ classId: row.classId, extraId: x.id as number | null, name, start: x.regNoStart, end: x.regNoEnd })),
    ];
  });

/** 1 + the highest main/extra block end or reserved number of the madrasa. */
const nextFreeAfterAll = (rows: RegistrationRangeRow[], reserved: number[]) =>
  1 + flattenRanges(rows).reduce((max, r) => Math.max(max, r.end), reserved.reduce((a, b) => Math.max(a, b), 0));

const blockLabel = (isExtra: boolean) =>
  isExtra ? { bn: "অতিরিক্ত ব্লক", en: "extra block" } : { bn: "ব্লক", en: "block" };

/** Both empty/null clears the block; otherwise whole numbers 1..999,999,999,
 * start <= end. `className` (when known) prefixes every error message. */
const parseRegistrationBlock = (dto: UpdateClassRegistrationBlockRequestDto, className?: string) => {
  const fail = (msg: { bn: string; en: string }) =>
    new BadRequestError(
      className ? t({ bn: `“${className}” শ্রেণি: ${msg.bn}`, en: `Class “${className}”: ${msg.en}` }) : t(msg),
    );
  const parse = (value: unknown) =>
    value === null || value === undefined || String(value).trim() === "" ? null : Number(value);
  const start = parse(dto?.reg_no_start);
  const end = parse(dto?.reg_no_end);

  if ((start === null) !== (end === null)) {
    throw fail({ bn: "শুরু ও শেষ দুটো নম্বরই দিন, অথবা ব্লক মুছতে দুটোই খালি রাখুন", en: "Enter both the start and end numbers, or leave both empty to remove the block" });
  }
  if (start !== null && end !== null) {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > 999_999_999) {
      throw fail({ bn: "রেজি. নম্বর ১ থেকে ৯৯৯৯৯৯৯৯৯ এর মধ্যে পূর্ণসংখ্যা হতে হবে", en: "Registration numbers must be whole numbers from 1 to 999999999" });
    }
    if (start > end) {
      throw fail({ bn: `শুরুর নম্বর (${bnDigits(start)}) শেষের নম্বরের (${bnDigits(end)}) চেয়ে বড় হতে পারবে না`, en: `The start number (${start}) cannot be greater than the end number (${end})` });
    }
  }
  return { start, end };
};

export class ClassPanelService {
  constructor(
    private readonly repository: ClassPanelRepository = classPanelRepository,
    private readonly results: ResultPanelService = resultPanelService,
  ) {}

  async listDivisions(madrasaId: number | undefined) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();

    const rows = await this.repository.findActiveDivisions(madrasaId);
    return rows.map((r) => ({ division_id: r.division.id, local_no: r.localNo, division_name_bn: linkName(r, r.division) }));
  }

  async listAcademicReferences(madrasaId: number | undefined) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    return this.repository.findAcademicReferences(madrasaId);
  }

  async listClasses(madrasaId: number | undefined, divisionId: number) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    if (!divisionId) throw new BadRequestError(t({ bn: "division_id আবশ্যক", en: "division_id is required" }));

    const rows = await this.repository.findActiveClassesByDivision(madrasaId, divisionId);
    return rows.map((r) => ({
      class_id: r.class.id,
      local_no: r.localNo,
      class_name_bn: linkName(r, r.class),
      division_id: r.class.divisionId,
    }));
  }

  async addDivision(madrasaId: number | undefined, dto: AddDivisionRequestDto) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    const name = String(dto?.name_bn ?? "").trim();
    if (!name) throw new BadRequestError(t({ bn: "name_bn আবশ্যক", en: "name_bn required" }));

    const madrasa = await this.repository.findMadrasaInstitutionType(madrasaId);
    if (!madrasa) throw new TenantNotFoundInPanelError();

    await this.repository.createDivisionWithLink(madrasaId, name, madrasa.institutionType);
    await this.afterStructureAdded(madrasaId);
  }

  /** New classes need their registration-number block and exam-fee rows.
   * Never fails the add itself - the admin can still fix these by hand. */
  private async afterStructureAdded(madrasaId: number) {
    try {
      await withTransaction((tx) => assignMissingRegistrationBlocksOnTx(tx, madrasaId));
    } catch (err) {
      logger.error("registration block assign failed:", err);
    }
    try {
      await examFeeService.syncAllExams(madrasaId);
    } catch (err) {
      logger.error("exam fee sync failed:", err);
    }
  }

  private copyName = (original: string) =>
    `${original} ${t({ bn: "(কপি)", en: "(Copy)" })}`.trim();

  async duplicateDivision(madrasaId: number | undefined, id: number) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    const copied = await this.repository.duplicateDivision(madrasaId, id, this.copyName);
    if (!copied) throw new NotFoundError(t({ bn: "এই প্রতিষ্ঠানে বিভাগটি পাওয়া যায়নি", en: "Division not found in this institution" }));
    await this.afterStructureAdded(madrasaId);
    return {
      message: t({ bn: "বিভাগ ডুপ্লিকেট করা হয়েছে", en: "Division duplicated" }),
      division_id: copied.divisionId,
      class_count: copied.classCount,
      book_count: copied.bookCount,
    };
  }

  async duplicateClass(madrasaId: number | undefined, id: number) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    const copied = await this.repository.duplicateClass(madrasaId, id, this.copyName);
    if (!copied) throw new NotFoundError(t({ bn: "এই প্রতিষ্ঠানে শ্রেণিটি পাওয়া যায়নি", en: "Class not found in this institution" }));
    await this.afterStructureAdded(madrasaId);
    return {
      message: t({ bn: "শ্রেণি ডুপ্লিকেট করা হয়েছে", en: "Class duplicated" }),
      class_id: copied.classId,
      division_id: copied.divisionId,
      book_count: copied.bookCount,
    };
  }

  async duplicateSubject(madrasaId: number | undefined, id: number) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    const copied = await this.repository.duplicateSubject(madrasaId, id, this.copyName);
    if (!copied) throw new NotFoundError(t({ bn: "বিষয় পাওয়া যায়নি", en: "Subject not found" }));
    await this.results.reprocessClassResults(madrasaId, copied.classId);
    return { message: t({ bn: "বিষয় ডুপ্লিকেট করা হয়েছে", en: "Subject duplicated" }), book_id: copied.bookId };
  }

  async addClass(madrasaId: number | undefined, dto: AddClassRequestDto) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    if (!dto.division_id || !dto.name_bn) {
      throw new BadRequestError(t({ bn: "division_id ও name_bn আবশ্যক", en: "division_id and name_bn required" }));
    }

    if (!await this.repository.findActiveDivisionForMadrasa(madrasaId, Number(dto.division_id))) {
      throw new NotFoundError(t({ bn: "এই প্রতিষ্ঠানে বিভাগটি পাওয়া যায়নি", en: "Division not found in this institution" }));
    }
    const created = await this.repository.createClass(madrasaId, dto.name_bn, Number(dto.division_id));
    await this.repository.linkClassToMadrasa(madrasaId, created.id, Number(dto.division_id));

    // Give the new class its registration-number block from the plan's
    // size for this বিভাগ, after every existing block. Never fails the class
    // creation itself - the admin can still set a block by hand.
    try {
      await withTransaction((tx) => assignMissingRegistrationBlocksOnTx(tx, madrasaId));
    } catch (err) {
      logger.error("addClass registration block assign failed:", err);
    }

    // The new class joins every exam held for its বিভাগ - give it its
    // পরীক্ষার ফি rows too. Never fails the class creation itself.
    try {
      await examFeeService.syncAllExams(madrasaId);
    } catch (err) {
      logger.error("addClass exam fee sync failed:", err);
    }
  }

  async updateClass(madrasaId: number | undefined, id: number, dto: UpdateClassRequestDto) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    if (!dto.name_bn) throw new BadRequestError(t({ bn: "name_bn আবশ্যক", en: "name_bn required" }));
    const { count } = await this.repository.updateClassName(madrasaId, id, dto.name_bn);
    if (!count) throw new NotFoundError(t({ bn: "এই প্রতিষ্ঠানে শ্রেণিটি পাওয়া যায়নি", en: "Class not found in this institution" }));
  }

  async deleteClass(madrasaId: number | undefined, id: number) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    await this.repository.deactivateMadrasaClass(madrasaId, id);
  }

  async deleteDivision(madrasaId: number | undefined, id: number) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    await this.repository.deactivateMadrasaDivision(madrasaId, id);
  }

  async updateDivision(madrasaId: number | undefined, id: number, dto: UpdateDivisionRequestDto) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    if (!dto.name_bn) throw new BadRequestError(t({ bn: "name_bn আবশ্যক", en: "name_bn required" }));
    const { count } = await this.repository.updateDivisionName(madrasaId, id, dto.name_bn);
    if (!count) throw new NotFoundError(t({ bn: "এই প্রতিষ্ঠানে বিভাগটি পাওয়া যায়নি", en: "Division not found in this institution" }));
  }

  /** "সিরিয়াল অনুযায়ী আইডি সাজান": division/class/book IDs = current serial. */
  async renumberAcademicIds(madrasaId: number | undefined) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    const changed = await this.repository.renumberAcademicIds(madrasaId);
    const total = changed.divisions + changed.classes + changed.books;
    return {
      changed,
      message: total
        ? t({ bn: `${bnDigits(total)}টি আইডি সিরিয়াল অনুযায়ী সাজানো হয়েছে`, en: `${total} IDs now follow the serial` })
        : t({ bn: "সব আইডি আগে থেকেই সিরিয়াল অনুযায়ী আছে", en: "All IDs already follow the serial" }),
    };
  }

  async reorderDivisions(madrasaId: number | undefined, dto: ReorderDivisionsRequestDto) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();

    const orderedDivisionIds = (Array.isArray(dto.division_ids) ? dto.division_ids : []).map(Number);
    if (orderedDivisionIds.some((id) => !id)) {
      throw new BadRequestError(t({ bn: "division_ids সঠিক আইডি হতে হবে", en: "division_ids must be valid ids" }));
    }

    const rows = await this.repository.findActiveDivisions(madrasaId);
    const activeDivisionIds = rows.map((row) => row.division.id);

    const sameSet =
      activeDivisionIds.length === orderedDivisionIds.length &&
      activeDivisionIds.every((id) => orderedDivisionIds.includes(id));
    if (!sameSet) {
      throw new BadRequestError(t({ bn: "division_ids অবশ্যই এই প্রতিষ্ঠানের সক্রিয় বিভাগগুলোর সাথে হুবহু মিলতে হবে", en: "division_ids must match this institution's active divisions exactly" }));
    }

    await this.repository.reorderDivisions(madrasaId, orderedDivisionIds);

    return { message: t({ bn: "বিভাগের ক্রম সংরক্ষণ করা হয়েছে", en: "Division order saved" }) };
  }

  async reorderClasses(madrasaId: number | undefined, dto: ReorderClassesRequestDto) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();

    const divisionId = Number(dto.division_id);
    if (!divisionId) throw new BadRequestError(t({ bn: "division_id আবশ্যক", en: "division_id is required" }));

    const orderedClassIds = (Array.isArray(dto.class_ids) ? dto.class_ids : []).map(Number);
    if (orderedClassIds.some((id) => !id)) {
      throw new BadRequestError(t({ bn: "class_ids সঠিক আইডি হতে হবে", en: "class_ids must be valid ids" }));
    }

    const rows = await this.repository.findActiveClassesByDivision(madrasaId, divisionId);
    const activeClassIds = rows.map((row) => row.class.id);

    const sameSet =
      activeClassIds.length === orderedClassIds.length &&
      activeClassIds.every((id) => orderedClassIds.includes(id));
    if (!sameSet) {
      throw new BadRequestError(t({ bn: "class_ids অবশ্যই এই বিভাগের সক্রিয় শ্রেণিগুলোর সাথে হুবহু মিলতে হবে", en: "class_ids must match this division's active classes exactly" }));
    }

    await this.repository.reorderClasses(madrasaId, orderedClassIds);

    return { message: t({ bn: "শ্রেণির ক্রম সংরক্ষণ করা হয়েছে", en: "Class order saved" }) };
  }

  /** Every active class's registration-number block, grouped by বিভাগ in
   * this madrasa's own order, with how much of each block is used and the
   * active plan's block size per বিভাগ. */
  async listRegistrationBlocks(madrasaId: number | undefined) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();

    const [divisions, blocks, reserved, planBlockSize, allRanges] = await Promise.all([
      this.repository.findActiveDivisions(madrasaId),
      this.repository.findActiveClassRegistrationBlocks(madrasaId),
      this.repository.getReservedRegistrationNumbers(madrasaId),
      this.repository.getPlanBlockSizeResolver(madrasaId),
      this.repository.findAllRegistrationRanges(madrasaId),
    ]);
    const suggestedExtraStart = nextFreeAfterAll(allRanges, reserved);

    const classes = blocks.map((row) => {
      const start = row.regNoStart;
      const end = row.regNoEnd;
      let usedCount = 0;
      let nextRegNo: number | null = null;
      let used: { min: number; max: number } | null = null;
      if (start != null && end != null) {
        const numbers = reserved.filter((n) => n >= start && n <= end);
        usedCount = numbers.length;
        used = usedRange(numbers);
        // Same rule as allocateStudentRegistrationNoOnTx.
        nextRegNo = rangeNextNo(start, end, row.regNoLastIssued, numbers);
      }
      const extraBlocks = (row.regExtraBlocks ?? []).map((x) => {
        const inside = reserved.filter((n) => n >= x.regNoStart && n <= x.regNoEnd);
        return {
          id: x.id,
          reg_no_start: x.regNoStart,
          reg_no_end: x.regNoEnd,
          used_count: inside.length,
          next_reg_no: rangeNextNo(x.regNoStart, x.regNoEnd, x.regNoLastIssued, inside),
        };
      });
      // The number the next admission actually gets: main, then the first
      // অতিরিক্ত ব্লক with room (allocator order).
      if (start != null && end != null && nextRegNo == null) {
        nextRegNo = extraBlocks.find((x) => x.next_reg_no != null)?.next_reg_no ?? null;
      }
      return {
        class_id: row.classId,
        class_name_bn: linkName(row, row.class),
        division_id: row.class.divisionId,
        reg_no_start: start,
        reg_no_end: end,
        used_count: usedCount,
        next_reg_no: nextRegNo,
        min_used_no: used?.min ?? null,
        max_used_no: used?.max ?? null,
        extra_blocks: extraBlocks,
        suggested_extra_start: suggestedExtraStart,
      };
    });

    return divisions.map((d) => ({
      division_id: d.division.id,
      division_name_bn: linkName(d, d.division),
      plan_block_size: planBlockSize(d.division.id),
      classes: classes.filter((c) => c.division_id === d.division.id),
    }));
  }

  async updateRegistrationBlock(
    madrasaId: number | undefined,
    classId: number,
    dto: UpdateClassRegistrationBlockRequestDto,
  ) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    if (!classId) throw new BadRequestError(t({ bn: "class_id আবশ্যক", en: "class_id is required" }));

    await this.saveRegistrationBlocks(madrasaId, [{ classId, dto }]);
    // Already validated (with the class name) inside the transaction.
    const isClear = parseRegistrationBlock(dto).start === null;
    return {
      message:
        isClear
          ? t({ bn: "রেজি. নম্বরের ব্লক মুছে ফেলা হয়েছে", en: "Registration number block removed" })
          : t({ bn: "রেজি. নম্বরের ব্লক সংরক্ষণ করা হয়েছে", en: "Registration number block saved" }),
    };
  }

  /** Saves many classes' blocks at once (e.g. a cascaded re-layout).
   * All-or-nothing; classes not listed keep their block. */
  async updateRegistrationBlocks(madrasaId: number | undefined, dto: UpdateClassRegistrationBlocksRequestDto) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    const items = dto?.blocks;
    if (!Array.isArray(items) || items.length === 0) {
      throw new BadRequestError(t({ bn: "blocks তালিকা খালি হতে পারবে না", en: "blocks must be a non-empty list" }));
    }
    const seen = new Set<number>();
    const parsed = items.map((item) => {
      const classId = Number(item?.class_id);
      if (!Number.isInteger(classId) || classId < 1) {
        throw new BadRequestError(t({ bn: "class_id সঠিক নয়", en: "Invalid class_id" }));
      }
      if (seen.has(classId)) {
        throw new BadRequestError(t({ bn: `একই শ্রেণি (class_id ${classId}) একাধিকবার দেওয়া হয়েছে`, en: `Class ${classId} is listed more than once` }));
      }
      seen.add(classId);
      return { classId, dto: item };
    });

    const updated = await this.saveRegistrationBlocks(madrasaId, parsed);
    return { message: t({ bn: "রেজি. নম্বরের ব্লক সংরক্ষণ করা হয়েছে", en: "Registration number blocks saved" }), updated };
  }

  /** অতিরিক্ত ব্লক: an extra range a class draws from once its main block is
   * full. `size` places it at the next free number after every block and
   * issued number; otherwise reg_no_start + reg_no_end. The range must not
   * overlap any main/extra block and must hold no issued number. */
  async addRegistrationExtraBlock(
    madrasaId: number | undefined,
    classId: number,
    dto: AddClassRegistrationExtraBlockRequestDto,
  ) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    if (!Number.isInteger(classId) || classId < 1) {
      throw new BadRequestError(t({ bn: "class_id সঠিক নয়", en: "Invalid class_id" }));
    }
    const blank = (value: unknown) => value === null || value === undefined || String(value).trim() === "";
    const rangeError = () =>
      new BadRequestError(t({ bn: "রেজি. নম্বর ১ থেকে ৯৯৯৯৯৯৯৯৯ এর মধ্যে পূর্ণসংখ্যা হতে হবে", en: "Registration numbers must be whole numbers from 1 to 999999999" }));

    let explicit: { start: number; end: number } | null = null;
    let size: number | null = null;
    if (!blank(dto?.reg_no_start) || !blank(dto?.reg_no_end)) {
      if (blank(dto?.reg_no_start) || blank(dto?.reg_no_end)) {
        throw new BadRequestError(t({ bn: "শুরু ও শেষ দুটো নম্বরই দিন", en: "Enter both the start and end numbers" }));
      }
      const start = Number(dto.reg_no_start);
      const end = Number(dto.reg_no_end);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > MAX_REG_NO) throw rangeError();
      if (start > end) {
        throw new BadRequestError(
          t({ bn: `শুরুর নম্বর (${bnDigits(start)}) শেষের নম্বরের (${bnDigits(end)}) চেয়ে বড় হতে পারবে না`, en: `The start number (${start}) cannot be greater than the end number (${end})` }),
        );
      }
      explicit = { start, end };
    } else if (!blank(dto?.size)) {
      size = Number(dto.size);
      if (!Number.isInteger(size) || size < 1 || size > MAX_REG_NO) {
        throw new BadRequestError(t({ bn: "ব্লকের আকার ১ থেকে ৯৯৯৯৯৯৯৯৯ এর মধ্যে পূর্ণসংখ্যা হতে হবে", en: "Block size must be a whole number from 1 to 999999999" }));
      }
    } else {
      throw new BadRequestError(t({ bn: "ব্লকের আকার অথবা শুরু ও শেষ নম্বর দিন", en: "Enter a block size, or the start and end numbers" }));
    }

    const result = await withTransaction(async (tx) => {
      await lockStudentRegistrationScopeOnTx(tx, madrasaId);
      const [rows, reserved, allRanges] = await Promise.all([
        this.repository.findActiveClassRegistrationBlocks(madrasaId, tx),
        this.repository.getReservedRegistrationNumbers(madrasaId, tx),
        this.repository.findAllRegistrationRanges(madrasaId, tx),
      ]);
      const row = rows.find((r) => r.classId === classId);
      if (!row) {
        throw new NotFoundError(t({ bn: `এই প্রতিষ্ঠানে শ্রেণিটি (class_id ${classId}) পাওয়া যায়নি`, en: `Class ${classId} not found in this institution` }));
      }
      const className = linkName(row, row.class) ?? "";
      if (row.regNoStart == null || row.regNoEnd == null) {
        throw new BadRequestError(
          t({
            bn: `“${className}” শ্রেণির মূল রেজি. নম্বরের ব্লক নেই; আগে মূল ব্লক নির্ধারণ করুন`,
            en: `Class “${className}” has no main registration block; set the main block first`,
          }),
        );
      }

      let start: number;
      let end: number;
      if (explicit) {
        ({ start, end } = explicit);
      } else {
        start = nextFreeAfterAll(allRanges, reserved);
        end = start + size! - 1;
        if (end > MAX_REG_NO) throw rangeError();
      }

      const clash = flattenRanges(allRanges).find((r) => r.start <= end && r.end >= start);
      if (clash) {
        const label = blockLabel(clash.extraId != null);
        throw new BadRequestError(
          t({
            bn: `অতিরিক্ত ব্লক (${bnDigits(start)}–${bnDigits(end)}) “${clash.name}” শ্রেণির ${label.bn}ের (${bnDigits(clash.start)}–${bnDigits(clash.end)}) সাথে মিলে যাচ্ছে`,
            en: `The extra block (${start}–${end}) overlaps the ${label.en} of class “${clash.name}” (${clash.start}–${clash.end})`,
          }),
        );
      }
      const taken = reserved.filter((n) => n >= start && n <= end);
      if (taken.length) {
        const used = usedRange(taken)!;
        throw new BadRequestError(
          t({
            bn: `এই পরিসরের ${bnDigits(used.min)}–${bnDigits(used.max)} এর মধ্যে ${bnDigits(taken.length)} টি নম্বর আগেই দেওয়া হয়েছে; খালি একটি পরিসর দিন`,
            en: `${taken.length} number(s) between ${used.min}–${used.max} in this range are already issued; choose a free range`,
          }),
        );
      }

      const block = await this.repository.createRegistrationExtraBlock(madrasaId, row.id, start, end, tx);
      return { block, className };
    });

    return {
      message: t({ bn: "অতিরিক্ত ব্লক যোগ করা হয়েছে", en: "Extra block added" }),
      block: {
        id: result.block.id,
        reg_no_start: result.block.regNoStart,
        reg_no_end: result.block.regNoEnd,
        class_id: classId,
        class_name_bn: result.className,
      },
    };
  }

  /** Removes an অতিরিক্ত ব্লক no number has been issued from. */
  async deleteRegistrationExtraBlock(madrasaId: number | undefined, id: number) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    if (!Number.isInteger(id) || id < 1) {
      throw new BadRequestError(t({ bn: "ব্লকের আইডি সঠিক নয়", en: "Invalid block id" }));
    }
    const deleted = await withTransaction(async (tx) => {
      await lockStudentRegistrationScopeOnTx(tx, madrasaId);
      const block = await this.repository.findRegistrationExtraBlock(madrasaId, id, tx);
      if (!block) {
        throw new NotFoundError(t({ bn: "অতিরিক্ত ব্লকটি পাওয়া যায়নি", en: "Extra block not found" }));
      }
      const reserved = await this.repository.getReservedRegistrationNumbers(madrasaId, tx);
      if (reserved.some((n) => n >= block.regNoStart && n <= block.regNoEnd)) {
        throw new BadRequestError(
          t({
            bn: "এই ব্লক থেকে নম্বর দেওয়া হয়েছে, মুছা যাবে না",
            en: "Numbers have been issued from this block; it cannot be deleted",
          }),
        );
      }
      await this.repository.deleteRegistrationExtraBlock(madrasaId, id, tx);
      return block;
    });
    return {
      message: t({ bn: "অতিরিক্ত ব্লক মুছে ফেলা হয়েছে", en: "Extra block deleted" }),
      deleted_block: {
        id: deleted.id,
        reg_no_start: deleted.regNoStart,
        reg_no_end: deleted.regNoEnd,
        class_id: deleted.madrasaClass.classId,
        class_name_bn: linkName(deleted.madrasaClass, deleted.madrasaClass.class),
      },
    };
  }

  /** Validates the final layout (listed blocks + every other active class's
   * current block) under the registration lock, then writes the listed ones.
   * Never touches regNoLastIssued or any student's number. */
  private saveRegistrationBlocks(
    madrasaId: number,
    requested: Array<{ classId: number; dto: UpdateClassRegistrationBlockRequestDto }>,
  ): Promise<number> {
    return withTransaction(async (tx) => {
      await lockStudentRegistrationScopeOnTx(tx, madrasaId);
      const [rows, reserved, allRanges] = await Promise.all([
        this.repository.findActiveClassRegistrationBlocks(madrasaId, tx),
        this.repository.getReservedRegistrationNumbers(madrasaId, tx),
        this.repository.findAllRegistrationRanges(madrasaId, tx),
      ]);
      const byClass = new Map(rows.map((row) => [row.classId, row]));
      // অতিরিক্ত ব্লক of every class stay where they are - fixed obstacles.
      const extraRanges = flattenRanges(allRanges).filter((r) => r.extraId != null);

      const changes = requested.map(({ classId, dto }) => {
        const row = byClass.get(classId);
        if (!row) {
          throw new NotFoundError(t({ bn: `এই প্রতিষ্ঠানে শ্রেণিটি (class_id ${classId}) পাওয়া যায়নি`, en: `Class ${classId} not found in this institution` }));
        }
        return { classId, row, ...parseRegistrationBlock(dto, linkName(row, row.class) ?? undefined) };
      });

      for (const change of changes) {
        const hasExtras =
          (change.row.regExtraBlocks?.length ?? 0) > 0 || extraRanges.some((r) => r.classId === change.classId);
        if (change.start === null && hasExtras) {
          const name = linkName(change.row, change.row.class);
          throw new BadRequestError(
            t({
              bn: `“${name}” শ্রেণির অতিরিক্ত ব্লক আছে; মূল ব্লক মুছার আগে অতিরিক্ত ব্লক মুছুন`,
              en: `Class “${name}” has extra blocks; delete the extra blocks before removing its main block`,
            }),
          );
        }
      }

      for (const change of changes) {
        const row = change.row;
        // Used-number guard: numbers already handed out from the current
        // block must stay inside the class's new block.
        if (row.regNoStart == null || row.regNoEnd == null) continue;
        const used = usedRange(reserved.filter((n) => n >= row.regNoStart! && n <= row.regNoEnd!));
        if (!used) continue;
        if (change.start === null || change.end === null || change.start > used.min || change.end < used.max) {
          const name = linkName(row, row.class);
          throw new BadRequestError(
            t({
              bn: `“${name}” শ্রেণির ব্লক থেকে ইতিমধ্যে ${bnDigits(used.min)}–${bnDigits(used.max)} নম্বর দেওয়া হয়েছে; নতুন ব্লকে এগুলো থাকতে হবে`,
              en: `Numbers ${used.min}–${used.max} have already been issued from the block of class “${name}”; the new block must include them`,
            }),
          );
        }
      }

      // Final layout = listed blocks + unchanged blocks of the other classes.
      const changeByClass = new Map(changes.map((c) => [c.classId, c]));
      const layout = rows
        .map((row) => {
          const change = changeByClass.get(row.classId);
          return { name: linkName(row, row.class) ?? "", extra: false, start: change ? change.start : row.regNoStart, end: change ? change.end : row.regNoEnd };
        })
        .filter((b): b is { name: string; extra: boolean; start: number; end: number } => b.start != null && b.end != null)
        .concat(extraRanges.map((r) => ({ name: r.name, extra: true, start: r.start, end: r.end })))
        .sort((a, b) => a.start - b.start || a.end - b.end);
      for (let i = 1; i < layout.length; i += 1) {
        const prev = layout[i - 1];
        const cur = layout[i];
        if (cur.start <= prev.end) {
          const curLabel = blockLabel(cur.extra);
          const prevLabel = blockLabel(prev.extra);
          throw new BadRequestError(
            t({
              bn: `“${cur.name}” শ্রেণির ${curLabel.bn} (${bnDigits(cur.start)}–${bnDigits(cur.end)}) “${prev.name}” শ্রেণির ${prevLabel.bn}ের (${bnDigits(prev.start)}–${bnDigits(prev.end)}) সাথে মিলে যাচ্ছে`,
              en: `The ${curLabel.en} of class “${cur.name}” (${cur.start}–${cur.end}) overlaps the ${prevLabel.en} of class “${prev.name}” (${prev.start}–${prev.end})`,
            }),
          );
        }
      }

      for (const change of changes) {
        await this.repository.updateClassRegistrationBlock(madrasaId, change.classId, change.start, change.end, tx);
      }
      return changes.length;
    });
  }

  async listSubjects(madrasaId: number | undefined, classId: number) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    if (!classId) throw new BadRequestError(t({ bn: "class_id আবশ্যক", en: "class_id is required" }));

    const rows = await this.repository.findActiveSubjectsByClass(madrasaId, classId);
    return rows.map((r) => ({
      book_id: r.book.id,
      local_no: r.localNo,
      book_name_bn: r.book.nameBn,
      class_id: r.book.classId,
      is_miyari: r.isMiyari,
      is_optional: r.isOptional,
      full_marks: r.fullMark,
      // null = no override; this subject follows the madrasa's global fail mark.
      pass_mark: r.passMark,
    }));
  }

  async updateMiyariSubjects(
    madrasaId: number | undefined,
    dto: UpdateMiyariSubjectsRequestDto,
  ) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();

    const classId = Number(dto.class_id);
    const bookIds = Array.from(
      new Set((Array.isArray(dto.book_ids) ? dto.book_ids : []).map(Number).filter(Boolean)),
    );

    if (!classId) throw new BadRequestError(t({ bn: "class_id আবশ্যক", en: "class_id is required" }));

    const subjects = await this.repository.findActiveSubjectsByClass(madrasaId, classId);
    const activeBookIds = new Set(subjects.map((row) => row.book.id));
    if (bookIds.some((bookId) => !activeBookIds.has(bookId))) {
      throw new BadRequestError(t({ bn: "নির্বাচিত বিষয়টি এই শ্রেণির সক্রিয় বিষয় নয়", en: "The selected subject is not an active subject of this class" }));
    }

    await this.repository.setMiyariSubjects(madrasaId, classId, bookIds);
    const resultRefresh = await this.results.reprocessClassResults(madrasaId, classId);

    return {
      message: t({ bn: "মিয়ারি বিষয় সংরক্ষণ করা হয়েছে", en: "Standard (mi'yari) subject saved" }),
      book_ids: bookIds,
      refreshed_results: resultRefresh.updated,
      skipped_incomplete_results: resultRefresh.skipped,
    };
  }

  /** School/college 4th subject(s): only the grade point above 2 counts
   * toward GPA and failing it never fails the student (see ResultPanel/gpa.ts). */
  async updateOptionalSubjects(madrasaId: number | undefined, dto: UpdateMiyariSubjectsRequestDto) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    const classId = Number(dto.class_id);
    if (!classId) throw new BadRequestError(t({ bn: "class_id আবশ্যক", en: "class_id is required" }));
    const bookIds = Array.from(
      new Set((Array.isArray(dto.book_ids) ? dto.book_ids : []).map(Number).filter(Boolean)),
    );
    const subjects = await this.repository.findActiveSubjectsByClass(madrasaId, classId);
    const activeBookIds = new Set(subjects.map((row) => row.book.id));
    if (bookIds.some((bookId) => !activeBookIds.has(bookId))) {
      throw new BadRequestError(t({ bn: "নির্বাচিত বিষয়টি এই শ্রেণির সক্রিয় বিষয় নয়", en: "The selected subject is not an active subject of this class" }));
    }
    await this.repository.setOptionalSubjects(madrasaId, classId, bookIds);
    const resultRefresh = await this.results.reprocessClassResults(madrasaId, classId);
    return {
      message: t({ bn: "৪র্থ বিষয় সংরক্ষণ করা হয়েছে", en: "4th subject saved" }),
      book_ids: bookIds,
      refreshed_results: resultRefresh.updated,
      skipped_incomplete_results: resultRefresh.skipped,
    };
  }

  async reorderSubjects(madrasaId: number | undefined, dto: ReorderSubjectsRequestDto) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();

    const classId = Number(dto.class_id);
    if (!classId) throw new BadRequestError(t({ bn: "class_id আবশ্যক", en: "class_id is required" }));

    const orderedBookIds = (Array.isArray(dto.book_ids) ? dto.book_ids : []).map(Number);
    if (orderedBookIds.some((id) => !id)) {
      throw new BadRequestError(t({ bn: "book_ids সঠিক আইডি হতে হবে", en: "book_ids must be valid ids" }));
    }

    const subjects = await this.repository.findActiveSubjectsByClass(madrasaId, classId);
    const activeBookIds = subjects.map((row) => row.book.id);

    const sameSet =
      activeBookIds.length === orderedBookIds.length &&
      activeBookIds.every((id) => orderedBookIds.includes(id));
    if (!sameSet) {
      throw new BadRequestError(t({ bn: "book_ids অবশ্যই এই শ্রেণির সক্রিয় বিষয়গুলোর সাথে হুবহু মিলতে হবে", en: "book_ids must match this class's active subjects exactly" }));
    }

    await this.repository.reorderSubjects(madrasaId, orderedBookIds);

    return { message: t({ bn: "বিষয়ের ক্রম সংরক্ষণ করা হয়েছে", en: "Subject order saved" }) };
  }

  async addSubject(madrasaId: number | undefined, dto: AddSubjectRequestDto) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    if (!dto.class_id || !dto.name_bn) {
      throw new BadRequestError(t({ bn: "class_id ও name_bn আবশ্যক", en: "class_id and name_bn required" }));
    }

    const classId = Number(dto.class_id);
    const linkedClass = await this.repository.findActiveClassForMadrasa(madrasaId, classId);
    if (!linkedClass) throw new NotFoundError(t({ bn: "এই প্রতিষ্ঠানে শ্রেণিটি পাওয়া যায়নি", en: "Class not found in this institution" }));

    const marks: { fullMark?: number; passMark?: number | null } = {};
    if (dto.full_marks !== undefined && String(dto.full_marks).trim() !== "") {
      const fullMark = Number(dto.full_marks);
      if (!Number.isFinite(fullMark) || fullMark <= 0) {
        throw new BadRequestError(t({ bn: "full_marks অবশ্যই ধনাত্মক সংখ্যা হতে হবে", en: "full_marks must be a positive number" }));
      }
      marks.fullMark = Math.round(fullMark);
    }
    if (dto.pass_mark !== undefined && dto.pass_mark !== null && String(dto.pass_mark).trim() !== "") {
      const passMark = Number(dto.pass_mark);
      const max = marks.fullMark ?? 100;
      if (!Number.isFinite(passMark) || passMark < 0 || passMark > max) {
        throw new BadRequestError(t({ bn: "pass_mark অবশ্যই 0 থেকে বিষয়ের পূর্ণ নম্বরের মধ্যে হতে হবে", en: "pass_mark must be between 0 and the subject's full marks" }));
      }
      marks.passMark = Math.round(passMark);
    }

    await this.repository.createAndLinkSubject(madrasaId, dto.name_bn, classId, marks);
    await this.results.reprocessClassResults(madrasaId, classId);
  }

  async updateSubject(madrasaId: number | undefined, id: number, dto: UpdateSubjectRequestDto) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();
    if (!dto.name_bn) throw new BadRequestError(t({ bn: "name_bn আবশ্যক", en: "name_bn required" }));

    const linkedSubject = await this.repository.findSubjectForMadrasa(madrasaId, id);
    if (!linkedSubject?.book) throw new NotFoundError(t({ bn: "বিষয় পাওয়া যায়নি", en: "Subject not found" }));

    const updated = await this.repository.updateSubjectForMadrasa(madrasaId, id, dto.name_bn);
    if (!updated) throw new NotFoundError(t({ bn: "বিষয় পাওয়া যায়নি", en: "Subject not found" }));

    // `updated.id` — not the route's `id` — because a shared seeded subject
    // may have just been copy-on-write'd to a new private Book (see
    // updateSubjectForMadrasa), which repoints this madrasa's madrasa_books
    // row at that new book id. Both full_marks and pass_mark must target it.
    let effectiveFullMark = linkedSubject.fullMark;
    let resultsNeedRefresh = false;

    if (dto.full_marks !== undefined) {
      const fullMark = Number(dto.full_marks);
      if (!Number.isFinite(fullMark) || fullMark <= 0) {
        throw new BadRequestError(t({ bn: "full_marks অবশ্যই ধনাত্মক সংখ্যা হতে হবে", en: "full_marks must be a positive number" }));
      }
      effectiveFullMark = Math.round(fullMark);

      await this.repository.updateSubjectFullMark(madrasaId, updated.id, effectiveFullMark);
      resultsNeedRefresh = true;
    }

    if (dto.pass_mark !== undefined) {
      const passMarkRaw = typeof dto.pass_mark === "string" ? dto.pass_mark.trim() : dto.pass_mark;

      if (passMarkRaw === null || passMarkRaw === "") {
        // Clear the override — this subject falls back to the madrasa's
        // global fail mark setting again.
        await this.repository.updateSubjectPassMark(madrasaId, updated.id, null);
      } else {
        const passMark = Number(passMarkRaw);
        if (!Number.isFinite(passMark) || passMark < 0 || passMark > effectiveFullMark) {
          throw new BadRequestError(t({ bn: "pass_mark অবশ্যই 0 থেকে বিষয়ের পূর্ণ নম্বরের মধ্যে হতে হবে", en: "pass_mark must be between 0 and the subject's full marks" }));
        }
        await this.repository.updateSubjectPassMark(madrasaId, updated.id, Math.round(passMark));
      }
      resultsNeedRefresh = true;
    }

    if (resultsNeedRefresh) {
      await this.results.reprocessClassResults(madrasaId, linkedSubject.book.classId);
    }
  }

  async getSubjectDeleteInfo(madrasaId: number | undefined, id: number) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();

    const linkedSubject = await this.repository.findSubjectForMadrasa(madrasaId, id);
    if (!linkedSubject?.book) throw new NotFoundError(t({ bn: "বিষয় পাওয়া যায়নি", en: "Subject not found" }));

    const markCount = await this.repository.countSubjectMarks(madrasaId, id);

    return {
      book_id: linkedSubject.book.id,
      book_name_bn: linkedSubject.book.nameBn,
      has_marks: markCount > 0,
      mark_count: markCount,
    };
  }

  async deleteSubject(madrasaId: number | undefined, id: number) {
    if (!madrasaId) throw new TenantNotFoundInPanelError();

    const linkedSubject = await this.repository.findSubjectForMadrasa(madrasaId, id);
    if (!linkedSubject?.book) throw new NotFoundError(t({ bn: "বিষয় পাওয়া যায়নি", en: "Subject not found" }));

    // Marks are preserved — this only moves the subject to Trash.
    await this.repository.deactivateSubject(madrasaId, id);
    await this.results.reprocessClassResults(madrasaId, linkedSubject.book.classId);
  }
}

export const classPanelService = new ClassPanelService();
