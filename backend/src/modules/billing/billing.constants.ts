import { BillingChannel } from "./billing.types";

export const CHANNEL_LABEL_BN: Record<BillingChannel, string> = {
  SMS: "SMS",
  EMAIL: "ইমেইল",
};

/** Kept centralized so both the pre-check and the atomic-deduct failure path
 * return identical user-facing messages. */
export const balanceMessages = (channel: BillingChannel) => {
  const label = CHANNEL_LABEL_BN[channel];
  return {
    empty: `আপনার ${label} ব্যালেন্সে টাকা নেই। অনুগ্রহ করে রিচার্জ করুন।`,
    frozen: `আপনার ${label} ব্যালেন্স সাময়িকভাবে ফ্রিজ করা আছে। বিস্তারিত জানতে সাপোর্ট টিমের সাথে যোগাযোগ করুন।`,
    insufficient: `আপনার ${label} ব্যালেন্স যথেষ্ট নয়। অনুগ্রহ করে রিচার্জ করুন।`,
  };
};

/** All in Taka; used until Super Admin saves the channel's pricing. */
export const DEFAULT_SELLING_PRICE = 0.5;
export const DEFAULT_PROVIDER_COST = 0;
export const DEFAULT_LOW_BALANCE_THRESHOLD = 50;
export const DEFAULT_MIN_RECHARGE = 100;

/** Guards against a typo such as an extra zero or two. */
export const MAX_RECHARGE = 1_000_000;
