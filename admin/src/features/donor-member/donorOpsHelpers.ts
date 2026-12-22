import type { DonorReceiptBook } from "./donorMember.types";

/** Server error text from an axios error (the interceptor already toasted it). */
export function apiErrorMessage(err: unknown): string {
  const data = (err as { response?: { data?: { message?: unknown } } })?.response?.data;
  return typeof data?.message === "string" ? data.message : "";
}

/** The backend refused a receipt-book leaf because the book belongs to another collector
 * (409 `errors: { code: "BOOK_OTHER_COLLECTOR", canForce }`) and accepts a retry with
 * `force: true` (manage permission only). */
export function needsForce(err: unknown): boolean {
  const data = (err as { response?: { data?: Record<string, unknown> } })?.response?.data ?? {};
  const details = (data.errors && typeof data.errors === "object" ? data.errors : {}) as Record<string, unknown>;
  const code = String(details.code ?? data.code ?? "");
  const canForce = details.canForce ?? data.canForce;
  return code === "BOOK_OTHER_COLLECTOR" && canForce !== false;
}

/** Best next leaf: the collector's own active book first, else any active book. */
export function suggestLeaf(books: DonorReceiptBook[], collectorId: number | null | undefined) {
  const active = books.filter((book) => book.status === "ACTIVE" && book.nextLeaf);
  const own = collectorId ? active.find((book) => book.collector?.id === collectorId) : undefined;
  const pick = own ?? (collectorId ? active.find((book) => !book.collector) : undefined) ?? active[0];
  return pick ? { leaf: pick.nextLeaf as number, bookNo: pick.bookNo, bookId: pick.id } : null;
}

export const leafInActiveBook = (books: DonorReceiptBook[], leaf: number) =>
  books.some((book) => book.status === "ACTIVE" && leaf >= book.startNo && leaf <= book.endNo);
