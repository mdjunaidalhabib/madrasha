export type SessionLite = { id: number; name: string; startDate: Date; endDate: Date };

/** Which session an invoice belongs to: its fee structure's session, or -
 * for an ad-hoc invoice with no structure - the session whose dates contain
 * its due date (the student's own session first when several overlap). */
export const resolveInvoiceSessionId = (
  inv: { feeStructure: { sessionId: number } | null; dueDate: Date },
  sessions: SessionLite[],
  preferSessionId?: number,
): number | null => {
  if (inv.feeStructure?.sessionId) return inv.feeStructure.sessionId;
  const due = new Date(inv.dueDate).getTime();
  const matches = sessions.filter((s) => s.startDate.getTime() <= due && due <= s.endDate.getTime());
  if (!matches.length) return null;
  return (matches.find((s) => s.id === preferSessionId) ?? matches[0]).id;
};
