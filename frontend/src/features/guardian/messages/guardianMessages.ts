import { create } from "zustand";
import { defineText } from "@madrasha/shared-ui/src/i18n";
import guardianApi from "../../../services/guardianApi";

export interface GuardianMessage {
  id: number;
  teacherName: string | null;
  teacherPhoto: string | null;
  className: string | null;
  title: string | null;
  body: string;
  createdAt: string;
  readAt: string | null;
  studentId: number;
  studentName: string | null;
}

export interface GuardianMessageList {
  items: GuardianMessage[];
  unread: number;
}

const body = <T,>(res: { data?: unknown }): T => {
  const data = res?.data as { data?: T } | T | undefined;
  return (data && typeof data === "object" && "data" in (data as object) ? (data as { data: T }).data : data) as T;
};

/** Unread count shared by the layout badge, the dashboard tile and the inbox. */
export const useGuardianUnread = create<{ unread: number | null; set: (n: number) => void }>()((set) => ({
  unread: null,
  set: (n) => set({ unread: Math.max(0, n) }),
}));

export async function fetchGuardianMessages(studentId?: number | null): Promise<GuardianMessageList> {
  const res = await guardianApi.get("/guardian/messages", {
    params: studentId ? { student_id: studentId } : undefined,
    silent: true,
  });
  const data = body<GuardianMessageList | GuardianMessage[]>(res);
  const list: GuardianMessageList = Array.isArray(data)
    ? { items: data, unread: data.filter((m) => !m.readAt).length }
    : { items: data?.items || [], unread: Number(data?.unread || 0) };
  // The all-children count is the badge; a per-child list only refreshes it when unfiltered.
  if (!studentId) useGuardianUnread.getState().set(list.unread);
  return list;
}

/** Badge refresh (all children). Failures keep the badge hidden. */
export const refreshGuardianUnread = () => fetchGuardianMessages().catch(() => undefined);

export async function markGuardianMessageRead(id: number) {
  await guardianApi.post(`/guardian/messages/${id}/read`, undefined, { silent: true });
}

export const guardianMessagesText = defineText({
  bn: {
    title: "শিক্ষকের বার্তা",
    subtitle: "সন্তানের শিক্ষকরা আপনাকে যে বার্তা পাঠিয়েছেন",
    empty: "কোনো বার্তা নেই",
    emptyHint: "শিক্ষক বার্তা পাঠালে এখানে দেখাবে",
    loadError: "বার্তা আনা যায়নি।",
    retry: "আবার চেষ্টা করুন",
    thisChild: "এই সন্তান",
    allChildren: "সব সন্তান",
    unread: "নতুন",
    unreadCount: (n: string) => `${n}টি নতুন বার্তা`,
    noUnread: "সব বার্তা পড়া হয়েছে",
    teacher: "শিক্ষক",
    tile: "শিক্ষকের বার্তা",
    showMore: "বিস্তারিত",
    showLess: "সংক্ষেপ",
  },
  en: {
    title: "Teacher messages",
    subtitle: "Messages your child's teachers sent you",
    empty: "No messages",
    emptyHint: "Messages from teachers appear here",
    loadError: "Could not load the messages.",
    retry: "Try again",
    thisChild: "This child",
    allChildren: "All children",
    unread: "New",
    unreadCount: (n) => `${n} new message(s)`,
    noUnread: "All messages read",
    teacher: "Teacher",
    tile: "Teacher messages",
    showMore: "More",
    showLess: "Less",
  },
});
