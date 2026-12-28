/** Browser copy of backend/src/shared/utils/sms-segment.util.ts, for live
 * estimates while typing. The backend still decides the real charge. */
const GSM_BASIC = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà",
);
const GSM_EXTENDED = new Set("^{}\\[~]|€");

export interface SmsLength {
  length: number;
  /** Characters that fit in one SMS (70 with Bangla, 160 without). */
  singleLimit: number;
  segments: number;
}

export const analyzeSms = (text: string): SmsLength => {
  let septets = 0;
  let unicode = false;
  for (const ch of text) {
    if (GSM_BASIC.has(ch)) septets += 1;
    else if (GSM_EXTENDED.has(ch)) septets += 2;
    else {
      unicode = true;
      break;
    }
  }
  const length = unicode ? text.length : septets;
  const [singleLimit, multiLimit] = unicode ? [70, 67] : [160, 153];
  const segments = length === 0 ? 0 : length <= singleLimit ? 1 : Math.ceil(length / multiLimit);
  return { length, singleLimit, segments };
};

/** Same {placeholder} rule as the backend: unknown ones stay as typed. */
export const fillTemplate = (template: string, vars?: Record<string, string | number>) =>
  vars ? template.replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key]) : match)) : template;
