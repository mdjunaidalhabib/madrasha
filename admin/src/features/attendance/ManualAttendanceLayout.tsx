import { ClipboardCheck, PenLine } from "lucide-react";
import { defineText, useText } from "@madrasha/shared-ui/src/i18n";
import AttendanceHubLayout from "./AttendanceHubLayout";

/** "ম্যানুয়াল উপস্থিতি" hub (see AttendanceHubLayout). */
const manualHubText = defineText({
  bn: { title: "ম্যানুয়াল উপস্থিতি", menu: "ম্যানুয়াল মেনু", mark: "উপস্থিতি নিন" },
  en: { title: "Manual Attendance", menu: "Manual menu", mark: "Take Attendance" },
});

export default function ManualAttendanceLayout() {
  const t = useText(manualHubText);
  return (
    <AttendanceHubLayout
      title={t.title}
      menuTitle={t.menu}
      icon={PenLine}
      items={[{ path: "attendance/mark", label: t.mark, icon: ClipboardCheck }]}
    />
  );
}
