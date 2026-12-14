import { CalendarClock, Cpu, Link2, CreditCard, Settings2, Fingerprint } from "lucide-react";
import { defineText, useText } from "@madrasha/shared-ui/src/i18n";
import AttendanceHubLayout from "../attendance/AttendanceHubLayout";

/** "ডিভাইস উপস্থিতি" hub - the five K40 pages (see AttendanceHubLayout). */
const deviceHubText = defineText({
  bn: {
    title: "ডিভাইস উপস্থিতি",
    menu: "ডিভাইস মেনু",
    today: "আজকের উপস্থিতি",
    devices: "ডিভাইস সমূহ",
    mapping: "ইউজার ম্যাপিং",
    cards: "কার্ড এনরোলমেন্ট",
    settings: "ডিভাইস সেটিংস",
  },
  en: {
    title: "Device Attendance",
    menu: "Device menu",
    today: "Today's Attendance",
    devices: "Devices",
    mapping: "User Mapping",
    cards: "Card Enrollment",
    settings: "Device Settings",
  },
});

const VIEW = ["attendance_device.view", "attendance_device.manage"];
const MANAGE = ["attendance_device.manage"];

export default function DeviceAttendanceLayout() {
  const t = useText(deviceHubText);
  return (
    <AttendanceHubLayout
      title={t.title}
      menuTitle={t.menu}
      icon={Fingerprint}
      items={[
        { path: "attendance/device-today", label: t.today, icon: CalendarClock, permission: VIEW },
        { path: "attendance/devices", label: t.devices, icon: Cpu, permission: VIEW },
        { path: "attendance/device-mapping", label: t.mapping, icon: Link2, permission: MANAGE },
        { path: "attendance/device-cards", label: t.cards, icon: CreditCard, permission: MANAGE },
        { path: "attendance/device-settings", label: t.settings, icon: Settings2, permission: MANAGE },
      ]}
    />
  );
}
