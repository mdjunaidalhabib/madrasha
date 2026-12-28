import type { BuiltinDesign } from "./types";

/**
 * ভর্তি ফরমের রেডিমেড ডিজাইন। মার্কশিটের মতো স্থির লেয়ার নয় - admin অ্যাপের
 * `AdmissionFormSheet` এই id দেখে থিম (রং, লেটারহেড, ঘরের ধরন) বেছে নেয়; থিমগুলো
 * admin-এর `admissionFormThemes.ts`-এ। এখানে শুধু ড্রপডাউনের নাম/বিবরণ।
 */
export const ADMISSION_FORM_BLUE_ID = -801;
export const ADMISSION_FORM_MONO_ID = -802;
// -803 = বাদ দেওয়া "সবুজ-সোনালি বর্ডার" - id-টা আবার ব্যবহার করবেন না।
export const ADMISSION_FORM_MODERN_ID = -804;
export const ADMISSION_FORM_TABLE_ID = -805;
export const ADMISSION_FORM_NAVY_ID = -806;

const design = (id: number, key: string, name: string, description: string, color: string): BuiltinDesign => ({
  id,
  key: `admission-form-${key}`,
  type: "ADMISSION_FORM",
  name,
  description,
  width: 794,
  height: 1123,
  background: { color },
  layers: [],
});

export const ADMISSION_FORM_DESIGNS: BuiltinDesign[] = [
  { ...design(ADMISSION_FORM_BLUE_ID, "blue", "নীল লেটারহেড", "নীল লেটারহেড ও হালকা নীল পাতার ফরম", "#d4e8f4"), isDefault: true },
  design(ADMISSION_FORM_MONO_ID, "mono", "সাদাকালো", "রঙিন ভরাট ছাড়া সাদা পাতার ফরম - কালি কম লাগে, ফটোকপিতেও পরিষ্কার", "#ffffff"),
  design(ADMISSION_FORM_MODERN_ID, "modern", "আধুনিক", "সাদা পাতায় টিল রঙের আধুনিক লেটারহেড ও পাশে দাগ দেওয়া অংশ", "#ffffff"),
  design(ADMISSION_FORM_TABLE_ID, "table", "ছক (টেবিল)", "প্রতিটি তথ্যের আলাদা ঘর - হাতে পূরণের জন্য সুবিধাজনক", "#ffffff"),
  design(ADMISSION_FORM_NAVY_ID, "navy", "নেভি ক্লাসিক", "বাঁকানো নেভি লেটারহেড, সোনালি রেখা ও হালকা পাতা", "#f7f9fc"),
];
