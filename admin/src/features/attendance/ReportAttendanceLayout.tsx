import { BarChart3, CalendarDays, CalendarRange } from "lucide-react";
import { defineText, useText } from "@madrasha/shared-ui/src/i18n";
import AttendanceHubLayout from "./AttendanceHubLayout";

/** "উপস্থিতি রিপোর্ট" hub - daily overview (old ড্যাশবোর্ড) first, then the monthly report. */
const reportHubText = defineText({
  bn: { title: "উপস্থিতি রিপোর্ট", menu: "রিপোর্ট মেনু", daily: "দৈনিক অবস্থা", monthly: "মাসিক রিপোর্ট" },
  en: { title: "Attendance Report", menu: "Report menu", daily: "Daily Overview", monthly: "Monthly Report" },
});

export default function ReportAttendanceLayout() {
  const t = useText(reportHubText);
  return (
    <AttendanceHubLayout
      title={t.title}
      menuTitle={t.menu}
      icon={BarChart3}
      items={[
        { path: "attendance/dashboard", label: t.daily, icon: CalendarDays, permission: ["attendance.read"] },
        { path: "attendance/report", label: t.monthly, icon: CalendarRange },
      ]}
    />
  );
}
