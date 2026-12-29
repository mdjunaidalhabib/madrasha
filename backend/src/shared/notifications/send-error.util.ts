import { t } from "../i18n";

/** Gateway/SMTP replies that blame the recipient, the one thing staff can fix. */
const BAD_NUMBER = /(invalid|wrong|incorrect).{0,20}(number|msisdn|mobile|phone|contact)|(number|msisdn|mobile|phone|contact)\S*\s.{0,12}(invalid|not valid|incorrect)/i;
/** Our own English texts (billing gate), written for staff already. */
const OWN_ENGLISH = /^(Your (SMS|email) balance|Billing check failed)/i;

/**
 * The failure reason institution staff may see. The raw provider text (e.g.
 * "Gateway error 301: Failed for low balance", which is about OUR gateway
 * account, not theirs) stays in the database and the super admin's view.
 * Texts we wrote ourselves pass through; anything unknown gets the general one.
 */
export const publicSendError = (raw: string | null | undefined, channel: "SMS" | "EMAIL" = "SMS"): string | null => {
  const text = raw?.trim();
  if (!text) return null;
  const technical = /^Gateway (error|responded)/i.test(text);
  if (!technical && (/[\u0980-\u09FF]/.test(text) || OWN_ENGLISH.test(text))) return text;
  if (channel === "EMAIL") {
    return t({
      bn: "সাময়িক কারিগরি কারণে ইমেইলটি পাঠানো যায়নি। টাকা কাটা হয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।",
      en: "The email could not be sent due to a temporary technical issue. You were not charged. Please try again later.",
    });
  }
  if (BAD_NUMBER.test(text)) {
    return t({
      bn: "মোবাইল নম্বরটি সঠিক নয়। টাকা কাটা হয়নি। নম্বরটি যাচাই করুন।",
      en: "The mobile number is not valid. You were not charged. Please check the number.",
    });
  }
  return t({
    bn: "সাময়িক কারিগরি কারণে SMS পাঠানো যায়নি। টাকা কাটা হয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।",
    en: "The SMS could not be sent due to a temporary technical issue. You were not charged. Please try again later.",
  });
};
