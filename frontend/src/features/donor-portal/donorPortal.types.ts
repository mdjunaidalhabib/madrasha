/** দাতা সদস্য পোর্টাল (donor member portal) - API shapes for `/api/donor-portal`.
 * Money = number, dates = "YYYY-MM-DD", months = "YYYY-MM". Field names follow
 * the admin statement/receipt shapes (admin/src/features/donor-member). */

import type { DonationMethod } from "@madrasha/shared-ui/src/website/donations";

export type DonorFrequency = "MONTHLY" | "QUARTERLY" | "YEARLY" | "ONE_TIME";
export type DonorMemberStatus = "ACTIVE" | "INACTIVE" | "DECEASED" | "CANCELLED";
export type DonorPeriodStatus = "PAID" | "PARTIAL" | "DUE" | "WAIVED" | "ADVANCE";
export type DonorClaimStatus = "PENDING" | "APPROVED" | "REJECTED";
export type DonorClaimMethod = "bkash" | "nagad" | "rocket" | "bank" | "other";
export const DONOR_CLAIM_METHODS: DonorClaimMethod[] = ["bkash", "nagad", "rocket", "bank", "other"];

export type DonorRef = { id: number; name: string };

export type DonorMemberCard = {
  memberNo: number;
  name: string;
  photoUrl: string | null;
  status: DonorMemberStatus;
  type: DonorRef | null;
  pledge: { amount: number; frequency: DonorFrequency } | null;
  totalDue: number;
  advanceBalance: number;
  lastPaidOn: string | null;
  area: DonorRef | null;
};

export type DonorPortalMethod = DonationMethod | (Omit<DonationMethod, "type"> & { type: string });

export type DonorPortalConfig = {
  enabled: boolean;
  allowOnlineClaim: boolean;
  payInstructions: string | null;
  madrasa: { name: string; logoUrl: string | null } | null;
  methods: DonorPortalMethod[];
};

export type DonorLoginResult = {
  token: string;
  mustChangePassword: boolean;
  phone: string;
  members: DonorMemberCard[];
};

export type DonorMe = { phone: string; members: DonorMemberCard[] };

export type DonorPledge = {
  id: number;
  amount: number;
  frequency: DonorFrequency;
  startMonth: string;
  endMonth: string | null;
};

export type DonorTotals = {
  pledged: number;
  paid: number;
  waived: number;
  totalDue: number;
  advanceBalance: number;
  /** Phase 3: imported (পুরনো দান) payments - never allocated to periods. */
  legacyPaid?: number;
};

export type DonorPeriod = {
  periodStart: string;
  label: string;
  amount: number;
  paid: number;
  status: DonorPeriodStatus;
};

export type DonorPortalPayment = {
  id: number;
  receiptNo: string;
  amount: number;
  paidOn: string;
  method: string | null;
  source?: "OFFICE" | "PORTAL" | "IMPORT";
  legacy?: boolean;
};

export type DonorWaiver = { id: number; periodStart: string; reason: string };

export type DonorPortalStatement = {
  member: {
    memberNo: number;
    name: string;
    photoUrl?: string | null;
    status?: DonorMemberStatus;
    type?: DonorRef | null;
    currentPledge?: DonorPledge | null;
  };
  pledges?: DonorPledge[];
  periods: DonorPeriod[];
  payments: DonorPortalPayment[];
  waivers: DonorWaiver[];
  totals: DonorTotals;
};

export type DonorReceipt = {
  receiptNo: string;
  paidOn: string;
  amount: number;
  amountInWords?: string;
  member: { memberNo: number; name: string; phone: string | null; address: string | null };
  periodsCovered: string[];
  method: string | null;
  fundName: string | null;
  categoryName: string | null;
  totalDueAfter: number;
  advanceAfter: number;
  bookReceiptNo?: number | null;
  bookNo?: string | null;
  collectorName?: string | null;
};

export type DonorClaim = {
  id: number;
  memberNo: number;
  memberName: string;
  amount: number;
  method: string;
  senderNumber: string | null;
  trxId: string | null;
  paidOn: string;
  note: string | null;
  status: DonorClaimStatus;
  rejectReason: string | null;
  createdAt: string;
  receiptNo: string | null;
  paymentId: number | null;
};

export type DonorClaimBody = {
  amount: number;
  method: DonorClaimMethod;
  senderNumber?: string;
  trxId?: string;
  paidOn: string;
  note?: string;
};
