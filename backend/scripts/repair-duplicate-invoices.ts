/**
 * এককালীন মেরামত: ফি ডিলিট করে আবার যোগ করায় তৈরি হওয়া ডাবল ইনভয়েস.
 *
 * For one madrasa (exam-linked fees are never touched):
 *  1. one fee billed more than once to a student for the same session slot →
 *     keeps one invoice, removes the extra ones;
 *  2. an invoice that lost its fee row (feeStructureId NULL) → linked again,
 *     so the same fee is never billed on top of it;
 *  3. untouched invoices of a switched-off পরীক্ষার ফি ধরণ → removed.
 * Only UNPAID invoices with no payment, no মওকুফ and no carry-forward are ever
 * removed. Two touched invoices of one slot are both kept and reported.
 *
 *   npx ts-node --transpile-only scripts/repair-duplicate-invoices.ts --madrasa=6           (shows the plan only)
 *   npx ts-node --transpile-only scripts/repair-duplicate-invoices.ts --madrasa=6 --apply --backup=<file.json>
 */
import "dotenv/config";
import { existsSync, writeFileSync } from "fs";
import { prisma } from "../src/shared/database/prisma";
import { EXAM_FEE_CATEGORY_NAME, systemKeyOfGenericName } from "../src/modules/fee/fee.constants";
import { pickMostSpecificStructures } from "../src/modules/fee/fee-override.util";

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

