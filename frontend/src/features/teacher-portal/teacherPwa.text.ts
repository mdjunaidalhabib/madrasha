import { defineText } from "@madrasha/shared-ui/src/i18n";

/** Same keys as guardianPwaText - GuardianAppInstall picks one by portal. */
export const teacherPwaText = defineText({
  bn: {
    installTitle: "শিক্ষক অ্যাপ ইনস্টল করুন",
    installDescription: "হোম স্ক্রিন থেকে সহজেই নম্বর এন্ট্রি, রুটিন ও হাজিরা দেখুন।",
    install: "অ্যাপ ইনস্টল",
    installing: "অপেক্ষা করুন…",
    installed: "ইনস্টল করা আছে",
    alreadyInstalledHelp: "হোম স্ক্রিন বা অ্যাপ তালিকা থেকে শিক্ষক অ্যাপটি খুলুন।",
    notReady: "অ্যাপ ইনস্টলের তথ্য এখনো প্রস্তুত হয়নি। কিছুক্ষণ পরে আবার চেষ্টা করুন। সমস্যা থাকলে প্রতিষ্ঠানের কর্তৃপক্ষকে অ্যাপের নাম ও লোগোর সেটিং পরীক্ষা করতে বলুন।",
    iosInstructions: "Safari-তে এই পেজ খুলুন। Share বাটনে চাপুন, তারপর Add to Home Screen বেছে নিয়ে Add চাপুন।",
    browserInstructions: "ব্রাউজারের মেনু খুলে Install app বা Add to Home screen অপশন থাকলে সেটি বেছে নিন এবং নিশ্চিত করুন।",
    installHelp: "অপশন না দেখালে Chrome, Edge বা Safari-তে পেজটি খুলে আবার চেষ্টা করুন। আগে ইনস্টল করা থাকলে হোম স্ক্রিন বা অ্যাপ তালিকা থেকে খুলুন।",
    installError: "ইনস্টল করার অনুরোধ খোলা যায়নি। নিচের নির্দেশনা অনুসরণ করুন।",
    title: "শিক্ষক পোর্টাল",
    description: "শিক্ষকদের জন্য নম্বর এন্ট্রি, ক্লাস রুটিন, হাজিরা, ছুটি ও বেতন স্লিপের অ্যাপ।",
  },
  en: {
    installTitle: "Install the teacher app",
    installDescription: "Enter marks and check your routine and attendance from your home screen.",
    install: "Install app",
    installing: "Please wait…",
    installed: "Installed",
    alreadyInstalledHelp: "Open the teacher app from your home screen or app list.",
    notReady: "App installation details are not ready yet. Try again shortly. If this continues, ask your institution to check the app name and logo settings.",
    iosInstructions: "Open this page in Safari. Tap Share, choose Add to Home Screen, then tap Add.",
    browserInstructions: "Open your browser menu, choose Install app or Add to Home screen if available, and confirm.",
    installHelp: "If the option is missing, open this page in Chrome, Edge or Safari and try again. If already installed, open it from your home screen or app list.",
    installError: "The installation prompt could not open. Follow the instructions below.",
    title: "Teacher Portal",
    description: "A teacher app for marks entry, class routine, attendance, leave and payslips.",
  },
});
