import { Prisma, AccountType } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";
import { REPORT_ROW_LIMIT, DEFAULT_INCOME_FUNDS, DEFAULT_EXPENSE_GROUPS } from "./account.constants";
import { FundCategoryReportRow, ReportRow } from "./account.types";

// NOTE: the old `ensureAccountSchema()` ran ALTER TABLE at request-time to
// patch missing `accounts` columns on the fly. With Prisma, schema.prisma
// is the single source of truth and `npx prisma migrate dev` handles this
// once - no runtime DDL needed anymore, so that function was removed.

/** Inclusive YYYY-MM-DD bounds for the income-expense report (either may be absent). */
export type ReportDateRange = { from?: string; to?: string };

const REPORT_DATE_COLUMN = Prisma.raw("COALESCE(entry_date, CAST(created_at AS DATE))");

const reportRangeSql = ({ from, to }: ReportDateRange) =>
  Prisma.sql`${from ? Prisma.sql`AND ${REPORT_DATE_COLUMN} >= ${from}::date` : Prisma.empty} ${
    to ? Prisma.sql`AND ${REPORT_DATE_COLUMN} <= ${to}::date` : Prisma.empty
  }`;

export class AccountRepository {
  create(data: Prisma.AccountUncheckedCreateInput) {
    return prisma.account.create({ data });
  }

  countByType(madrasaId: number, type: "income" | "expense") {
    return prisma.account.count({ where: { madrasaId, type } });
  }

  findMany(madrasaId: number, where: Prisma.AccountWhereInput, take: number) {
    return prisma.account.findMany({
      where: { madrasaId, deletedAt: null, ...where },
      orderBy: [{ entryDate: "desc" }, { entryTime: "desc" }, { id: "desc" }],
      take,
      // দাতা সদস্য চাঁদা থেকে আসা এন্ট্রি - the list shows the member no.
      include: { donorPayment: { select: { member: { select: { memberNo: true } } } } },
    });
  }

  /** Which of `ids` were auto-created by a দাতা সদস্য payment (those are
   * edited/deleted from the member page only). */
  async findDonorLinkedIds(ids: number[]): Promise<number[]> {
    if (!ids.length) return [];
    const rows = await prisma.donorPayment.findMany({
      where: { accountId: { in: ids } },
      select: { accountId: true },
    });
    return rows.map((r) => r.accountId).filter((id): id is number => id !== null);
  }

  findForTenant(id: number, madrasaId: number) {
    return prisma.account.findFirst({ where: { id, madrasaId, deletedAt: null } });
  }

  update(id: number, data: Prisma.AccountUpdateInput) {
    return prisma.account.update({ where: { id }, data });
  }

