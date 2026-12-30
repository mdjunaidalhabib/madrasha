import { prisma } from "../../shared/database/prisma";
import { Prisma } from "@prisma/client";
import {
  DashboardScope,
  DashboardSession,
  sessionDateSql,
  sessionDateWhere,
  studentSessionWhere,
} from "./dashboard.scope";
import {
  DASHBOARD_RECENT_TRANSACTIONS_LIMIT,
  DASHBOARD_OVERDUE_FEES_LIST_LIMIT,
  DASHBOARD_UPCOMING_EXAMS_LIMIT,
} from "./dashboard.constants";
import {
  AttendanceTrendRow,
  ClassStudentCountRow,
  OverdueFeesSummary,
  FundBalanceRow,
  IncomeExpenseTrendRow,
  ImportantLinkRow,
  PaymentMethodTotalRow,
  RecentTransactionRow,
  TodayTotalsRow,
  UpcomingExamRow,
} from "./dashboard.types";
import { startOfTodayUTC, endOfTodayUTC } from "../../shared/utils/date.util";

type DashboardSessionRow = DashboardSession & {
  divisions: { id: number; name: string | null; nameBn: string | null }[];
};

export class DashboardRepository {
  // One SQL round trip on purpose: every dashboard query waits for this one,
  // and nested Prisma selects cost one trip per relation level.
  findDashboardSessions(madrasaId: number) {
    return prisma.$queryRaw<DashboardSessionRow[]>`
      SELECT s.id, s.name, s.start_date AS "startDate", s.end_date AS "endDate",
        s.is_active AS "isActive",
        COALESCE(dv.ids, '[]'::jsonb) AS "divisionIds",
        COALESCE(dv.rows, '[]'::jsonb) AS divisions
      FROM sessions s
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(d.id ORDER BY d.id) AS ids,
          jsonb_agg(jsonb_build_object(
            'id', d.id, 'name', d.name,
            'nameBn', COALESCE(NULLIF(md.name_bn, ''), NULLIF(d.name_bn, ''), NULLIF(d.name, ''))
          ) ORDER BY d.id) AS rows
        FROM session_divisions sd
        JOIN divisions d ON d.id = sd.division_id
        LEFT JOIN madrasa_divisions md ON md.madrasa_id = ${madrasaId} AND md.division_id = d.id
        WHERE sd.session_id = s.id
      ) dv ON TRUE
      WHERE s.madrasa_id = ${madrasaId}
      ORDER BY s.start_date DESC, s.id DESC
    `;
  }
  // A PENDING admission isn't a real enrolled student yet (see
  // student.service.ts:admitStudent), and a REJECTED one never became one -
  // only APPROVED admissions should count as "students" on the dashboard.
  // isActive alone isn't enough to exclude these, since it defaults to 1
  // regardless of admissionStatus at creation time.
  countActiveStudents(madrasaId: number, scope: DashboardScope) {
    return prisma.student.count({
      where: {
        madrasaId,
        isActive: 1,
        deletedAt: null,
        admissionStatus: "APPROVED",
        ...studentSessionWhere(scope),
      },
    });
  }

  countActiveTeachers(madrasaId: number) {
    return prisma.teacher.count({ where: { madrasaId, isActive: 1, deletedAt: null } });
  }

  countActiveStudentsByGender(madrasaId: number, scope: DashboardScope) {
    return prisma.student.groupBy({
      by: ["gender"],
      where: {
        madrasaId,
        isActive: 1,
        deletedAt: null,
        admissionStatus: "APPROVED",
        ...studentSessionWhere(scope),
      },
      _count: { _all: true },
    });
  }

