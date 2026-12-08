/**
 * সাধারণ বনাম নির্দিষ্ট শ্রেণির ফি.
 *
 * A FeeStructure with classId null applies to every class ("সাধারণ"); one
 * with a classId applies to that class only. When both exist for the same
 * fee (same name + ফি ধরণ + exam, within one session - e.g. ভর্তি ফি ১০০০ for
 * everyone, ১৫০০ for হিফজ), the class-specific one REPLACES the general one
 * for that class - a student is never billed both. Classes without their
 * own row keep getting the general amount.
 *
 * The key includes the name, not just the ফি ধরণ, because seeded fees can
 * share a ধরণ (e.g. two different "অন্যান্য" fees) and must stay separate.
 *
 * Only ACTIVE rows bill or replace: switching a class-specific fee off makes
 * that class fall back to the general fee. Inactive rows still count as
 * siblings for the "already billed this slot" guard (see siblingIds).
 */
export type OverridableStructure = {
  id: number;
  classId: number | null;
  name: string;
  feeType: string;
  examId?: number | null;
  isActive: boolean;
};

export const feeOverrideKey = (s: { name: string; feeType: string; examId?: number | null }) =>
  `${s.name}|${s.feeType}|${s.examId ?? ""}`;

/** Of the rows that could apply to one class (its own + general, active or
 * not), returns the ones that bill: active general rows not replaced by an
 * active class-specific row of the same key, plus active class-specific rows.
 *
 * Each returned row carries `siblingIds` - every OTHER row of its key. Invoice
 * generation skips a student already billed by any sibling for the same
 * month/one-time slot, so changing which row applies (adding a class fee
 * after the general one was billed, or switching a class fee off again)
 * never bills an already-billed period twice. */
export function pickMostSpecificStructures<T extends OverridableStructure>(
  rows: T[],
): Array<T & { siblingIds: number[] }> {
  const idsByKey = new Map<string, number[]>();
  const activeSpecificKeys = new Set<string>();
  for (const row of rows) {
    const key = feeOverrideKey(row);
    idsByKey.set(key, [...(idsByKey.get(key) ?? []), row.id]);
    if (row.isActive && row.classId != null) activeSpecificKeys.add(key);
  }

  const result: Array<T & { siblingIds: number[] }> = [];
  for (const row of rows) {
    if (!row.isActive) continue;
    const key = feeOverrideKey(row);
    if (row.classId == null && activeSpecificKeys.has(key)) continue; // replaced by this class's own fee
    result.push({ ...row, siblingIds: (idsByKey.get(key) ?? []).filter((id) => id !== row.id) });
  }
  return result;
}

export type SyncableInvoice = {
  id: number;
  studentId: number;
  feeStructureId: number | null;
  month: string | null;
  waivedAmount: number;
};

/** Plans a syncUnpaidInvoices run: what each unpaid invoice of one fee
 * should become once `target` is the row that applies (null or ৳0 = no fee
 * applies any more → the invoices are removed).
 *
 * One invoice per student per slot (month, or the one-time slot) survives:
 * the target's own invoice if there is one, otherwise the first found,
 * re-pointed to the target. Extra ones for the same slot were duplicates
 * and are removed. A standing discount (waivedAmount) is kept, capped at
 * the new amount. */
export function planInvoiceSync(
  invoices: SyncableInvoice[],
  target: { id: number; name: string; amount: number } | null,
) {
  if (!target || target.amount <= 0) return { updates: [], deleteIds: invoices.map((i) => i.id) };

  const slot = (i: SyncableInvoice) => `${i.studentId}|${i.month ?? ""}`;
  const keeperBySlot = new Map<string, SyncableInvoice>();
  for (const inv of invoices) {
    const current = keeperBySlot.get(slot(inv));
    if (!current || (inv.feeStructureId === target.id && current.feeStructureId !== target.id)) {
      keeperBySlot.set(slot(inv), inv);
    }
  }

  const updates: Array<{
    id: number;
    data: { feeStructureId: number; title: string; amount: number; waivedAmount: number };
  }> = [];
  const deleteIds: number[] = [];
  for (const inv of invoices) {
    if (keeperBySlot.get(slot(inv)) !== inv) {
      deleteIds.push(inv.id);
      continue;
    }
    updates.push({
      id: inv.id,
      data: {
        feeStructureId: target.id,
        title: target.name,
        amount: target.amount,
        waivedAmount: Math.min(inv.waivedAmount, target.amount),
      },
    });
  }
  return { updates, deleteIds };
}
