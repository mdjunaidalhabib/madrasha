import { defineText } from "@madrasha/shared-ui/src/i18n";

/** Suspended-account screen (manual suspension by the super admin, or a
 * lapsed plan seen by staff). Reason + what-to-do only for the account owner. */
export const suspendedText = defineText({
  bn: {
    ownerHeading: "আপনার প্রতিষ্ঠানের সেবা সাময়িকভাবে স্থগিত আছে",
    staffHeading: "সেবা সাময়িকভাবে বন্ধ আছে",
    staffText:
      "এই প্রতিষ্ঠানের সফটওয়্যার সেবা সাময়িকভাবে বন্ধ রয়েছে। বিস্তারিত জানতে প্রতিষ্ঠানের প্রধান বা কর্তৃপক্ষের সাথে যোগাযোগ করুন।",
    since: (date: string) => `স্থগিতের তারিখ: ${date}`,
    reasonLabel: "কারণ",
    reasons: {
      PAYMENT_DUE: "বকেয়া পেমেন্ট",
      OWNER_REQUEST: "প্রতিষ্ঠানের অনুরোধে",
      POLICY_VIOLATION: "ব্যবহার নীতিমালা সংক্রান্ত",
      OTHER: "প্রশাসনিক কারণ",
    } as Record<string, string>,
    nextSteps: {
      PAYMENT_DUE: "বকেয়া পরিশোধ করলেই সাপোর্ট টিম সেবাটি আবার চালু করে দেবে।",
      OWNER_REQUEST: "আপনার অনুরোধে সেবাটি বন্ধ রাখা হয়েছে। আবার চালু করতে চাইলে সাপোর্ট টিমকে জানান।",
      POLICY_VIOLATION:
        "ব্যবহার নীতিমালা সংক্রান্ত একটি বিষয়ে সেবাটি বন্ধ রাখা হয়েছে। বিষয়টি জানতে ও সমাধান করতে সাপোর্ট টিমের সাথে যোগাযোগ করুন।",
      OTHER: "বিস্তারিত জানতে ও সেবা আবার চালু করতে সাপোর্ট টিমের সাথে যোগাযোগ করুন।",
    } as Record<string, string>,
    supportNote: "সাপোর্ট টিমের বার্তা",
    howToResume: "কীভাবে আবার চালু হবে",
    dataSafe: "আপনার সব তথ্য নিরাপদে সংরক্ষিত আছে। সেবা চালু হলে সবকিছু আগের মতোই পাওয়া যাবে।",
    contactSupport: "সাপোর্ট টিমের সাথে যোগাযোগ",
    call: "কল করুন",
    whatsapp: "হোয়াটসঅ্যাপ",
    email: "ইমেইল",
    viewPlan: "প্ল্যান ও পেমেন্ট দেখুন",
    backToNotice: "স্থগিত নোটিশে ফিরে যান",
    checkAgain: "আবার যাচাই করুন",
    checking: "যাচাই হচ্ছে...",
    logout: "লগআউট",
    dismiss: "এখনকার মতো লুকান",
  },
  en: {
    ownerHeading: "Your institution's service is temporarily suspended",
    staffHeading: "Service is temporarily paused",
    staffText:
      "This institution's software service is temporarily paused. Please contact the head of the institution or its authority for details.",
    since: (date: string) => `Suspended on: ${date}`,
    reasonLabel: "Reason",
    reasons: {
      PAYMENT_DUE: "Payment due",
      OWNER_REQUEST: "At the institution's request",
      POLICY_VIOLATION: "Usage policy matter",
      OTHER: "Administrative reason",
    } as Record<string, string>,
    nextSteps: {
      PAYMENT_DUE: "Once the due payment is settled, the support team will turn the service back on.",
      OWNER_REQUEST: "The service was paused at your request. Let the support team know when you want it back on.",
      POLICY_VIOLATION:
        "The service was paused over a usage policy matter. Please contact the support team to learn more and resolve it.",
      OTHER: "Please contact the support team for details and to resume the service.",
    } as Record<string, string>,
    supportNote: "Message from the support team",
    howToResume: "How to resume",
    dataSafe: "All your information is safely stored. Everything will be available as before once service resumes.",
    contactSupport: "Contact the support team",
    call: "Call",
    whatsapp: "WhatsApp",
    email: "Email",
    viewPlan: "View plan & payments",
    backToNotice: "Back to the suspension notice",
    checkAgain: "Check again",
    checking: "Checking...",
    logout: "Log out",
    dismiss: "Hide for now",
  },
});