  /** শ্রেণিভিত্তিক শিক্ষার্থী সংখ্যা (ছাত্র/ছাত্রী সহ) - countActiveStudents-এর
   * একই শর্ত, তাই সব শ্রেণির যোগফল = মোট শিক্ষার্থী। ক্রম ও নাম এই মাদ্রাসার
   * নিজস্ব (বিভাগ সিরিয়াল → শ্রেণি সিরিয়াল, MadrasaClass.nameBn)। */
  findStudentCountsByClass(madrasaId: number, scope: DashboardScope) {
    const sessionFilter =
      scope.mode === "all"
        ? Prisma.sql`TRUE`
        : scope.selected.length
          ? Prisma.sql`s.session_id IN (${Prisma.join(scope.selected.map((x) => x.id))})`
          : Prisma.sql`FALSE`;
    return prisma.$queryRaw<ClassStudentCountRow[]>`
      SELECT
        c.id AS "classId",
        c.division_id AS "divisionId",
        s.session_id AS "sessionId",
        ses.name AS "sessionName",
        COALESCE(mc.name_bn, c.name_bn, c.name) AS "className",
        COALESCE(md.name_bn, d.name_bn, d.name) AS "divisionName",
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE s.gender = 1)::int AS male,
        COUNT(*) FILTER (WHERE s.gender = 2)::int AS female
      FROM students s
      JOIN classes c ON c.id = s.class_id
      LEFT JOIN divisions d ON d.id = c.division_id
      JOIN sessions ses ON ses.id = s.session_id
      LEFT JOIN madrasa_classes mc ON mc.madrasa_id = ${madrasaId} AND mc.class_id = c.id
      LEFT JOIN madrasa_divisions md ON md.madrasa_id = ${madrasaId} AND md.division_id = d.id
      WHERE s.madrasa_id = ${madrasaId}
        AND s.is_active = 1
        AND s.deleted_at IS NULL
        AND s.admission_status = 'APPROVED'
        AND ${sessionFilter}
      GROUP BY c.id, mc.name_bn, c.name_bn, c.name, md.name_bn, d.name_bn, d.name,
        md.sort_order, d.id, mc.sort_order, s.session_id, ses.name, ses.start_date
      ORDER BY md.sort_order ASC NULLS LAST, d.id ASC, ses.start_date DESC, s.session_id DESC,
        mc.sort_order ASC NULLS LAST, c.id ASC
    `;
  }

  countUsers(madrasaId: number) {
    return prisma.user.count({ where: { madrasaId } });
  }

  sumAccountsByType(madrasaId: number, type: "income" | "expense", scope?: DashboardScope) {
    return prisma.account.aggregate({
      where: {
        madrasaId,
        type,
        deletedAt: null,
        ...(scope && scope.mode !== "all"
          ? {
              OR: sessionDateWhere(scope)!.flatMap((range) => [
                { entryDate: range },
                { entryDate: null, createdAt: range },
              ]),
            }
          : {}),
      },
      _sum: { amount: true },
    });
  }

  // CURRENT_DATE/GROUP BY combos are cleaner left as raw SQL than emulated in JS.
  findTodayTotals(madrasaId: number, scope: DashboardScope) {
    return prisma.$queryRaw<TodayTotalsRow[]>`
      SELECT
        SUM(CASE WHEN type='income' THEN amount ELSE 0 END) as income,
        SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) as expense
      FROM accounts
      WHERE madrasa_id = ${madrasaId} AND deleted_at IS NULL
        AND COALESCE(entry_date, CAST(created_at AS DATE)) = CURRENT_DATE
        AND ${sessionDateSql(scope, Prisma.sql`COALESCE(entry_date, CAST(created_at AS DATE))`)}
    `;
  }

  findFundBalances(madrasaId: number) {
    return prisma.$queryRaw<FundBalanceRow[]>`
      SELECT fund, SUM(CASE WHEN type='income' THEN amount ELSE -amount END) AS balance
      FROM accounts
      WHERE madrasa_id = ${madrasaId} AND deleted_at IS NULL
      GROUP BY fund ORDER BY fund
    `;
  }

  // Tenants have accumulated free-text payment_method values over time
  // ("CASH", "নগদ টাকা", "Bkash", "ব্যাংক / মোবাইল ব্যাংকিং", NULL on old
  // rows, ...) - grouping by the raw column would silently drop anything
  // that doesn't exactly match today's picklist out of both buckets, making
  // online+offline undercount the real total. Classify by keyword instead:
  // anything mentioning bank/mobile (in English or Bangla) is "online",
  // everything else (cash and unrecognized/NULL values) is "offline" - so
  // the two buckets always sum to the tenant's true total.
  findPaymentMethodTotals(madrasaId: number, scope: DashboardScope) {
    return prisma.$queryRaw<PaymentMethodTotalRow[]>`
      SELECT
        CASE
          WHEN payment_method ~* 'bank|mobile|bkash|nagad|rocket|upay|ব্যাংক|মোবাইল'
            THEN 'online'
          ELSE 'offline'
        END AS payment_method,
        SUM(CASE WHEN type='income' THEN amount ELSE 0 END) AS income,
        SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS expense
      FROM accounts
      WHERE madrasa_id = ${madrasaId} AND deleted_at IS NULL
        AND ${sessionDateSql(scope, Prisma.sql`COALESCE(entry_date, CAST(created_at AS DATE))`)}
      GROUP BY 1
    `;
  }

