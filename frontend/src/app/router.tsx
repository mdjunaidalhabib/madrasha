import { lazy, Suspense } from "react";
import { Navigate, createBrowserRouter } from "react-router-dom";

import PageLoader from "@madrasha/shared-ui/src/components/ui/PageLoader";

const GuardianRoute = lazy(() => import("../layouts/GuardianRoute"));
// Website-only packages have no guardian portal; this gate shows a notice.
const GuardianServiceGate = lazy(() => import("../features/guardian/GuardianServiceGate"));
const RootRoute = lazy(() => import("../features/landing/RootRoute"));
// EMS site pages besides "/": pricing, ad landing page (/demo) + its thank-you page; EMS host only.
const PlatformPageGate = lazy(() => import("../features/landing/PlatformPageGate"));
const PlatformPricingPage = lazy(() => import("../features/landing/PlatformPricingPage"));
const DemoBookingPage = lazy(() => import("../features/landing/DemoBookingPage"));
const DemoThankYouPage = lazy(() => import("../features/landing/DemoThankYouPage"));
const CustomDomainTenantGate = lazy(() => import("../features/landing/CustomDomainTenantGate"));
const PublicWebsitePage = lazy(() => import("../features/website/PublicWebsitePage"));

const GuardianLoginPage = lazy(() => import("../features/guardian/GuardianLoginPage"));
const GuardianChangePasswordPage = lazy(
  () => import("../features/guardian/GuardianChangePasswordPage"),
);
const GuardianDashboardPage = lazy(() => import("../features/guardian/GuardianDashboardPage"));
const GuardianAttendancePage = lazy(() => import("../features/guardian/GuardianAttendancePage"));
const GuardianResultsPage = lazy(() => import("../features/guardian/GuardianResultsPage"));
const GuardianMarksheetPage = lazy(() => import("../features/guardian/GuardianMarksheetPage"));
const GuardianExamRoutinePage = lazy(() => import("../features/guardian/GuardianExamRoutinePage"));
const GuardianFeesPage = lazy(() => import("../features/guardian/GuardianFeesPage"));
const MyChildProfile = lazy(() => import("../features/guardian/MyChildProfile"));
const GuardianNoticesPage = lazy(() => import("../features/guardian/GuardianNoticesPage"));
const GuardianLeavePage = lazy(() => import("../features/guardian/GuardianLeavePage"));
const GuardianOnlineClassesPage = lazy(
  () => import("../features/guardian/GuardianOnlineClassesPage"),
);

// দাতা সদস্য পোর্টাল (donor member portal) - "/:slug/donor" and custom-domain "/donor".
const DonorPortalGate = lazy(() => import("../features/donor-portal/DonorPortalGate"));
const DonorLayout = lazy(() => import("../features/donor-portal/DonorLayout"));
const DonorLoginPage = lazy(() => import("../features/donor-portal/DonorLoginPage"));
const DonorChangePasswordPage = lazy(
  () => import("../features/donor-portal/DonorChangePasswordPage"),
);
const DonorHomePage = lazy(() => import("../features/donor-portal/DonorHomePage"));
const DonorStatementPage = lazy(() => import("../features/donor-portal/DonorStatementPage"));
const DonorPayPage = lazy(() => import("../features/donor-portal/DonorPayPage"));
const DonorClaimsPage = lazy(() => import("../features/donor-portal/DonorClaimsPage"));

// শিক্ষক পোর্টাল (teacher portal) - "/:slug/teacher" and custom-domain "/teacher".
const TeacherServiceGate = lazy(() => import("../features/teacher-portal/TeacherServiceGate"));
const TeacherRoute = lazy(() => import("../layouts/TeacherRoute"));
const TeacherLoginPage = lazy(() => import("../features/teacher-portal/TeacherLoginPage"));
const TeacherChangePasswordPage = lazy(() => import("../features/teacher-portal/TeacherChangePasswordPage"));
const TeacherDashboardPage = lazy(() => import("../features/teacher-portal/TeacherDashboardPage"));
const TeacherMarksTasksPage = lazy(() => import("../features/teacher-portal/TeacherMarksTasksPage"));
const TeacherMarksSheetPage = lazy(() => import("../features/teacher-portal/TeacherMarksSheetPage"));
const TeacherDutiesPage = lazy(() => import("../features/teacher-portal/TeacherDutiesPage"));
const TeacherDutyDetailPage = lazy(() => import("../features/teacher-portal/TeacherDutyDetailPage"));
const TeacherQuestionPapersPage = lazy(() => import("../features/teacher-portal/TeacherQuestionPapersPage"));
const TeacherQuestionPaperSheetPage = lazy(() => import("../features/teacher-portal/TeacherQuestionPaperSheetPage"));
const TeacherRoutinePage = lazy(() => import("../features/teacher-portal/TeacherRoutinePage"));
const TeacherAttendancePage = lazy(() => import("../features/teacher-portal/TeacherAttendancePage"));
const TeacherClassAttendancePage = lazy(() => import("../features/teacher-portal/TeacherClassAttendancePage"));
const TeacherLeavePage = lazy(() => import("../features/teacher-portal/TeacherLeavePage"));
const TeacherPayslipsPage = lazy(() => import("../features/teacher-portal/TeacherPayslipsPage"));
const TeacherNoticesPage = lazy(() => import("../features/teacher-portal/TeacherNoticesPage"));
const TeacherOnlineClassesPage = lazy(() => import("../features/teacher-portal/TeacherOnlineClassesPage"));
const TeacherMessagesPage = lazy(() => import("../features/teacher-portal/TeacherMessagesPage"));
const GuardianMessagesPage = lazy(() => import("../features/guardian/GuardianMessagesPage"));
const TeacherProfilePage = lazy(() => import("../features/teacher-portal/TeacherProfilePage"));

