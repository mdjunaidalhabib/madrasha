import type { BuiltinDesign } from "./types";

/**
 * মার্কশিটের রেডিমেড ডিজাইন। অন্য ডকুমেন্টের মতো স্থির লেয়ার নয় - বিষয়ের সংখ্যা
 * শিক্ষার্থীভেদে বদলায়, তাই এটি admin অ্যাপের `TranscriptMarksheet` কম্পোনেন্ট দিয়ে আঁকা হয়
 * (MarksheetList এই id দেখে সেটা বেছে নেয়)। এখানে শুধু ড্রপডাউনে নাম/বিবরণ দেখানোর এন্ট্রি।
 */
export const TRANSCRIPT_MARKSHEET_ID = -401;

export const MARKSHEET_DESIGNS: BuiltinDesign[] = [
  {
    id: TRANSCRIPT_MARKSHEET_ID,
    key: "marksheet-academic-transcript",
    type: "MARKSHEET",
    name: "একাডেমিক ট্রান্সক্রিপ্ট (সার্টিফিকেট ধাঁচ)",
    description: "নকশা-করা নীল বর্ডার, লোগো, তথ্য-টেবিল, গ্রেড স্কেল, QR ও স্বাক্ষরসহ পূর্ণ পাতার ট্রান্সক্রিপ্ট",
    width: 794,
    height: 1123,
    background: { color: "#fdfcf6" },
    layers: [],
  },
];
