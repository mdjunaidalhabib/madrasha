/** রশিদ নং = প্রথম পেমেন্টের id থেকে (FR-000123) - পরে খুঁজে মেলানো যায়। */
export const feeReceiptNo = (paymentIds: number[]) =>
  paymentIds.length ? `FR-${String(Math.min(...paymentIds)).padStart(6, "0")}` : "-";

/** "YYYY-MM" -> "জানুয়ারি ২০২৬" (প্রিন্ট-ভাষার মাসের নাম দিয়ে)। */
export const feeMonthLabel = (month: string | null | undefined, months: string[]) => {
  if (!month) return "";
  const [y, m] = month.split("-");
  const name = months[Number(m) - 1];
  return name && y ? `${name} ${y}` : month;
};
