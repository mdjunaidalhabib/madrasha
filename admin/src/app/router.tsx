import { lazy, Suspense, type JSX } from "react";
import { Navigate, createBrowserRouter, useLocation, useParams } from "react-router-dom";

import DashboardLayout from "../layouts/DashboardLayout";
import AuthGuard from "../components/guards/AuthGuard";
import ModuleGuard from "../components/guards/ModuleGuard";
import PermissionGuard from "../components/guards/PermissionGuard";
import PageLoader from "@madrasha/shared-ui/src/components/ui/PageLoader";
import WebsiteSettingsSkeleton from "../features/admin/website-builder/WebsiteSettingsSkeleton";
import { SettingsLayoutSkeleton, SettingsRouteSkeleton } from "../components/settings/SettingsPageSkeleton";
import StudentProfileSkeleton from "../components/studentProfile/StudentProfileSkeleton";
import LoginPage from "../features/auth/LoginPage";
import { useIsWebsiteOnly } from "../store/authStore";
const ForgotPasswordPage = lazy(() => import("../features/auth/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("../features/auth/ResetPasswordPage"));

// All page-level components are lazy-loaded so that a visitor to any one
// route only downloads the JS for that route, instead of the entire app
// (every feature module) up front. Without this, every visitor — even one
// who never logs in — had to wait for the whole bundle before anything
// rendered.
const DashboardPage = lazy(() => import("../features/dashboard/DashboardPage"));
const WebsiteOnlyDashboard = lazy(() => import("../features/dashboard/WebsiteOnlyDashboard"));

// Website-only institutions get their own dashboard; the academic one (and its
// /dashboard + session API calls) is never mounted for them.
const DashboardEntry = () => {
  const websiteOnly = useIsWebsiteOnly();
  return websiteOnly ? withSuspense(<WebsiteOnlyDashboard />) : withSuspense(<DashboardPage />);
};
const HikmahItPage = lazy(() => import("../features/vendor/HikmahItPage"));
const StudentsDashboardPage = lazy(() => import("../features/students/StudentsDashboardPage"));
const StudentListPage = lazy(() => import("../features/students/StudentListPage"));
const StudentProfilePage = lazy(() => import("../features/students/StudentProfilePage"));
const StudentProfile360 = lazy(() => import("../features/students/StudentProfile360"));
const AdmissionPage = lazy(() => import("../features/students/AdmissionPage"));
const PendingAdmissionsPage = lazy(() => import("../features/students/PendingAdmissionsPage"));
const RejectedAdmissionsPage = lazy(() => import("../features/students/RejectedAdmissionsPage"));
const AttendanceMarkPage = lazy(() => import("../features/attendance/AttendanceMarkPage"));
const AttendanceDevicesPage = lazy(() => import("../features/attendance-device/AttendanceDevicesPage"));
const DeviceMappingPage = lazy(() => import("../features/attendance-device/DeviceMappingPage"));
const DeviceTodayPage = lazy(() => import("../features/attendance-device/DeviceTodayPage"));
const DeviceCardsPage = lazy(() => import("../features/attendance-device/DeviceCardsPage"));
const DeviceSettingsPage = lazy(() => import("../features/attendance-device/DeviceSettingsPage"));
const AttendanceReportPage = lazy(() => import("../features/attendance/AttendanceReportPage"));
const AttendancePolicyPage = lazy(() => import("../features/attendance/AttendancePolicyPage"));
const AttendanceDashboardPage = lazy(() => import("../features/attendance-analytics/AttendanceDashboardPage"));
const PayrollAttendancePage = lazy(() => import("../features/attendance-analytics/PayrollAttendancePage"));
const LeaveRequestsPage = lazy(() => import("../features/attendance-leave/LeaveRequestsPage"));
const SessionAttendancePage = lazy(() => import("../features/attendance-session/SessionAttendancePage"));
const StudentPromotionPage = lazy(() => import("../features/students/StudentPromotionPage"));
const StudentPhotoManagerPage = lazy(() => import("../features/students/StudentPhotoManagerPage"));
const StudentNamesManagerPage = lazy(() => import("../features/students/StudentNamesManagerPage"));
const SessionPage = lazy(() => import("../features/session/SessionPage"));
const ClassExamRoutinePage = lazy(() => import("../features/routine/ClassExamRoutinePage"));
const ExamRoomsPage = lazy(() => import("../features/exam-operations/ExamRoomsPage"));
const SeatPlanPage = lazy(() => import("../features/exam-operations/SeatPlanPage"));
const FeeDashboardPage = lazy(() => import("../features/fee/FeeDashboardPage"));
const FeeStructurePage = lazy(() => import("../features/fee/FeeStructurePage"));
const FeeCategorySettingsPage = lazy(() => import("../features/fee/FeeCategorySettingsPage"));
const FeeInvoicesPage = lazy(() => import("../features/fee/FeeInvoicesPage"));
const PendingAdmissionFeePage = lazy(() => import("../features/fee/PendingAdmissionFeePage"));
const OverdueFeesPage = lazy(() => import("../features/fee/OverdueFeesPage"));
const PayrollPage = lazy(() => import("../features/payroll/PayrollPage"));
const PaymentMethodSettingsPage = lazy(() => import("../features/fee/PaymentMethodSettingsPage"));
const RolesPermissionsPage = lazy(() => import("../features/roles/RolesPermissionsPage"));
const UsersPage = lazy(() => import("../features/users/UsersPage"));
const SingleSendPage = lazy(() => import("../features/notifications/SingleSendPage"));
const BulkSendPage = lazy(() => import("../features/notifications/BulkSendPage"));
const NotificationHistoryPage = lazy(() => import("../features/notifications/NotificationHistoryPage"));
const CommunicationDashboardPage = lazy(
  () => import("../features/notifications/CommunicationDashboardPage"),
);
const AutoNotificationSettingsPage = lazy(
  () => import("../features/notifications/AutoNotificationSettingsPage"),
);
const BillingDashboardPage = lazy(() => import("../features/billing/BillingDashboardPage"));

const LibraryDashboardPage = lazy(() => import("../features/library/LibraryDashboardPage"));
const LibraryCatalogPage = lazy(() => import("../features/library/LibraryCatalogPage"));
const LibraryCirculationPage = lazy(() => import("../features/library/LibraryCirculationPage"));
const LibraryOverdueFinesPage = lazy(() => import("../features/library/LibraryOverdueFinesPage"));
const LibrarySettingsPage = lazy(() => import("../features/library/LibrarySettingsPage"));

const TeacherStaffDashboardPage = lazy(() => import("../features/teachers/TeacherStaffDashboardPage"));
const TeacherAdmissionPage = lazy(() => import("../features/teachers/TeacherPage"));
const TeacherListPage = lazy(() => import("../features/teachers/TeacherListPage"));
const TeacherProfilePage = lazy(() => import("../features/teachers/TeacherProfilePage"));
const StaffAdmissionPage = lazy(() => import("../features/staff/StaffPage"));
const StaffListPage = lazy(() => import("../features/staff/StaffListPage"));
const StaffProfilePage = lazy(() => import("../features/staff/StaffProfilePage"));

const AcademicReportPage = lazy(() => import("../features/reports/AcademicReportPage"));
const StudentReportPage = lazy(() => import("../features/reports/StudentReportPage"));
const ExamReportPage = lazy(() => import("../features/reports/ExamReportPage"));
const TeacherReportPage = lazy(() => import("../features/reports/TeacherReportPage"));
const DocumentsReportPage = lazy(() => import("../features/reports/DocumentsReportPage"));

const ReportPage = lazy(() => import("../features/accounts/ReportPage"));
const IncomePage = lazy(() => import("../features/accounts/IncomePage"));
const ExpensePage = lazy(() => import("../features/accounts/ExpensePage"));
const AccountListPage = lazy(() => import("../features/accounts/AccountListPage"));
const AccountDashboardPage = lazy(() => import("../features/accounts/AccountDashboardPage"));
const AccountFundSettingsPage = lazy(() => import("../features/accounts/AccountFundSettingsPage"));

const TalimatDashboardPage = lazy(() => import("../features/talimat/TalimatDashboardPage"));
const QuestionPaperPage = lazy(() => import("../features/question-paper/QuestionPaperPage"));
const TeacherAssignmentPanel = lazy(() => import("../features/talimat/TeacherAssignmentPanel"));
const ResultPreviewPage = lazy(() => import("../features/talimat/ResultPreviewPage"));
const ResultEntryPage = lazy(() => import("../features/talimat/ResultEntryPage"));
const TalimatDocumentsPage = lazy(() => import("../features/talimat/TalimatDocumentsPage"));
const NoticeBoardPage = lazy(() => import("../features/talimat/NoticeBoardPage"));
const TenantDocumentDesignerPage = lazy(() => import("../features/talimat/TenantDocumentDesignerPage"));
const TalimatSettingsLayout = lazy(() => import("../features/talimat/settings/TalimatSettingsLayout"));
const ClassBookSettingsPage = lazy(
  () => import("../features/talimat/settings/ClassBookSettingsPage"),
);
const ExamSettingsPage = lazy(() => import("../features/talimat/settings/ExamSettingsPage"));
const RegistrationBlockSettingsPage = lazy(
  () => import("../features/talimat/settings/RegistrationBlockSettingsPage"),
);
const GradeSettingsPage = lazy(() => import("../features/talimat/settings/GradeSettingsPage"));

const ActivityPage = lazy(() => import("../features/activity/ActivityPage"));
const AdminWebsiteSettingsPage = lazy(
  () => import("../features/admin/website-builder/AdminWebsiteSettingsPage"),
);
const BrandingSettingsPage = lazy(() => import("../features/admin/settings/BrandingSettingsPage"));
const ProfileSettingsPage = lazy(() => import("../features/admin/settings/ProfileSettingsPage"));
const PlanSettingsPage = lazy(() => import("../features/admin/settings/PlanSettingsPage"));
const SettingsLayout = lazy(() => import("../features/admin/settings/SettingsLayout"));
const AppInstallPage = lazy(() => import("../features/admin/settings/AppInstallPage"));
const DisplaySettingsPage = lazy(() => import("../features/admin/settings/DisplaySettingsPage"));
const MenuLabelsPage = lazy(() => import("../features/admin/settings/MenuLabelsPage"));
const TrashPage = lazy(() => import("../features/admin/TrashPage"));

const NotFoundPage = lazy(() => import("../features/common/NotFoundPage"));
const UnauthorizedPage = lazy(() => import("../features/common/UnauthorizedPage"));

// Wraps a lazy-loaded page element in its own <Suspense> boundary so each
// route shows the lightweight PageLoader while its chunk downloads, without
// blocking or being blocked by any other route's chunk.
// সেটিংস সাব-পেজ: স্পিনারের বদলে সেই পেজের আকৃতির skeleton (SettingsPageSkeleton.tsx)।
const withSettingsSuspense = (element: JSX.Element) => (
  <Suspense fallback={<SettingsRouteSkeleton />}>{element}</Suspense>
);

const withSuspense = (element: JSX.Element) => (
  <Suspense fallback={<PageLoader />}>{element}</Suspense>
);

// Old ইহতিমাম/:id teacher-profile links (bookmarks, already-open tabs) redirect
// to the new শিক্ষক স্টাফ path — <Navigate to> can't interpolate a route param
// on its own, so this reads it and builds the target path itself.
const LegacyTeacherProfileRedirect = () => {
  const { id } = useParams();
  return <Navigate to={`../teacher_staff/teacher/${id}`} replace />;
};

// Old student URLs (students/list, students/new_admission, students/:id/profile)
// redirect to the REST-style ones, keeping any ?query / #hash (e.g. list filters).
const LegacyStudentRedirect = ({ to }: { to: (id?: string) => string }) => {
  const { id } = useParams();
  const { search, hash } = useLocation();
  return <Navigate to={`${to(id)}${search}${hash}`} replace />;
};

const madrasaAdminChildren = [
  {
    path: "talimat/question-papers",
    element: <ModuleGuard module="talimat"><PermissionGuard permission="talimat.manage">{withSuspense(<QuestionPaperPage />)}</PermissionGuard></ModuleGuard>,
  },
  { index: true, element: <Navigate to="dashboard" replace /> },
  { path: "unauthorized", element: withSuspense(<UnauthorizedPage />) },

  {
    path: "dashboard",
    element: <ModuleGuard module="dashboard"><DashboardEntry /></ModuleGuard>,
  },
  // পুরনো URL — ডেভেলপার তথ্য এখন সেটিংসের ভেতরে (/settings/about)।
  { path: "hikmah-it", element: <Navigate to="/settings/about" replace /> },

  {
    path: "ihtemam/pending",
    element: <ModuleGuard module="ihtemam">{withSuspense(<PendingAdmissionsPage />)}</ModuleGuard>,
  },
  {
    path: "ihtemam/rejected",
    element: <ModuleGuard module="ihtemam">{withSuspense(<RejectedAdmissionsPage />)}</ModuleGuard>,
  },
  {
    path: "ihtemam/fee-categories",
    element: <ModuleGuard module="ihtemam">{withSuspense(<FeeCategorySettingsPage />)}</ModuleGuard>,
  },

  {
    path: "teacher_staff/dashboard",
    element: <ModuleGuard module="teacher_staff">{withSuspense(<TeacherStaffDashboardPage />)}</ModuleGuard>,
  },
  {
    path: "teacher_staff/teacher_admission",
    element: <ModuleGuard module="teacher_staff">{withSuspense(<TeacherAdmissionPage />)}</ModuleGuard>,
  },
  {
    path: "teacher_staff/all_teacher",
    element: <ModuleGuard module="teacher_staff">{withSuspense(<TeacherListPage />)}</ModuleGuard>,
  },
  {
    path: "teacher_staff/teacher/:id",
    element: <ModuleGuard module="teacher_staff">{withSuspense(<TeacherProfilePage />)}</ModuleGuard>,
  },
  {
    path: "teacher_staff/staff_admission",
    element: <ModuleGuard module="teacher_staff">{withSuspense(<StaffAdmissionPage />)}</ModuleGuard>,
  },
  {
    path: "teacher_staff/all_staff",
    element: <ModuleGuard module="teacher_staff">{withSuspense(<StaffListPage />)}</ModuleGuard>,
  },
  {
    path: "teacher_staff/staff/:id",
    element: <ModuleGuard module="teacher_staff">{withSuspense(<StaffProfilePage />)}</ModuleGuard>,
  },
  // Old ইহতিমাম teacher routes redirect to their new home under শিক্ষক স্টাফ.
  { path: "ihtemam/teacher_admission", element: <Navigate to="../teacher_staff/teacher_admission" replace /> },
  { path: "ihtemam/all_teacher", element: <Navigate to="../teacher_staff/all_teacher" replace /> },
  { path: "ihtemam/:id", element: <LegacyTeacherProfileRedirect /> },

  {
    path: "reports/academic-report",
    element: (
      <ModuleGuard module="reports">
        <PermissionGuard permission={["reports.read", "reports.academic", "reports.attendance"]}>
          {withSuspense(<AcademicReportPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "reports/student_report",
    element: (
      <ModuleGuard module="reports">
        {/* StudentReportPage's own reports (admissions, guardian-phones) are
            served by the /academic/* endpoints, gated backend-side by
            reports.academic - not reports.student (see report.routes.ts). */}
        <PermissionGuard permission={["reports.read", "reports.academic"]}>
          {withSuspense(<StudentReportPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "reports/exam_report",
    element: (
      <ModuleGuard module="reports">
        <PermissionGuard permission={["reports.read", "reports.exam"]}>
          {withSuspense(<ExamReportPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "reports/teacher_report",
    element: (
      <ModuleGuard module="reports">
        <PermissionGuard permission={["reports.read", "reports.teacher"]}>
          {withSuspense(<TeacherReportPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "reports/documents",
    element: (
      <ModuleGuard module="reports">
        <PermissionGuard permission={["reports.read", "reports.student", "reports.academic"]}>
          {withSuspense(<DocumentsReportPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },

  {
    path: "talimat/dashboard",
    element: <ModuleGuard module="talimat">{withSuspense(<TalimatDashboardPage />)}</ModuleGuard>,
  },
  {
    path: "talimat/teacher_assignment",
    element: (
      <ModuleGuard module="talimat">
        <PermissionGuard permission="talimat.manage">{withSuspense(<TeacherAssignmentPanel />)}</PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "talimat/results",
    element: (
      <ModuleGuard module="talimat">
        <PermissionGuard permission={["result.read", "result.manage", "marks.submit", "marks.verify"]}>
          {withSuspense(<ResultPreviewPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "talimat/results/entry",
    element: (
      <ModuleGuard module="talimat">
        <PermissionGuard permission={["result.read", "result.manage", "marks.submit", "marks.verify"]}>
          {withSuspense(<ResultEntryPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "talimat/settings",
    element: <ModuleGuard module="talimat">{withSuspense(<TalimatSettingsLayout />)}</ModuleGuard>,
    children: [
      { index: true, element: <Navigate to="class-book" replace /> },
      { path: "class-book", element: withSuspense(<ClassBookSettingsPage />) },
      { path: "exam", element: withSuspense(<ExamSettingsPage />) },
      { path: "grade", element: withSuspense(<GradeSettingsPage />) },
      // আইডি কার্ড ব্যাক এখন "ডকুমেন্টস টেমপ্লেট" পেজের একটি ট্যাব।
      { path: "id-card-back", element: <Navigate to="../documents" replace /> },
      {
        path: "documents",
        element: (
          <PermissionGuard permission="document_templates.read">
            {withSuspense(<TalimatDocumentsPage />)}
          </PermissionGuard>
        ),
      },
      {
        path: "notices",
        element: (
          <PermissionGuard permission="document_templates.read">
            {withSuspense(<NoticeBoardPage />)}
          </PermissionGuard>
        ),
      },
      { path: "sessions", element: withSuspense(<SessionPage />) },
      { path: "registration", element: withSuspense(<RegistrationBlockSettingsPage />) },
    ],
  },
  {
    path: "talimat/settings/documents/:type/:id/edit",
    element: (
      <ModuleGuard module="talimat">
        <PermissionGuard permission="document_templates.read">
          {withSuspense(<TenantDocumentDesignerPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  // NOTE: class_panel / exam_panel / documents were 4 separate তালিমাত
  // sidebar entries (plus students/sessions). They're now sub-pages of the
  // single "সেটিং" hub above. Old links redirect there, same pattern as the
  // id_card/admit_card/certificate/testimonial/transfer_letter redirects below.
  { path: "talimat/class_panel", element: <Navigate to="../talimat/settings/class-book" replace /> },
  { path: "talimat/exam_panel", element: <Navigate to="../talimat/settings/exam" replace /> },
  { path: "talimat/documents", element: <Navigate to="../talimat/settings/documents" replace /> },
  // NOTE: id_card / admit_card / certificate / testimonial / transfer_letter
  // used to be 5 separate routes that all rendered the exact same page.
  // They are now consolidated into the single "talimat/settings/documents"
  // route above (with tabs inside the page for each document type). Old
  // links redirect there.
  { path: "talimat/id_card", element: <Navigate to="../talimat/settings/documents" replace /> },
  { path: "talimat/admit_card", element: <Navigate to="../talimat/settings/documents" replace /> },
  { path: "talimat/certificate", element: <Navigate to="../talimat/settings/documents" replace /> },
  { path: "talimat/testimonial", element: <Navigate to="../talimat/settings/documents" replace /> },
  { path: "talimat/transfer_letter", element: <Navigate to="../talimat/settings/documents" replace /> },

  {
    path: "students/dashboard",
    element: <ModuleGuard module="students">{withSuspense(<StudentsDashboardPage />)}</ModuleGuard>,
  },
  // REST-style student URLs: /students (list), /students/new (admission),
  // /students/:id (profile), /students/:id/edit, /students/:id/:tab (profile tab).
  {
    path: "students",
    element: <ModuleGuard module="students">{withSuspense(<StudentListPage />)}</ModuleGuard>,
  },
  {
    path: "students/new",
    element: <ModuleGuard module="students">{withSuspense(<AdmissionPage />)}</ModuleGuard>,
  },
  // ছবি আপলোড (photo manager) - static, so it's matched ahead of students/:id.
  {
    path: "students/photos",
    element: <ModuleGuard module="students">{withSuspense(<StudentPhotoManagerPage />)}</ModuleGuard>,
  },
  // নাম (৩ ভাষা) - same reasoning as students/photos above.
  {
    path: "students/names",
    element: <ModuleGuard module="students">{withSuspense(<StudentNamesManagerPage />)}</ModuleGuard>,
  },
  {
    path: "students/admissions/pending",
    element: <ModuleGuard module="students">{withSuspense(<PendingAdmissionsPage />)}</ModuleGuard>,
  },
  {
    path: "students/admissions/rejected",
    element: <ModuleGuard module="students">{withSuspense(<RejectedAdmissionsPage />)}</ModuleGuard>,
  },
  // Old student URLs -> new ones (query string preserved).
  { path: "students/list", element: <LegacyStudentRedirect to={() => "/students"} /> },
  { path: "students/new_admission", element: <LegacyStudentRedirect to={() => "/students/new"} /> },
  { path: "students/:id/profile", element: <LegacyStudentRedirect to={(id) => `/students/${id}`} /> },
  {
    path: "attendance/mark",
    element: <ModuleGuard module="attendance">{withSuspense(<AttendanceMarkPage />)}</ModuleGuard>,
  },
  {
    path: "attendance/devices",
    element: (
      <ModuleGuard module="attendance">
        <PermissionGuard permission={["attendance_device.view", "attendance_device.manage"]}>
          {withSuspense(<AttendanceDevicesPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "attendance/device-mapping",
    element: (
      <ModuleGuard module="attendance">
        <PermissionGuard permission="attendance_device.manage">
          {withSuspense(<DeviceMappingPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "attendance/device-today",
    element: (
      <ModuleGuard module="attendance">
        <PermissionGuard permission={["attendance_device.view", "attendance_device.manage"]}>
          {withSuspense(<DeviceTodayPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "attendance/device-cards",
    element: (
      <ModuleGuard module="attendance">
        <PermissionGuard permission="attendance_device.manage">
          {withSuspense(<DeviceCardsPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "attendance/device-settings",
    element: (
      <ModuleGuard module="attendance">
        <PermissionGuard permission="attendance_device.manage">
          {withSuspense(<DeviceSettingsPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "attendance/report",
    element: <ModuleGuard module="attendance">{withSuspense(<AttendanceReportPage />)}</ModuleGuard>,
  },
  {
    path: "attendance/dashboard",
    element: (
      <ModuleGuard module="attendance">
        <PermissionGuard permission="attendance.read">{withSuspense(<AttendanceDashboardPage />)}</PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "attendance/leaves",
    element: (
      <ModuleGuard module="attendance">
        <PermissionGuard permission={["attendance.leave", "attendance.read"]}>
          {withSuspense(<LeaveRequestsPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "attendance/sessions",
    element: (
      <ModuleGuard module="attendance">
        <PermissionGuard permission={["attendance.mark", "attendance.session", "attendance.read"]}>
          {withSuspense(<SessionAttendancePage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "attendance/payroll",
    element: (
      <ModuleGuard module="attendance">
        <PermissionGuard permission={["payroll.read", "payroll.manage"]}>
          {withSuspense(<PayrollAttendancePage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "attendance/policy",
    element: (
      <ModuleGuard module="attendance">
        <PermissionGuard permission={["attendance.policy", "attendance.read"]}>
          {withSuspense(<AttendancePolicyPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "students/promotion",
    element: <ModuleGuard module="students">{withSuspense(<StudentPromotionPage />)}</ModuleGuard>,
  },
  // "সেশন সেটাপ" moved under তালিমাত > সেটিং - old link redirects there.
  { path: "students/sessions", element: <Navigate to="../talimat/settings/sessions" replace /> },
  {
    path: "routine",
    element: (
      <ModuleGuard module="talimat">
        <PermissionGuard permission="routine.read">{withSuspense(<ClassExamRoutinePage />)}</PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "exam-operations/rooms",
    element: (
      <ModuleGuard module="talimat">
        <PermissionGuard permission="exam.room.read">{withSuspense(<ExamRoomsPage />)}</PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "exam-operations/seat-plan",
    element: (
      <ModuleGuard module="talimat">
        <PermissionGuard permission={["exam.seat.read", "exam.seat.manage"]}>
          {withSuspense(<SeatPlanPage />)}
        </PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    path: "fee-management",
    element: <ModuleGuard module="ihtemam">{withSuspense(<FeeStructurePage />)}</ModuleGuard>,
  },
  {
    path: "fee-collection",
    element: <ModuleGuard module="fee">{withSuspense(<FeeInvoicesPage />)}</ModuleGuard>,
  },
  {
    path: "payroll",
    element: <ModuleGuard module="accounts">{withSuspense(<PayrollPage />)}</ModuleGuard>,
  },
  {
    // Profile, with an optional tab in the URL (e.g. /students/1045/fees).
    // The ":tab" child renders nothing itself - it only puts `tab` into
    // useParams() and keeps StudentProfile360 mounted while tabs switch.
    // Static routes such as students/admissions/pending and students/:id/edit
    // rank higher than ":tab", so they still win.
    path: "students/:id",
    element: <ModuleGuard module="students"><Suspense fallback={<StudentProfileSkeleton />}><StudentProfile360 /></Suspense></ModuleGuard>,
    children: [
      { index: true, element: null },
      { path: ":tab", element: null },
    ],
  },
  {
    path: "students/:id/edit",
    element: <ModuleGuard module="students"><Suspense fallback={<StudentProfileSkeleton edit />}><StudentProfilePage /></Suspense></ModuleGuard>,
  },

  {
    path: "accounts/dashboard",
    element: <ModuleGuard module="accounts">{withSuspense(<AccountDashboardPage />)}</ModuleGuard>,
  },
  {
    path: "fee/dashboard",
    element: <ModuleGuard module="fee">{withSuspense(<FeeDashboardPage />)}</ModuleGuard>,
  },
  {
    path: "fee/pending-fee",
    element: <ModuleGuard module="fee">{withSuspense(<PendingAdmissionFeePage />)}</ModuleGuard>,
  },
  {
    path: "fee/overdue-fee",
    element: <ModuleGuard module="fee">{withSuspense(<OverdueFeesPage />)}</ModuleGuard>,
  },
  {
    path: "accounts/report",
    element: <ModuleGuard module="accounts">{withSuspense(<ReportPage />)}</ModuleGuard>,
  },
  {
    path: "accounts/income",
    element: <ModuleGuard module="accounts">{withSuspense(<IncomePage />)}</ModuleGuard>,
  },
  {
    path: "accounts/expense",
    element: <ModuleGuard module="accounts">{withSuspense(<ExpensePage />)}</ModuleGuard>,
  },
  {
    path: "accounts/transactions",
    element: <ModuleGuard module="accounts">{withSuspense(<AccountListPage />)}</ModuleGuard>,
  },
  {
    path: "accounts/funds",
    element: <ModuleGuard module="accounts">{withSuspense(<AccountFundSettingsPage />)}</ModuleGuard>,
  },

  {
    path: "donations",
    element: <Navigate to="/settings/website?tab=donations" replace />,
  },
  {
    path: "settings/website",
    element: (
      <ModuleGuard module="website">
        <PermissionGuard permission="website.manage"><Suspense fallback={<WebsiteSettingsSkeleton />}><AdminWebsiteSettingsPage /></Suspense></PermissionGuard>
      </ModuleGuard>
    ),
  },
  {
    // সাধারণ সেটিংসের সব সাব-পেজ (website বাদে) একটা শেয়ার্ড লেআউটের নিচে -
    // main content field-এ নিজস্ব মেনু (ট্যাব) দেখায় (দেখুন SettingsLayout.tsx,
    // তালিমাত সেটিং লেআউটের একই প্যাটার্ন অনুসরণ করে)।
    path: "settings",
    element: <Suspense fallback={<SettingsLayoutSkeleton />}><SettingsLayout /></Suspense>,
    children: [
      // SettingsLayout redirects /settings to its first visible tab (branding,
      // or profile for roles without settings.manage).
      { index: true, element: null },
      { path: "profile", element: withSettingsSuspense(<ProfileSettingsPage />) },
      { path: "display", element: withSettingsSuspense(<DisplaySettingsPage />) },
      { path: "app-install", element: withSettingsSuspense(<AppInstallPage />) },
      { path: "plan", element: withSettingsSuspense(<PlanSettingsPage />) },
      // Not module/permission-gated — every tenant admin can see who
      // built/maintains their system.
      { path: "about", element: withSettingsSuspense(<HikmahItPage />) },
      {
        path: "branding",
        element: (
          <ModuleGuard module="settings">
            <PermissionGuard permission="settings.manage">{withSettingsSuspense(<BrandingSettingsPage />)}</PermissionGuard>
          </ModuleGuard>
        ),
      },
      {
        path: "menu-names",
        element: (
          <ModuleGuard module="settings">
            <PermissionGuard permission="settings.manage">{withSettingsSuspense(<MenuLabelsPage />)}</PermissionGuard>
          </ModuleGuard>
        ),
      },
      {
        path: "report-design",
        element: (
          <ModuleGuard module="settings">
            <PermissionGuard permission="settings.manage">
              {withSettingsSuspense(<BrandingSettingsPage section="report" />)}
            </PermissionGuard>
          </ModuleGuard>
        ),
      },
      {
        path: "payment-methods",
        element: (
          <ModuleGuard module="settings">{withSettingsSuspense(<PaymentMethodSettingsPage />)}</ModuleGuard>
        ),
      },
      {
        path: "roles",
        element: (
          <ModuleGuard module="settings">
            <PermissionGuard permission="roles.manage">{withSettingsSuspense(<RolesPermissionsPage />)}</PermissionGuard>
          </ModuleGuard>
        ),
      },
      {
        path: "users",
        element: (
          <ModuleGuard module="settings">
            <PermissionGuard permission="users.read">{withSettingsSuspense(<UsersPage />)}</PermissionGuard>
          </ModuleGuard>
        ),
      },
      {
        path: "trash",
        element: <ModuleGuard module="settings">{withSettingsSuspense(<TrashPage />)}</ModuleGuard>,
      },
    ],
  },
  {
    path: "communication/dashboard",
    element: <ModuleGuard module="communication">{withSuspense(<CommunicationDashboardPage />)}</ModuleGuard>,
  },
  {
    path: "communication/single-send",
    element: <ModuleGuard module="communication">{withSuspense(<SingleSendPage />)}</ModuleGuard>,
  },
  {
    path: "communication/bulk-send",
    element: <ModuleGuard module="communication">{withSuspense(<BulkSendPage />)}</ModuleGuard>,
  },
  {
    path: "communication/history",
    element: <ModuleGuard module="communication">{withSuspense(<NotificationHistoryPage />)}</ModuleGuard>,
  },
  {
    path: "communication/auto-settings",
    element: (
      <ModuleGuard module="communication">{withSuspense(<AutoNotificationSettingsPage />)}</ModuleGuard>
    ),
  },
  {
    path: "communication/billing",
    element: <ModuleGuard module="communication">{withSuspense(<BillingDashboardPage />)}</ModuleGuard>,
  },

  {
    path: "ihtemam/activity",
    element: <ModuleGuard module="ihtemam">{withSuspense(<ActivityPage />)}</ModuleGuard>,
  },
  // Old top-level "/activity" bookmarks redirect to its new home under ইহতিমাম.
  { path: "activity", element: <Navigate to="../ihtemam/activity" replace /> },

  {
    path: "library/dashboard",
    element: <ModuleGuard module="library">{withSuspense(<LibraryDashboardPage />)}</ModuleGuard>,
  },
  {
    path: "library/catalog",
    element: <ModuleGuard module="library">{withSuspense(<LibraryCatalogPage />)}</ModuleGuard>,
  },
  {
    path: "library/circulation",
    element: <ModuleGuard module="library">{withSuspense(<LibraryCirculationPage />)}</ModuleGuard>,
  },
  {
    path: "library/overdue",
    element: <ModuleGuard module="library">{withSuspense(<LibraryOverdueFinesPage />)}</ModuleGuard>,
  },
  {
    path: "library/settings",
    element: <ModuleGuard module="library">{withSuspense(<LibrarySettingsPage />)}</ModuleGuard>,
  },

  { path: "*", element: withSuspense(<NotFoundPage />) },
];

export const router = createBrowserRouter([
  // One fixed URL for every madrasa's admin now - which tenant you're
  // managing comes from the madrasa code entered on the login form (see
  // LoginPage.tsx / authStore's madrasaSlug), not a URL segment. AuthGuard
  // already sends an unauthenticated visit to "/" straight to "/login", so
  // root "/" can directly be the dashboard shell.
  {
    path: "/",
    element: (
      <AuthGuard>
        <DashboardLayout />
      </AuthGuard>
    ),
    children: madrasaAdminChildren,
  },
  { path: "/login", element: <LoginPage /> },
  { path: "/forgot-password", element: withSuspense(<ForgotPasswordPage />) },
  { path: "/reset-password", element: withSuspense(<ResetPasswordPage />) },
  // Old bookmarks from before the URL flattening.
  { path: "/admin/login", element: <Navigate to="/login" replace /> },
  { path: "/admin/*", element: <Navigate to="/dashboard" replace /> },

  // The public madrasa website, admission form, and guardian portal
  // now live in the separate "frontend" app (its own
  // domain) - see frontend/src/app/router.tsx. Only the staff-only print
  // routes below still live here, since they're rendered by the backend's
  // authenticated headless-browser PDF export, not visited by the public.

  // Chrome-less report preview, rendered for the server-side PDF export's
  // headless browser (see backend/src/modules/reports/controllers/
  // report-export.service.ts). Deliberately outside AuthGuard/DashboardLayout
  // - no sidebar, no client-side login redirect - the headless browser sets
  // its own auth state directly via localStorage before navigating here, see
  // ReportShell's printMode prop for how the filter state is hydrated from
  // this URL's query params instead of user interaction.
  { path: "/:madrasaSlug/print/reports/academic", element: withSuspense(<AcademicReportPage printMode />) },
  { path: "/:madrasaSlug/print/reports/student", element: withSuspense(<StudentReportPage printMode />) },
  { path: "/:madrasaSlug/print/reports/exam", element: withSuspense(<ExamReportPage printMode />) },
  { path: "/:madrasaSlug/print/reports/teacher", element: withSuspense(<TeacherReportPage printMode />) },
  { path: "/:madrasaSlug/print/reports/documents", element: withSuspense(<DocumentsReportPage printMode />) },

  { path: "*", element: withSuspense(<NotFoundPage />) },
]);
