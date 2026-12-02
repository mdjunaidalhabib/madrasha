import { create } from "zustand";
import { noticeApi, type NoticeDto } from "../services/noticeApi";

/** নোটিশ বোর্ডের প্যাড ডিজাইন - "plain" = আগের সাধারণ নোটিশ (ব্র্যান্ড হেডারসহ), বাকি দুইটা মাদরাসা প্যাড। */
export type NoticePadDesign = "plain" | "pad-classic" | "pad-banner";

const PAD_STORAGE_KEY = "notice-board-pad-design";
const PAD_DESIGNS: NoticePadDesign[] = ["plain", "pad-classic", "pad-banner"];

const readSavedPadDesign = (): NoticePadDesign => {
  try {
    const saved = window.localStorage.getItem(PAD_STORAGE_KEY) as NoticePadDesign | null;
    return saved && PAD_DESIGNS.includes(saved) ? saved : "plain";
  } catch {
    return "plain";
  }
};

type State = {
  /** null = এখনো লোড হয়নি। */
  notices: NoticeDto[] | null;
  selectedId: number | null;
  setSelectedId: (id: number | null) => void;
  /** বাছাই করা প্যাড ডিজাইন - পরের বার খুললেও মনে থাকে (localStorage)। */
  padDesign: NoticePadDesign;
  setPadDesign: (design: NoticePadDesign) => void;
  load: () => Promise<void>;
};

/**
 * "নোটিশ বোর্ড" রিপোর্টের নোটিশ-তালিকা, বাছাই করা নোটিশ ও প্যাড ডিজাইন। বাছাইয়ের ড্রপডাউন থাকে
 * রিপোর্টের উপরের ফিল্টার বারে (ReportFilterBar), আর নোটিশ দেখায় NoticeBoardReportView - মাঝে
 * PaginatedReportPreview থাকায় props না দিয়ে selectedTemplateOverrideStore-এর মতোই স্টোরে রাখা হয়েছে।
 * প্রতিবার রিপোর্ট খুললে নতুন তালিকা আনে, কারণ নোটিশ পেজে তৈরি/এডিট/ডিলিট চলতেই থাকে।
 */
export const useNoticeBoardReportStore = create<State>((set, get) => ({
  notices: null,
  selectedId: null,
  setSelectedId: (id) => set({ selectedId: id }),
  padDesign: readSavedPadDesign(),
  setPadDesign: (design) => {
    try {
      window.localStorage.setItem(PAD_STORAGE_KEY, design);
    } catch {
      /* স্টোরেজ বন্ধ থাকলেও এই সেশনে ডিজাইন কাজ করবে */
    }
    set({ padDesign: design });
  },
  load: async () => {
    try {
      const res = await noticeApi.list();
      const list = res.data?.data || [];
      const current = get().selectedId;
      set({
        notices: list,
        selectedId: list.some((n) => n.id === current) ? current : (list[0]?.id ?? null),
      });
    } catch {
      set({ notices: [], selectedId: null });
    }
  },
}));
