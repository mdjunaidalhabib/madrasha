import api from "./api";

/**
 * Billing API bindings: prepaid SMS/Email balance in Taka.
 */

export type BillingChannel = "SMS" | "EMAIL";
export type PurchaseRequestStatus = "PENDING" | "APPROVED" | "REJECTED";
export type BillingTransactionType =
  | "PACKAGE_PURCHASE"
  | "RECHARGE"
  | "RENEWAL"
  | "USAGE"
  | "REFUND"
  | "MANUAL_CREDIT"
  | "MANUAL_DEDUCTION";
export type MessageUsageStatus = "PENDING" | "SENT" | "DELIVERED" | "FAILED" | "REJECTED";
export type SmsEncoding = "GSM_7" | "UNICODE";

export interface MessagePackage {
  id: number;
  channel: BillingChannel;
  name: string;
  description: string | null;
  price: string;
  currency: string;
  /** Taka added to the balance; above `price` = bonus. */
  balanceAmount: string;
  isActive: boolean;
}

export interface SubscriptionSummaryDto {
  channel: BillingChannel;
  /** Enough balance for at least one message. */
  canSend: boolean;
  balance: number;
  totalAdded: number;
  totalSpent: number;
  pricePerUnit: number;
  /** About how many messages the balance covers (null when they are free). */
  approxUnits: number | null;
  isLowBalance: boolean;
  minRecharge: number;
  packageName: string | null;
}

export interface SmsPreviewResult {
  encoding: SmsEncoding;
  characterCount: number;
  effectiveLength: number;
  segmentCount: number;
  pricePerSegment: string;
  estimatedCost: string;
  balance: string;
}

export interface BillingTransaction {
  id: number;
  channel: BillingChannel;
  type: BillingTransactionType;
  packageId: number | null;
  amount: string | null;
  balanceDelta: string | null;
  balanceAfterAmount: string | null;
  /** Only on rows from before the Taka balance (balanceDelta null). */
  creditDelta: number;
  note: string | null;
  createdAt: string;
  package: { id: number; name: string } | null;
}

export interface MessageUsageLog {
  id: number;
  channel: BillingChannel;
  recipient: string;
  encoding: SmsEncoding | null;
  characterCount: number | null;
  segmentCount: number | null;
  pricePerUnit: string;
  totalCost: string;
  provider: string | null;
  providerMessageId: string | null;
  status: MessageUsageStatus;
  failureReason: string | null;
  createdAt: string;
}

export interface MessagePurchaseRequest {
  id: number;
  channel: BillingChannel;
  status: PurchaseRequestStatus;
  amount: string;
  paymentMethodLabel: string | null;
  transactionRef: string | null;
  note: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  package: { id: number; name: string; channel: BillingChannel } | null;
}

export const billingApi = {
  getPackages: (channel: BillingChannel) =>
    api.get<{ data: MessagePackage[] }>("/billing/packages", { params: { channel } }),

  getSubscriptions: () => api.get<{ data: SubscriptionSummaryDto[] }>("/billing/subscriptions"),

  getSubscription: (channel: BillingChannel) =>
    api.get<{ data: SubscriptionSummaryDto }>("/billing/subscription", { params: { channel } }),

  previewSms: (message: string) =>
    api.post<{ data: SmsPreviewResult }>("/billing/sms/preview", { message }),

  getTransactions: (params?: { channel?: BillingChannel; limit?: number }) =>
    api.get<{ data: BillingTransaction[] }>("/billing/transactions", { params }),

  getUsage: (params?: { channel?: BillingChannel; limit?: number }) =>
    api.get<{ data: MessageUsageLog[] }>("/billing/usage", { params }),

  createPurchaseRequest: (payload: {
    channel: BillingChannel;
    /** Omit packageId to recharge any `amount`. */
    packageId?: number;
    amount?: number;
    paymentMethodLabel?: string;
    transactionRef?: string;
    note?: string;
  }) => api.post<{ data: MessagePurchaseRequest }>("/billing/purchase-requests", payload),

  getPurchaseRequests: (params?: { limit?: number }) =>
    api.get<{ data: MessagePurchaseRequest[] }>("/billing/purchase-requests", { params }),
};