const NotFoundPage = lazy(() => import("../features/common/NotFoundPage"));

// Wraps a lazy-loaded page element in its own <Suspense> boundary so each
// route shows the lightweight PageLoader while its chunk downloads, without
// blocking or being blocked by any other route's chunk.
const withSuspense = (element: JSX.Element) => (
  <Suspense fallback={<PageLoader />}>{element}</Suspense>
);

// Same portal pages under "/:slug/guardian" and the custom-domain "/guardian".
const guardianPortalChildren = () => [
  { index: true, element: <Navigate to="dashboard" replace /> },
  { path: "dashboard", element: withSuspense(<GuardianDashboardPage />) },
  { path: "profile", element: withSuspense(<MyChildProfile />) },
  { path: "attendance", element: withSuspense(<GuardianAttendancePage />) },
  { path: "results", element: withSuspense(<GuardianResultsPage />) },
  { path: "results/:resultMasterId", element: withSuspense(<GuardianMarksheetPage />) },
  { path: "exam-routine", element: withSuspense(<GuardianExamRoutinePage />) },
  { path: "fees", element: withSuspense(<GuardianFeesPage />) },
  { path: "notices", element: withSuspense(<GuardianNoticesPage />) },
  { path: "leave", element: withSuspense(<GuardianLeavePage />) },
  { path: "online-classes", element: withSuspense(<GuardianOnlineClassesPage />) },
  { path: "messages", element: withSuspense(<GuardianMessagesPage />) },
  { path: "*", element: withSuspense(<NotFoundPage />) },
];

// Donor portal routes below a base path ("/:madrasaSlug/donor" or "donor").
const donorPortalRoutes = (base: string) => ({
  element: withSuspense(<DonorPortalGate />),
  children: [
    { path: `${base}/login`, element: withSuspense(<DonorLoginPage />) },
    { path: `${base}/change-password`, element: withSuspense(<DonorChangePasswordPage />) },
    {
      path: base,
      element: withSuspense(<DonorLayout />),
      children: [
        { index: true, element: withSuspense(<DonorHomePage />) },
        { path: "m/:memberNo", element: withSuspense(<DonorStatementPage />) },
        { path: "m/:memberNo/pay", element: withSuspense(<DonorPayPage />) },
        { path: "claims", element: withSuspense(<DonorClaimsPage />) },
        { path: "*", element: withSuspense(<NotFoundPage />) },
      ],
    },
  ],
});

