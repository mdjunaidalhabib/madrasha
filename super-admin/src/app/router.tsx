import { lazy, Suspense, type JSX } from "react";
import { Navigate, createBrowserRouter } from "react-router-dom";

import SuperAdminLayout from "../layouts/SuperAdminLayout";
import PageLoader from "@madrasha/shared-ui/src/components/ui/PageLoader";
import SuperAdminLoginPage from "../features/super-admin/auth/SuperAdminLoginPage";

const SuperAdminDashboardPage = lazy(
  () => import("../features/super-admin/dashboard/SuperAdminDashboardPage"),
);
const SuperAdminLeadsPage = lazy(() => import("../features/super-admin/leads/SuperAdminLeadsPage"));
const LeadAnalyticsPage = lazy(() => import("../features/super-admin/leads/analytics/LeadAnalyticsPage"));
const ConfirmEmailLogPage = lazy(() => import("../features/super-admin/leads/ConfirmEmailLogPage"));
const SuperAdminActivityPage = lazy(() => import("../features/super-admin/activity/SuperAdminActivityPage"));
const SuperAdminMadrasasPage = lazy(
  () => import("../features/super-admin/madrasa-management/SuperAdminMadrasasPage"),
);
const SuperAdminCreateMadrasaPage = lazy(
  () => import("../features/super-admin/madrasa-management/SuperAdminCreateMadrasaPage"),
);
const SuperAdminMadrasasTrashPage = lazy(
  () => import("../features/super-admin/madrasa-management/SuperAdminMadrasasTrashPage"),
);
const SuperAdminMadrasaDetailPage = lazy(
  () => import("../features/super-admin/madrasa-management/SuperAdminMadrasaDetailPage"),
);
const SuperAdminMadrasaDomainPage = lazy(
  () => import("../features/super-admin/madrasa-management/SuperAdminMadrasaDomainPage"),
);
const MadrasaSmsLayout = lazy(() => import("../features/super-admin/madrasa-sms/MadrasaSmsLayout"));
const SmsOverviewPage = lazy(() => import("../features/super-admin/madrasa-sms/SmsOverviewPage"));
const SmsAutoPage = lazy(() => import("../features/super-admin/madrasa-sms/SmsAutoPage"));
const SmsHistoryPage = lazy(() => import("../features/super-admin/madrasa-sms/SmsHistoryPage"));
const SmsAccountPage = lazy(() => import("../features/super-admin/madrasa-sms/SmsAccountPage"));
const SuperAdminMadrasaStaffPage = lazy(
  () => import("../features/super-admin/madrasa-management/SuperAdminMadrasaStaffPage"),
);
const SuperAdminPlansPage = lazy(
  () => import("../features/super-admin/subscriptions/SuperAdminPlansPage"),
);
const SuperAdminWebsiteControlPage = lazy(
  () => import("../features/super-admin/website-control/SuperAdminWebsiteControlPage"),
);
const SuperAdminSettingsLayout = lazy(
  () => import("../features/super-admin/settings/SuperAdminSettingsLayout"),
);
const AdminLogoSettingsCard = lazy(() => import("../features/super-admin/settings/AdminLogoSettingsCard"));
const StorageSettingsCard = lazy(() => import("../features/super-admin/settings/StorageSettingsCard"));
const SmsSettingsCard = lazy(() => import("../features/super-admin/settings/SmsSettingsCard"));
const EmailSettingsCard = lazy(() => import("../features/super-admin/settings/EmailSettingsCard"));
const LeadAlertSettingsCard = lazy(() => import("../features/super-admin/leads/LeadAlertSettingsCard"));
const LeadConfirmEmailCard = lazy(() => import("../features/super-admin/leads/LeadConfirmEmailCard"));
const MetaPixelSettingsCard = lazy(() => import("../features/super-admin/leads/MetaPixelSettingsCard"));
const SuperAdminAccountsCard = lazy(() => import("../features/super-admin/settings/SuperAdminAccountsCard"));
const SuperAdminCatalogPage = lazy(
  () => import("../features/super-admin/catalog/SuperAdminCatalogPage"),
);
const SuperAdminImportantLinksPage = lazy(
  () => import("../features/super-admin/important-links/SuperAdminImportantLinksPage"),
);
const SuperAdminTutorialVideosPage = lazy(
  () => import("../features/super-admin/tutorial-videos/SuperAdminTutorialVideosPage"),
);
const SuperAdminVendorPromoPage = lazy(
  () => import("../features/super-admin/vendor-promo/SuperAdminVendorPromoPage"),
);
const SuperAdminDefaultFeeStructuresPage = lazy(
  () => import("../features/super-admin/fee/SuperAdminDefaultFeeStructuresPage"),
);
const SuperAdminSmsPackagesPage = lazy(
  () => import("../features/super-admin/billing/SuperAdminSmsPackagesPage"),
);
const SuperAdminEmailPackagesPage = lazy(
  () => import("../features/super-admin/billing/SuperAdminEmailPackagesPage"),
);
const SuperAdminBillingRequestsPage = lazy(
  () => import("../features/super-admin/billing/SuperAdminBillingRequestsPage"),
);
const SuperAdminBillingPricingPage = lazy(
  () => import("../features/super-admin/billing/SuperAdminBillingPricingPage"),
);
const SuperAdminBillingReportsPage = lazy(
  () => import("../features/super-admin/billing/SuperAdminBillingReportsPage"),
);