  findRecentTransactions(madrasaId: number, scope: DashboardScope) {
    return prisma.$queryRaw<RecentTransactionRow[]>`
      SELECT id, type, amount, fund, category,
        payment_method AS "paymentMethod",
        receipt_no AS "receiptNo",
        voucher_no AS "voucherNo",
        donor_name AS "donorName",
        receiver_name AS "receiverName",
        address, mobile, note,
        COALESCE(entry_date, CAST(created_at AS DATE)) AS "entryDate",
        entry_time AS "entryTime"
      FROM accounts
      WHERE madrasa_id = ${madrasaId} AND deleted_at IS NULL
        AND ${sessionDateSql(scope, Prisma.sql`COALESCE(entry_date, CAST(created_at AS DATE))`)}
      ORDER BY COALESCE(entry_date, CAST(created_at AS DATE)) DESC, id DESC
      LIMIT ${DASHBOARD_RECENT_TRANSACTIONS_LIMIT}
    `;
  }

  async findTodayStudentAttendanceCounts(madrasaId: number, scope: DashboardScope) {
    const groups = await prisma.$queryRaw<
      { status: "PRESENT" | "ABSENT" | "LATE" | "LEAVE"; count: bigint }[]
    >`
      SELECT status, COUNT(*) AS count FROM attendances
      WHERE madrasa_id = ${madrasaId} AND attendee_type = 'STUDENT' AND date = ${startOfTodayUTC()}
        AND ${sessionDateSql(scope, Prisma.sql`date`)}
        AND ${
          scope.mode === "all"
            ? Prisma.sql`TRUE`
            : Prisma.sql`attendee_id IN (
          SELECT id FROM students WHERE madrasa_id = ${madrasaId}
            AND session_id = ANY(${scope.selected.map((s) => s.id)}::int[])
        )`
        }
      GROUP BY status
    `;
    const counts = { PRESENT: 0, ABSENT: 0, LATE: 0, LEAVE: 0 };
    for (const group of groups) {
      counts[group.status] = Number(group.count);
    }
    return counts;
  }

  countPendingAdmissions(madrasaId: number, scope: DashboardScope) {
    return prisma.student.count({
      where: {
        madrasaId,
        admissionStatus: "PENDING",
        deletedAt: null,
        ...studentSessionWhere(scope),
      },
    });
  }

  /** Backs the dashboard's "বকেয়া ফি" widget - every unpaid/partially-paid
   * invoice due today or earlier (see endOfTodayUTC doc-comment above for
   * why "today" is included, not just strictly-past due dates).
   *
   * Excludes invoices belonging to REJECTED admissions: the admission-fee
   * invoice is billed at submission time while the admission still sits
   * PENDING (see student.service.ts:admitStudent), so it's meant to keep
   * showing here until reviewed - but once a Muhtamim rejects it, the
   * admission is cancelled and that fee is no longer collectible, so it
   * must stop showing as outstanding. */
  async findOverdueSummary(madrasaId: number, scope: DashboardScope): Promise<OverdueFeesSummary> {
    // Aggregate every qualifying invoice in PostgreSQL, returning only the
    // largest student balances. Totals are calculated BEFORE limiting the list.
    const [row] = await prisma.$queryRaw<
      {
        count: bigint;
        studentCount: bigint;
        totalDue: number;
        list: (Omit<OverdueFeesSummary["list"][number], "oldestDueDate"> & {
          oldestDueDate: string;
        })[];
      }[]
    >`
      WITH overdue AS (
        SELECT i.student_id, s.name_bn,
          COUNT(*) AS invoice_count, MIN(i.due_date) AS oldest_due_date,
          SUM(i.amount - i.paid_amount - COALESCE(i.waived_amount, 0)) AS remaining
        FROM invoices i JOIN students s ON s.id = i.student_id
        WHERE i.madrasa_id = ${madrasaId}
          AND i.due_date <= ${endOfTodayUTC()}
          AND i.status IN ('UNPAID', 'PARTIALLY_PAID')
          AND s.admission_status <> 'REJECTED'
          AND ${
            scope.mode === "all"
              ? Prisma.sql`TRUE`
              : Prisma.sql`COALESCE(
            (SELECT fs.session_id FROM fee_structures fs WHERE fs.id = i.fee_structure_id AND fs.madrasa_id = ${madrasaId}),
            s.session_id
          ) = ANY(${scope.selected.map((s) => s.id)}::int[])`
          }
        GROUP BY i.student_id, s.name_bn
      )
      SELECT COALESCE(SUM(invoice_count), 0)::bigint AS count,
        COUNT(*) AS "studentCount", COALESCE(SUM(remaining), 0) AS "totalDue",
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'studentId', student_id, 'studentName', name_bn,
            'invoiceCount', invoice_count, 'oldestDueDate', oldest_due_date,
            'remaining', remaining
          ) ORDER BY remaining DESC, oldest_due_date, student_id)
          FROM (SELECT * FROM overdue ORDER BY remaining DESC, oldest_due_date, student_id
            LIMIT ${DASHBOARD_OVERDUE_FEES_LIST_LIMIT}) top_due
        ), '[]'::jsonb) AS list
      FROM overdue
    `;
    return {
      count: Number(row?.count || 0),
      studentCount: Number(row?.studentCount || 0),
      totalDue: Number(row?.totalDue || 0),
      list: (row?.list || []).map((item) => ({
        ...item,
        oldestDueDate: new Date(item.oldestDueDate),
      })),
    };
  }

