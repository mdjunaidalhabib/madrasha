import ReportShell, { ReportMenuItem } from "./ReportShell";
import { useLocalizedReports, type ReportBuilder } from "./useLocalizedReports";

const buildReports: ReportBuilder = (t, col): ReportMenuItem[] => [
  {
    key: "teacher-list",
    ...t.r["teacher-list"],
    endpoint: "/reports/teacher/list",
    printable: "teacher-list",
    requiresDivision: true,
    columns: [
      { header: col.regNoFull, key: "registration_no" },
      { header: col.teacher, key: "teacher_name" },
      { header: col.designation, key: "designation" },
      { header: col.division, key: "division_name" },
      { header: col.department, key: "department" },
      { header: col.qualification, key: "qualification" },
      { header: col.mobile, key: "phone" },
      { header: col.email, key: "email" },
      { header: col.joining, key: "joining_date" },
    ],
  },
  {
    key: "teacher-phones",
    ...t.r["teacher-phones"],
    endpoint: "/reports/teacher/phones",
    printable: "teacher-phone-list",
    requiresDivision: true,
    columns: [
      { header: col.regNoFull, key: "registration_no" },
      { header: col.teacher, key: "teacher_name" },
      { header: col.designation, key: "designation" },
      { header: col.division, key: "division_name" },
      { header: col.mobile, key: "phone" },
      { header: col.emergencyMobile, key: "parent_phone" },
    ],
  },
  // আইডি কার্ড - শিক্ষার্থীর কার্ডের একই ডিজাইন/সেটিং/পিছনের পাতা, শুধু লেবেল পদবি/বিভাগ/আইডি নং;
  // প্রতিটি কার্ডে QR হাজিরা স্টেশনের সাইন করা QR (backend attendance_qr)।
  {
    key: "teacher-id-cards",
    ...t.r["teacher-id-cards"],
    endpoint: "/reports/teacher/id-cards",
    printable: "id-card",
    documentType: "ID_CARD",
    idCardPerson: "TEACHER",
    columns: [
      { header: col.regNoFull, key: "registration_no" },
      { header: col.teacher, key: "name" },
      { header: col.designation, key: "designation" },
      { header: col.division, key: "division_name" },
      { header: col.mobile, key: "phone" },
    ],
  },
  {
    key: "staff-id-cards",
    ...t.r["staff-id-cards"],
    endpoint: "/reports/staff/id-cards",
    printable: "id-card",
    documentType: "ID_CARD",
    idCardPerson: "STAFF",
    columns: [
      { header: col.regNoFull, key: "registration_no" },
      { header: col.name, key: "name" },
      { header: col.designation, key: "designation" },
      { header: col.department, key: "department" },
      { header: col.mobile, key: "phone" },
    ],
  },
];

const TeacherReportPage = ({ printMode }: { printMode?: boolean }) => {
  const { reports, printReports } = useLocalizedReports(buildReports);
  return (
    <ReportShell
      reports={reports}
      printReports={printReports}
      reportsPageKey="teacher"
      printMode={printMode}
    />
  );
};

export default TeacherReportPage;
