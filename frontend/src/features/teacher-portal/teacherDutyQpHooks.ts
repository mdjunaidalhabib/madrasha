import { formatDate, formatDateTime, useLang, useText, type Lang } from "@madrasha/shared-ui/src/i18n";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import teacherPortalApi, { unwrap } from "../../services/teacherPortalApi";
import { teacherPortalText } from "./teacherPortal.text";
import { teacherDutyQpText } from "./teacherDutyQp.text";
import { parseIsoDay, type Duty } from "./teacherDutyQp.types";

/** Bangla/English date with weekday, e.g. "২৫ ডিসেম্বর ২০২৬, বৃহস্পতিবার". */
export function useDutyDateLabel() {
  const lang = useLang();
  const t = useText(teacherPortalText);
  return (iso: string) => {
    const d = parseIsoDay(iso);
    return `${formatDate(d, lang, { day: "numeric", month: "long", year: "numeric" })}, ${t.weekdays[d.getDay()] || ""}`;
  };
}

export const roomLabel = (duty: Pick<Duty, "room" | "roomNo">) => duty.room?.name || duty.room?.code || duty.roomNo || "";

export const formatDeadline = (deadline: string, lang: Lang) =>
  formatDateTime(deadline, lang, { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });

/** Confirms an ASSIGNED duty after a dialog, then hands back the new row. */
export function useConfirmDuty(onDone: (row: Duty) => void) {
  const t = useText(teacherDutyQpText).duty;
  const confirm = useConfirmStore((s) => s.show);
  const toast = useToastStore();
  return (duty: Duty) =>
    confirm({
      title: t.confirmTitle,
      message: t.confirmMessage,
      confirmText: t.confirm,
      onConfirm: async () => {
        const res = await teacherPortalApi.post(`/teacher-portal/duties/${duty.id}/confirm`);
        const row = unwrap<Partial<Duty> | null>(res);
        onDone({ ...duty, ...(row || {}), status: row?.status || "CONFIRMED" });
        toast.push("success", t.confirmed);
      },
    });
}