async function main() {
  const madrasaId = Number(arg("madrasa"));
  const apply = process.argv.includes("--apply");
  const backup = arg("backup");
  if (!Number.isInteger(madrasaId) || madrasaId <= 0) throw new Error("--madrasa=<id> is required");
  if (apply && !backup) throw new Error("--apply needs --backup=<file.json>");
  if (apply && existsSync(backup!)) throw new Error(`${backup} already exists`);

  const [structures, categories, sessions, invoices] = await Promise.all([
    prisma.feeStructure.findMany({
      where: { madrasaId },
      select: { id: true, classId: true, divisionId: true, name: true, feeType: true, examId: true, isActive: true, amount: true, sessionId: true },
    }),
    prisma.feeCategory.findMany({ where: { madrasaId }, select: { name: true, systemKey: true, isActive: true } }),
    prisma.session.findMany({ where: { madrasaId }, select: { id: true, startDate: true, endDate: true } }),
    prisma.invoice.findMany({
      where: { madrasaId },
      orderBy: { id: "asc" },
      include: {
        _count: { select: { payments: true } },
        student: { select: { nameBn: true, classId: true, sessionId: true, classRef: { select: { divisionId: true } } } },
      },
    }),
  ]);
  type Inv = (typeof invoices)[number];
  const byId = new Map(structures.map((s) => [s.id, s]));
  const sessionById = new Map(sessions.map((s) => [s.id, s]));

  const untouched = (i: Inv) =>
    i.status === "UNPAID" && Number(i.paidAmount) === 0 && Number(i.waivedAmount) === 0 && !i._count.payments && i.carryForwardId == null;
  /** The fee's name today (an old invoice may still carry the generic one). */
  const currentName = (title: string) => {
    if (categories.some((c) => c.name === title)) return title;
    const key = systemKeyOfGenericName(title);
    return (key && categories.find((c) => c.systemKey === key)?.name) || title;
  };
  const sameFee = (sessionId: number, name: string) =>
    structures.filter((s) => s.sessionId === sessionId && s.examId == null && s.name === name);

  const remove = new Map<number, Inv>();
  const relink = new Map<number, { inv: Inv; to: number }>();
  const show = (i: Inv) => `#${i.id} ${i.title} ৳${i.amount} ${i.status} (fee ${i.feeStructureId ?? "—"})`;

  // 3. switched-off পরীক্ষার ফি ধরণ
  const examTypeOff = categories.some((c) => c.name === EXAM_FEE_CATEGORY_NAME && !c.isActive);
  for (const i of invoices) {
    const s = i.feeStructureId != null ? byId.get(i.feeStructureId) : undefined;
    if (examTypeOff && s?.feeType === EXAM_FEE_CATEGORY_NAME && untouched(i)) {
      remove.set(i.id, i);
      console.log(`REMOVE (exam fee off) ${i.student.nameBn} [${i.studentId}]: ${show(i)}`);
    }
  }

  // 1 + 2. group by student + session + fee + month
  const slots = new Map<string, { sessionId: number; name: string; list: Inv[] }>();
  for (const i of invoices) {
    const s = i.feeStructureId != null ? byId.get(i.feeStructureId) : undefined;
    if (s ? s.examId != null || s.feeType === EXAM_FEE_CATEGORY_NAME : i.title === EXAM_FEE_CATEGORY_NAME) continue;
    const name = s ? s.name : currentName(i.title);
    let sessionId = s?.sessionId;
    // Billed in the same run as an invoice that still has its fee → same
    // session (an advance admission is due before its session starts).
    sessionId ??= invoices
      .filter((o) => o.studentId === i.studentId && Math.abs(o.createdAt.getTime() - i.createdAt.getTime()) < 5000)
      .map((o) => (o.feeStructureId != null ? byId.get(o.feeStructureId)?.sessionId : undefined))
      .find((id) => id != null);
    if (sessionId == null) {
      const own = sessionById.get(i.student.sessionId);
      const covers = (x: { startDate: Date; endDate: Date }) => i.dueDate >= x.startDate && i.dueDate <= x.endDate;
      // Due inside the student's session, or before it with no other session
      // it could belong to (advance admission).
      if (own && (covers(own) || (i.dueDate < own.startDate && !sessions.some(covers)))) sessionId = own.id;
    }
    if (sessionId == null) {
      console.log(`SKIP (session unknown) ${i.student.nameBn} [${i.studentId}]: ${show(i)}`);
      continue;
    }
    const key = `${i.studentId}|${sessionId}|${name}|${i.month ?? ""}`;
    const slot = slots.get(key) ?? { sessionId, name, list: [] };
    slot.list.push(i);
    slots.set(key, slot);
  }

  for (const { sessionId, name, list } of slots.values()) {
    const unlinked = list.some((i) => i.feeStructureId == null);
    if (list.length < 2 && !unlinked) continue;
    const { student } = list[0];
    const family = sameFee(sessionId, name);
    const applies = pickMostSpecificStructures(
      family.filter(
        (s) => s.classId === student.classId || (s.classId == null && (s.divisionId == null || s.divisionId === student.classRef.divisionId)),
      ),
    )[0];
    const target = applies ?? family.find((s) => s.classId == null) ?? family[0];

    const touched = list.filter((i) => !untouched(i));
    const keep = touched.length ? touched : [list.find((i) => applies && i.feeStructureId === applies.id) ?? list[0]];
    if (touched.length > 1) console.log(`CHECK BY HAND (more than one paid) ${student.nameBn} [${list[0].studentId}]: ${touched.map(show).join(", ")}`);
    for (const i of list) {
      if (keep.includes(i)) continue;
      remove.set(i.id, i);
      console.log(`REMOVE ${student.nameBn} [${i.studentId}]: ${show(i)}  ← keeps ${keep.map(show).join(", ")}`);
    }
    for (const i of keep) {
      if (i.feeStructureId != null) continue;
      if (!target) {
        console.log(`SKIP (no such fee now) ${student.nameBn} [${i.studentId}]: ${show(i)}`);
      } else {
        relink.set(i.id, { inv: i, to: target.id });
        console.log(`LINK ${student.nameBn} [${i.studentId}]: ${show(i)} → fee ${target.id}`);
      }
    }
  }

  const total = [...remove.values()].reduce((sum, i) => sum + Number(i.amount), 0);
  console.log(`\nmadrasa ${madrasaId}: remove ${remove.size} invoice(s) (৳${total}), link ${relink.size}`);
  if (!apply) return console.log("Plan only - nothing was changed.");

  writeFileSync(backup!, JSON.stringify({ madrasaId, removed: [...remove.values()], relinked: [...relink.values()].map((r) => ({ id: r.inv.id, to: r.to })) }, null, 2));
  await prisma.$transaction(
    async (tx) => {
      // "Still untouched" is checked again: a payment taken meanwhile aborts everything.
      const { count } = await tx.invoice.deleteMany({
        where: { id: { in: [...remove.keys()] }, madrasaId, status: "UNPAID", paidAmount: 0, waivedAmount: 0, carryForwardId: null, payments: { none: {} } },
      });
      if (count !== remove.size) throw new Error("An invoice changed meanwhile - nothing was changed, run again");
      for (const { inv, to } of relink.values()) {
        await tx.invoice.updateMany({ where: { id: inv.id, madrasaId, feeStructureId: null }, data: { feeStructureId: to } });
      }
    },
    { timeout: 60_000 },
  );
  console.log(`Done. Removed invoices are saved in ${backup}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
