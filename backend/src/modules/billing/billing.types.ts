import { NotificationChannel } from "@prisma/client";

export type BillingChannel = NotificationChannel; // "SMS" | "EMAIL"

export const BILLING_CHANNELS: BillingChannel[] = ["SMS", "EMAIL"];

export const isBillingChannel = (value: unknown): value is BillingChannel =>
  value === "SMS" || value === "EMAIL";

export type PerformedByType = "SUPER_ADMIN" | "ADMIN" | "SYSTEM";

/** One channel's prepaid wallet. Money is in Taka. */
export interface SubscriptionSummaryDto {
  channel: BillingChannel;
  /** Enough balance for at least one message. */
  canSend: boolean;
  balance: number;
  totalAdded: number;
  totalSpent: number;
  /** This institution's price of one SMS part / one email. */
  pricePerUnit: number;
  /** About how many messages the balance covers (null when they are free). */
  approxUnits: number | null;
  isLowBalance: boolean;
  minRecharge: number;
  packageName: string | null;
}