// Teacher portal routes below a base path ("/:madrasaSlug/teacher" or "teacher").
const teacherPortalRoutes = (base: string) => ({
  element: withSuspense(<TeacherServiceGate />),
  children: [
    { path: `${base}/login`, element: withSuspense(<TeacherLoginPage />) },
    { path: `${base}/change-password`, element: withSuspense(<TeacherChangePasswordPage />) },
    {
      path: base,
      element: withSuspense(<TeacherRoute />),
      children: [
        { index: true, element: <Navigate to="dashboard" replace /> },
        { path: "dashboard", element: withSuspense(<TeacherDashboardPage />) },
        { path: "marks", element: withSuspense(<TeacherMarksTasksPage />) },
        { path: "marks/:examId/:classId/:bookId", element: withSuspense(<TeacherMarksSheetPage />) },
        { path: "duties", element: withSuspense(<TeacherDutiesPage />) },
        { path: "duties/:id", element: withSuspense(<TeacherDutyDetailPage />) },
        { path: "question-papers", element: withSuspense(<TeacherQuestionPapersPage />) },
        {
          path: "question-papers/:examId/:classId/:bookId",
          element: withSuspense(<TeacherQuestionPaperSheetPage />),
        },
        { path: "routine", element: withSuspense(<TeacherRoutinePage />) },
        { path: "attendance", element: withSuspense(<TeacherAttendancePage />) },
        { path: "class-attendance", element: withSuspense(<TeacherClassAttendancePage />) },
        { path: "leave", element: withSuspense(<TeacherLeavePage />) },
        { path: "payslips", element: withSuspense(<TeacherPayslipsPage />) },
        { path: "notices", element: withSuspense(<TeacherNoticesPage />) },
        { path: "online-classes", element: withSuspense(<TeacherOnlineClassesPage />) },
        { path: "messages", element: withSuspense(<TeacherMessagesPage />) },
        { path: "profile", element: withSuspense(<TeacherProfilePage />) },
        { path: "*", element: withSuspense(<NotFoundPage />) },
      ],
    },
  ],
});

export const router = createBrowserRouter([
  { path: "/", element: withSuspense(<RootRoute />) },
  { path: "/pricing", element: withSuspense(<PlatformPageGate><PlatformPricingPage /></PlatformPageGate>) },
  { path: "/demo", element: withSuspense(<PlatformPageGate><DemoBookingPage /></PlatformPageGate>) },
  {
    path: "/demo/thank-you",
    element: withSuspense(<PlatformPageGate><DemoThankYouPage /></PlatformPageGate>),
  },

  { path: "/m/:madrasaSlug", element: withSuspense(<PublicWebsitePage />) },
  { path: "/m/:madrasaSlug/admission", element: withSuspense(<PublicWebsitePage view="admission" />) },
  { path: "/m/:madrasaSlug/contact", element: withSuspense(<PublicWebsitePage view="contact" />) },
  { path: "/m/:madrasaSlug/results", element: withSuspense(<PublicWebsitePage view="results" />) },

  {
    element: withSuspense(<GuardianServiceGate />),
    children: [
      { path: "/:madrasaSlug/guardian/login", element: withSuspense(<GuardianLoginPage />) },
      {
        path: "/:madrasaSlug/guardian",
        element: withSuspense(<GuardianRoute />),
        children: guardianPortalChildren(),
      },
      {
        path: "/:madrasaSlug/guardian/change-password",
        element: withSuspense(<GuardianChangePasswordPage />),
      },
    ],
  },

  donorPortalRoutes("/:madrasaSlug/donor"),
  teacherPortalRoutes("/:madrasaSlug/teacher"),

  { path: "/:madrasaSlug/admission", element: withSuspense(<PublicWebsitePage view="admission" />) },
  { path: "/:madrasaSlug/contact", element: withSuspense(<PublicWebsitePage view="contact" />) },
  { path: "/:madrasaSlug/results", element: withSuspense(<PublicWebsitePage view="results" />) },

  // Bare (no-slug) equivalents of the routes above, reachable only on a
  // tenant's own connected custom domain - CustomDomainTenantGate resolves
  // which tenant owns the current hostname before any of these render (see
  // ARCHITECTURE.md "Custom domains"). Root "/" itself is handled by
  // RootRoute above since it needs different platform-vs-tenant behavior.
  // A literal "/admission" or "/contact" here always wins over "/:madrasaSlug"
  // below even though both are single-segment patterns - React Router ranks
  // matches by specificity (static segment > dynamic), not array order -
  // this is placed before it anyway just for readability.
  {
    element: withSuspense(<CustomDomainTenantGate />),
    children: [
      { path: "admission", element: withSuspense(<PublicWebsitePage view="admission" />) },
      { path: "contact", element: withSuspense(<PublicWebsitePage view="contact" />) },
      { path: "results", element: withSuspense(<PublicWebsitePage view="results" />) },
      {
        element: withSuspense(<GuardianServiceGate />),
        children: [
          { path: "guardian/login", element: withSuspense(<GuardianLoginPage />) },
          {
            path: "guardian",
            element: withSuspense(<GuardianRoute />),
            children: guardianPortalChildren(),
          },
          { path: "guardian/change-password", element: withSuspense(<GuardianChangePasswordPage />) },
        ],
      },
      donorPortalRoutes("donor"),
      teacherPortalRoutes("teacher"),
    ],
  },

  { path: "/:madrasaSlug", element: withSuspense(<PublicWebsitePage />) },

  { path: "*", element: withSuspense(<NotFoundPage />) },
]);