  softDelete(id: number) {
    return prisma.account.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  /** Scoped to `madrasaId` (unlike softDelete, which trusts a single row
   * already fetched via findForTenant) since a bulk request only carries
   * raw ids - this is the tenant check for the whole batch in one query. */
  /** The live entries among `ids` - read before a bulk delete so the
   * activity log can list what was removed. */
  findManyForTenant(ids: number[], madrasaId: number) {
    return prisma.account.findMany({
      where: { id: { in: ids }, madrasaId, deletedAt: null },
      orderBy: [{ entryDate: "asc" }, { id: "asc" }],
    });
  }

  softDeleteMany(ids: number[], madrasaId: number) {
    return prisma.account.updateMany({
      where: { id: { in: ids }, madrasaId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
  }

  findReportByFund(madrasaId: number, range: ReportDateRange = {}) {
    return prisma.$queryRaw<ReportRow[]>`
      SELECT fund AS period,
        SUM(CASE WHEN type='income' THEN amount ELSE 0 END) AS total_income,
        SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS total_expense
      FROM accounts WHERE madrasa_id = ${madrasaId} AND deleted_at IS NULL ${reportRangeSql(range)}
      GROUP BY fund ORDER BY fund
    `;
  }

  findReportByCategory(madrasaId: number, range: ReportDateRange = {}) {
    return prisma.$queryRaw<ReportRow[]>`
      SELECT category AS period,
        SUM(CASE WHEN type='income' THEN amount ELSE 0 END) AS total_income,
        SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS total_expense
      FROM accounts WHERE madrasa_id = ${madrasaId} AND deleted_at IS NULL ${reportRangeSql(range)}
      GROUP BY category ORDER BY category
    `;
  }

  /** Every fund+category combination with its own income/expense totals -
   * the granular breakdown behind "ফান্ড ও খাত ভিত্তিক বিস্তারিত" report. */
  findReportByFundCategory(madrasaId: number, range: ReportDateRange = {}) {
    return prisma.$queryRaw<FundCategoryReportRow[]>`
      SELECT fund, category,
        SUM(CASE WHEN type='income' THEN amount ELSE 0 END) AS total_income,
        SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS total_expense
      FROM accounts WHERE madrasa_id = ${madrasaId} AND deleted_at IS NULL ${reportRangeSql(range)}
      GROUP BY fund, category ORDER BY fund, category
    `;
  }

  // `periodExpr` only ever comes from buildPeriodExpr's fixed whitelist (never
  // user-supplied SQL), so Prisma.raw is safe for that fragment - madrasa_id
  // and the from/to dates stay parameterized.
  findReportByPeriod(madrasaId: number, periodExpr: string, range: ReportDateRange = {}) {
    const period = Prisma.raw(periodExpr);
    return prisma.$queryRaw<ReportRow[]>`
      SELECT ${period} AS period,
        SUM(CASE WHEN type='income' THEN amount ELSE 0 END) AS total_income,
        SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS total_expense
      FROM accounts WHERE madrasa_id = ${madrasaId} AND deleted_at IS NULL ${reportRangeSql(range)}
      GROUP BY ${period} ORDER BY period DESC LIMIT ${REPORT_ROW_LIMIT}
    `;
  }

  countFunds(madrasaId: number) {
    return prisma.accountFund.count({ where: { madrasaId } });
  }

  /** Next serial for a new fund = after the current last one (not the row
   * count, which repeats a serial once any fund has been deleted). */
  async nextFundSortOrder(madrasaId: number) {
    const agg = await prisma.accountFund.aggregate({ where: { madrasaId }, _max: { sortOrder: true } });
    return (agg._max.sortOrder ?? -1) + 1;
  }

  findFunds(madrasaId: number, type?: AccountType) {
    return prisma.accountFund.findMany({
      where: { madrasaId, isActive: true, ...(type ? { type } : {}) },
      orderBy: { sortOrder: "asc" },
      include: { categories: { where: { isActive: true }, orderBy: { sortOrder: "asc" } } },
    });
  }

  findFundForTenant(id: number, madrasaId: number) {
    return prisma.accountFund.findFirst({ where: { id, madrasaId } });
  }

  createFund(data: Prisma.AccountFundUncheckedCreateInput) {
    return prisma.accountFund.create({ data });
  }

  updateFund(id: number, data: Prisma.AccountFundUpdateInput) {
    return prisma.accountFund.update({ where: { id }, data });
  }

  deleteFund(id: number) {
    return prisma.accountFund.delete({ where: { id } });
  }

  async nextCategorySortOrder(fundId: number) {
    const agg = await prisma.accountCategory.aggregate({ where: { fundId }, _max: { sortOrder: true } });
    return (agg._max.sortOrder ?? -1) + 1;
  }

  findCategoryForTenant(id: number, madrasaId: number) {
    return prisma.accountCategory.findFirst({ where: { id, fund: { madrasaId } }, include: { fund: true } });
  }

  createCategory(data: Prisma.AccountCategoryUncheckedCreateInput) {
    return prisma.accountCategory.create({ data });
  }

  updateCategory(id: number, data: Prisma.AccountCategoryUpdateInput) {
    return prisma.accountCategory.update({ where: { id }, data });
  }

  deleteCategory(id: number) {
    return prisma.accountCategory.delete({ where: { id } });
  }

  /** Lazily backfills the starter ফান্ড/খাত picklist for a tenant that has
   * none yet (existing installs from before this feature, and brand-new
   * madrasas alike) - called once from AccountService.getOptions(). */
  seedDefaultFunds(madrasaId: number) {
    return prisma.$transaction([
      ...DEFAULT_INCOME_FUNDS.map((fund, i) =>
        prisma.accountFund.create({
          data: {
            madrasaId,
            type: "income",
            name: fund.name,
            sortOrder: i,
            categories: { create: fund.categories.map((name, j) => ({ name, sortOrder: j })) },
          },
        }),
      ),
      ...DEFAULT_EXPENSE_GROUPS.map((group, i) =>
        prisma.accountFund.create({
          data: {
            madrasaId,
            type: "expense",
            name: group.name,
            sortOrder: i,
            categories: { create: group.categories.map((name, j) => ({ name, sortOrder: j })) },
          },
        }),
      ),
    ]);
  }
}

export const accountRepository = new AccountRepository();