const NotFoundPage = lazy(() => import("../features/common/NotFoundPage"));

// Wraps a lazy-loaded page element in its own <Suspense> boundary so each
// route shows the lightweight PageLoader while its chunk downloads, without
// blocking or being blocked by any other route's chunk.
const withSuspense = (element: JSX.Element) => (
  <Suspense fallback={<PageLoader />}>{element}</Suspense>
);

export const router = createBrowserRouter([
  { path: "/login", element: <SuperAdminLoginPage /> },
  {
    path: "/",
    element: <SuperAdminLayout />,
    children: [
      { index: true, element: <Navigate to="dashboard" replace /> },
      { path: "dashboard", element: withSuspense(<SuperAdminDashboardPage />) },
      { path: "activity", element: withSuspense(<SuperAdminActivityPage />) },
      { path: "leads", element: withSuspense(<SuperAdminLeadsPage />) },
      { path: "leads/analytics", element: withSuspense(<LeadAnalyticsPage />) },
      { path: "leads/email-log", element: withSuspense(<ConfirmEmailLogPage />) },
      { path: "madrasas", element: withSuspense(<SuperAdminMadrasasPage />) },
      { path: "madrasas/new", element: withSuspense(<SuperAdminCreateMadrasaPage />) },
      { path: "madrasas/trash", element: withSuspense(<SuperAdminMadrasasTrashPage />) },
      { path: "madrasas/:id/staff", element: withSuspense(<SuperAdminMadrasaStaffPage />) },
      { path: "madrasas/:id/domain", element: withSuspense(<SuperAdminMadrasaDomainPage />) },
      {
        path: "madrasas/:id/sms",
        element: withSuspense(<MadrasaSmsLayout />),
        children: [
          { index: true, element: withSuspense(<SmsOverviewPage />) },
          { path: "auto", element: withSuspense(<SmsAutoPage />) },
          { path: "history", element: withSuspense(<SmsHistoryPage />) },
          { path: "account", element: withSuspense(<SmsAccountPage />) },
        ],
      },
      { path: "madrasas/:id", element: withSuspense(<SuperAdminMadrasaDetailPage />) },
      { path: "plans", element: withSuspense(<SuperAdminPlansPage />) },
      { path: "websites", element: withSuspense(<SuperAdminWebsiteControlPage />) },
      { path: "catalog", element: withSuspense(<SuperAdminCatalogPage />) },
      { path: "fee-structure-templates", element: withSuspense(<SuperAdminDefaultFeeStructuresPage />) },
      { path: "important-links", element: withSuspense(<SuperAdminImportantLinksPage />) },
      { path: "tutorial-videos", element: withSuspense(<SuperAdminTutorialVideosPage />) },
      { path: "vendor-promo", element: withSuspense(<SuperAdminVendorPromoPage />) },
      { path: "billing/sms-packages", element: withSuspense(<SuperAdminSmsPackagesPage />) },
      { path: "billing/email-packages", element: withSuspense(<SuperAdminEmailPackagesPage />) },
      { path: "billing/requests", element: withSuspense(<SuperAdminBillingRequestsPage />) },
      { path: "billing/pricing", element: withSuspense(<SuperAdminBillingPricingPage />) },
      { path: "billing/reports", element: withSuspense(<SuperAdminBillingReportsPage />) },
      {
        // One page per setting; SuperAdminSettingsLayout renders the inner menu.
        path: "settings",
        element: withSuspense(<SuperAdminSettingsLayout />),
        children: [
          { index: true, element: <Navigate to="logo" replace /> },
          { path: "logo", element: withSuspense(<AdminLogoSettingsCard />) },
          { path: "storage", element: withSuspense(<StorageSettingsCard />) },
          { path: "sms", element: withSuspense(<SmsSettingsCard />) },
          { path: "email", element: withSuspense(<EmailSettingsCard />) },
          { path: "lead-alerts", element: withSuspense(<LeadAlertSettingsCard />) },
          { path: "lead-email", element: withSuspense(<LeadConfirmEmailCard />) },
          { path: "meta-pixel", element: withSuspense(<MetaPixelSettingsCard />) },
          { path: "accounts", element: withSuspense(<SuperAdminAccountsCard />) },
          { path: "*", element: <Navigate to="/settings" replace /> },
        ],
      },
      { path: "*", element: withSuspense(<NotFoundPage />) },
    ],
  },
]);
