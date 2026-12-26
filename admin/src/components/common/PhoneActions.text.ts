import { defineText } from "@madrasha/shared-ui/src/i18n";

export const phoneActionsText = defineText({
  bn: {
    copied: (phone: string) => `${phone} নম্বর কপি হয়েছে`,
    copyFailed: "নম্বর কপি করা যায়নি",
    copyAria: (phone: string) => `${phone} নম্বর কপি করুন`,
    callAria: (phone: string) => `${phone} নম্বরে কল করুন`,
    whatsappAria: (phone: string) => `${phone} নম্বরে WhatsApp খুলুন`,
  },
  en: {
    copied: (phone: string) => `${phone} copied`,
    copyFailed: "Could not copy the number",
    copyAria: (phone: string) => `Copy ${phone}`,
    callAria: (phone: string) => `Call ${phone}`,
    whatsappAria: (phone: string) => `Open WhatsApp for ${phone}`,
  },
});
