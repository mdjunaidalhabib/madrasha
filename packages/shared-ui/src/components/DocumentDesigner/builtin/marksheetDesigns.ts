import type { BuiltinDesign } from "./types";

/**
 * মার্কশিটের রেডিমেড ডিজাইন। অন্য ডকুমেন্টের মতো স্থির লেয়ার নয় - বিষয়ের সংখ্যা
 * শিক্ষার্থীভেদে বদলায়, তাই এটি admin অ্যাপের `TranscriptMarksheet` কম্পোনেন্ট দিয়ে আঁকা হয়
 * (MarksheetList এই id দেখে সেটা বেছে নেয়)। এখানে শুধু ড্রপডাউনে নাম/বিবরণ দেখানোর এন্ট্রি।
 */
export const TRANSCRIPT_MARKSHEET_ID = -401;

/**
 * আগের সাদামাটা মার্কশিট (শিরোনাম, তথ্য-গ্রিড, বিষয়ের টেবিল, স্বাক্ষর) - MarksheetList-এর
 * নিজস্ব JSX দিয়ে আঁকা, ব্র্যান্ড হেডার/প্যাড ও সাধারণ মার্জিনসহ। "মডার্ন" ডিফল্ট হওয়ার পর
 * এটা রেডিমেড তালিকা থেকে বেছে নেওয়া যায়।
 */
export const PLAIN_MARKSHEET_ID = -402;

export const MARKSHEET_DESIGNS: BuiltinDesign[] = [
  {
    id: TRANSCRIPT_MARKSHEET_ID,
    key: "marksheet-academic-transcript",
    type: "MARKSHEET",
    name: "মডার্ন",
    description: "শিক্ষার্থীর পরিচিতি, বিষয়ভিত্তিক নম্বর, গ্রেড স্কেল ও স্বাক্ষরসহ পূর্ণপাতার মার্কশিট",
    isDefault: true,
    width: 794,
    height: 1123,
    background: { color: "#fdfcf6" },
    layers: [],
  },
  {
    id: PLAIN_MARKSHEET_ID,
    key: "marksheet-plain",
    type: "MARKSHEET",
    name: "সাধারণ",
    description: "শিরোনাম, তথ্য, বিষয়ভিত্তিক নম্বরের টেবিল ও স্বাক্ষরসহ সাদামাটা মার্কশিট (প্যাড/হেডারসহ)",
    width: 794,
    height: 1123,
    background: { color: "#ffffff" },
    layers: [],
  },
];
