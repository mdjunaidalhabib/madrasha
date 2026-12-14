import { QrCode, ScanLine } from "lucide-react";
import { defineText, useText } from "@madrasha/shared-ui/src/i18n";
import AttendanceHubLayout from "../attendance/AttendanceHubLayout";

/** "QR উপস্থিতি" hub (see AttendanceHubLayout). */
const qrHubText = defineText({
  bn: { title: "QR উপস্থিতি", menu: "QR মেনু", station: "QR স্ক্যান স্টেশন" },
  en: { title: "QR Attendance", menu: "QR menu", station: "QR Scan Station" },
});

export default function QrAttendanceLayout() {
  const t = useText(qrHubText);
  return (
    <AttendanceHubLayout
      title={t.title}
      menuTitle={t.menu}
      icon={QrCode}
      items={[
        { path: "attendance/qr-station", label: t.station, icon: ScanLine, permission: ["attendance_device.manage"] },
      ]}
    />
  );
}
