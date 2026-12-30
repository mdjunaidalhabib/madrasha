import api, { cachedGet } from "./api";

/** আইডি কার্ডের পিছনের পাতার তথ্য। তারিখ ISO "YYYY-MM-DD"। */
export type IdCardBackSettings = {
  issue_date: string | null;
  expiry_date: string | null;
  /** পিছনের পাতায় প্রতিষ্ঠান প্রধানের স্বাক্ষর দেখাবে কি না - ছবি ও পদবি ব্র্যান্ডিং সেটিং থেকে আসে। */
  show_signature: boolean;
  lost_return_text: string | null;
  /** ডিফল্ট পিছনের ডিজাইনের id (বিল্ট-ইন, ঋণাত্মক); null = "সাধারণ পিছন"। */
  default_design_id: number | null;
  /** শিক্ষাবর্ষগুলোর শেষ তারিখ (শুধু পড়ার) - মেয়াদ না দিলে এখান থেকে ডিফল্ট হয় (দেখুন idCardDates)। */
  sessions?: IdCardSession[];
};

export type IdCardSession = {
  name: string;
  end_date: string;
  is_active: boolean;
  /** ফাঁকা = সকল বিভাগ। */
  division_ids: number[];
};

export const EMPTY_ID_CARD_BACK: IdCardBackSettings = {
  issue_date: null,
  expiry_date: null,
  show_signature: true,
  lost_return_text: null,
  default_design_id: null,
};

export async function getIdCardBack(): Promise<IdCardBackSettings> {
  const res = await cachedGet("/settings/id-card-back");
  return { ...EMPTY_ID_CARD_BACK, ...(res.data?.data || {}) };
}

export async function saveIdCardBack({ sessions: _sessions, ...payload }: Partial<IdCardBackSettings>) {
  const res = await api.put("/settings/id-card-back", payload);
  return res.data;
}
