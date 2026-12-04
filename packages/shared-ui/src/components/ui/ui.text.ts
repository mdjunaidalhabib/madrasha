import { defineText } from "../../i18n";

/** Text for the generic shared-ui building blocks (dialogs, error/empty
 * states, address/date pickers, theme toggle, tenant block screen...). */
export const uiText = defineText({
  bn: {
    // AddressCascadeFields
    division: "বিভাগ",
    district: "জেলা",
    thana: "থানা / উপজেলা",
    currentValue: (value: string) => `${value} (বর্তমান)`,
    // RouteErrorBoundary / ErrorBoundary / ErrorState
    routeErrorTitle: "পেজ লোড করা যায়নি",
    routeErrorMessage: "এই পেজে একটি সমস্যা হয়েছে। মেনু থেকে অন্য পেজে যান অথবা আবার চেষ্টা করুন।",
    pageCrashedTitle: "পেজটি ক্র্যাশ করেছে",
    pageCrashedMessage: "পেজটি রিলোড করুন অথবা পেছনে গিয়ে আবার চেষ্টা করুন।",
    errorDefaultMessage: "অনুগ্রহ করে আবার চেষ্টা করুন।",
    retry: "আবার চেষ্টা করুন",
    // ConfirmDialog
    confirmQuestion: "আপনি কি নিশ্চিত?",
    pleaseWait: "অপেক্ষা করুন...",
    // ProgressOverlay
    progressPercentDone: (p: string) => `${p}% সম্পন্ন`,
    progressStepsDone: (done: string, total: string) => `${done} / ${total} ধাপ সম্পন্ন`,
    progressStepsLeft: (n: string) => `বাকি ${n}টি ধাপ`,
    progressAllDone: "সব ধাপ সম্পন্ন",
    progressDoNotClose: "অনুগ্রহ করে পেজ বন্ধ বা রিফ্রেশ করবেন না",
    progressFailedStep: "এই ধাপে সমস্যা হয়েছে",
    // ScriptInput
    onlyBangla: "শুধু বাংলায় লিখুন",
    onlyArabic: "শুধু আরবিতে লিখুন",
    onlyEnglish: "শুধু ইংরেজিতে লিখুন",
    // TenantBlockedScreen
    tenantDeletedHeading: "অ্যাকাউন্টটি এখন সক্রিয় নেই",
    tenantSuspendedHeading: "অ্যাকাউন্টটি সাময়িকভাবে বন্ধ আছে",
    tenantDeletedText:
      "এই {{institution}} অ্যাকাউন্টটি বর্তমানে বন্ধ রয়েছে। অ্যাকাউন্টটি পুনরায় চালু করতে বা বিস্তারিত জানতে অনুগ্রহ করে আমাদের সাপোর্ট টিমের সাথে যোগাযোগ করুন।",
    tenantSuspendedText:
      "আপনার {{institution}} অ্যাকাউন্টের সেবা সাময়িকভাবে বন্ধ রাখা হয়েছে। পুনরায় চালু করতে অনুগ্রহ করে আমাদের সাপোর্ট টিমের সাথে যোগাযোগ করুন।",
    loginWithOther: "অন্য {{institution}} দিয়ে লগইন করুন",
    // ThemeToggle
    enableLight: "লাইট মোড চালু করুন",
    enableDark: "ডার্ক মোড চালু করুন",
    lightMode: "লাইট মোড",
    darkMode: "ডার্ক মোড",
    // CustomDatePicker
    day: "দিন",
    month: "মাস",
    year: "বছর",
    notAvailable: "প্রযোজ্য নয়",
    // Breadcrumbs
    breadcrumb: "ব্রেডক্রাম্ব",
  },
  en: {
    division: "Division",
    district: "District",
    thana: "Thana / Upazila",
    currentValue: (value) => `${value} (current)`,
    routeErrorTitle: "Could not load page",
    routeErrorMessage: "Something went wrong on this page. Go to another page from the menu or try again.",
    pageCrashedTitle: "Page crashed",
    pageCrashedMessage: "Reload the page or go back and try again.",
    errorDefaultMessage: "Please try again.",
    retry: "Retry",
    confirmQuestion: "Are you sure?",
    pleaseWait: "Please wait...",
    // ProgressOverlay
    progressPercentDone: (p: string) => `${p}% complete`,
    progressStepsDone: (done: string, total: string) => `${done} of ${total} steps done`,
    progressStepsLeft: (n: string) => `${n} step(s) left`,
    progressAllDone: "All steps complete",
    progressDoNotClose: "Please do not close or refresh this page",
    progressFailedStep: "This step failed",
    onlyBangla: "Write in Bangla only",
    onlyArabic: "Write in Arabic only",
    onlyEnglish: "Write in English only",
    tenantDeletedHeading: "This account is no longer active",
    tenantSuspendedHeading: "This account is temporarily paused",
    tenantDeletedText:
      "This {{institution}} account is currently closed. To reactivate it or learn more, please contact our support team.",
    tenantSuspendedText:
      "Service for your {{institution}} account has been temporarily paused. Please contact our support team to restore access.",
    loginWithOther: "Log in with another {{institution}}",
    enableLight: "Switch to light mode",
    enableDark: "Switch to dark mode",
    lightMode: "Light mode",
    darkMode: "Dark mode",
    day: "Day",
    month: "Month",
    year: "Year",
    notAvailable: "N/A",
    breadcrumb: "Breadcrumb",
  },
});