  // `periodExpr` is server-built (buildPeriodExpr, a fixed 3-branch
  // ternary), never user input, so it is safe to interpolate directly —
  // madrasaId stays parameterized. Same discipline as account.repository.ts.
  findIncomeExpenseTrend(
    madrasaId: number,
    periodExpr: string,
    limit: number,
    scope: DashboardScope,
  ) {
    const period = Prisma.raw(periodExpr);
    return prisma.$queryRaw<IncomeExpenseTrendRow[]>`
      SELECT ${period} AS period,
        SUM(CASE WHEN type='income' THEN amount ELSE 0 END) AS total_income,
        SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS total_expense
       FROM accounts WHERE madrasa_id = ${madrasaId} AND deleted_at IS NULL
         AND ${sessionDateSql(scope, Prisma.sql`COALESCE(entry_date, CAST(created_at AS DATE))`)}
       GROUP BY ${period} ORDER BY period DESC LIMIT ${limit}
    `;
  }

  findAttendanceRateTrend(
    madrasaId: number,
    periodExpr: string,
    limit: number,
    scope: DashboardScope,
  ) {
    const period = Prisma.raw(periodExpr);
    return prisma.$queryRaw<AttendanceTrendRow[]>`
      SELECT ${period} AS period,
        COUNT(*) FILTER (WHERE status IN ('PRESENT','LATE')) AS present,
        COUNT(*) AS total
       FROM attendances WHERE madrasa_id = ${madrasaId} AND attendee_type = 'STUDENT'
         AND ${sessionDateSql(scope, Prisma.sql`date`)}
         AND ${
           scope.mode === "all"
             ? Prisma.sql`TRUE`
             : Prisma.sql`attendee_id IN (
           SELECT id FROM students WHERE madrasa_id = ${madrasaId}
             AND session_id = ANY(${scope.selected.map((s) => s.id)}::int[])
         )`
         }
       GROUP BY ${period} ORDER BY period DESC LIMIT ${limit}
    `;
  }

  /** Global (not tenant-scoped) "গুরুত্বপূর্ণ লিংক" list managed by Super
   * Admin - same list shown on every madrasa's Dashboard. */
  findActiveImportantLinks(): Promise<ImportantLinkRow[]> {
    return prisma.importantLink.findMany({
      where: { isActive: true },
      select: { id: true, label: true, subLabel: true, url: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
  }

  // Active exams only - dormant (demo / not yet started) exams keep their
  // routines but aren't really "upcoming". Same-day slots follow start time,
  // then শ্রেণি order, so the list reads like the routine. Joined in one query
  // to avoid a round trip per relation.
  findUpcomingExams(madrasaId: number, scope: DashboardScope): Promise<UpcomingExamRow[]> {
    const day = (value: Date) => Prisma.sql`${value.toISOString().slice(0, 10)}::date`;
    const sessionFilter =
      scope.mode === "all"
        ? Prisma.sql`TRUE`
        : scope.selected.length
          ? Prisma.sql`(${Prisma.join(
              scope.selected.map(
                (session) => Prisma.sql`(
                  r.exam_date BETWEEN ${day(session.startDate)} AND ${day(session.endDate)}
                  AND ${
                    session.divisionIds.length
                      ? Prisma.sql`c.division_id IN (${Prisma.join(session.divisionIds)})`
                      : Prisma.sql`TRUE`
                  }
                )`,
              ),
              " OR ",
            )})`
          : Prisma.sql`FALSE`;
    return prisma.$queryRaw<UpcomingExamRow[]>`
      SELECT r.id, e.name AS "examName",
        COALESCE(NULLIF(mc.name_bn, ''), NULLIF(c.name_bn, ''), c.name, '') AS "className",
        r.subject, r.exam_date AS "examDate",
        r.start_time AS "startTime", r.end_time AS "endTime"
      FROM exam_routines r
      JOIN exams e ON e.id = r.exam_id AND e.deleted_at IS NULL AND e.is_active
      JOIN classes c ON c.id = r.class_id
      LEFT JOIN madrasa_classes mc ON mc.madrasa_id = ${madrasaId} AND mc.class_id = c.id
      WHERE r.madrasa_id = ${madrasaId}
        AND r.exam_date >= ${day(startOfTodayUTC())}
        AND ${sessionFilter}
      ORDER BY r.exam_date, r.start_time, c.sort_order, r.id
      LIMIT ${DASHBOARD_UPCOMING_EXAMS_LIMIT}
    `;
  }
}

export const dashboardRepository = new DashboardRepository();
