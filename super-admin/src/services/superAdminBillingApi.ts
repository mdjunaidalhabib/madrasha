import api, { cachedGet } from "./adminApi";

export type BillingChannel = "SMS" | "EMAIL";

export type MessagePackage = {
  id: number;
  channel: BillingChannel;
  name: string;
  description?: string | null;
  price: string;
  currency: string;
  /** Taka added to the balance; above `price` = bonus. */
  balanceAmount: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ChannelPricing = {
  channel: BillingChannel;
  sellingPrice: string;
  providerCost: string;
  lowBalanceThreshold: string;
  minRecharge: string;
};

export type PurchaseRequestStatus = "PENDING" | "APPROVED" | "REJECTED";

export type PurchaseRequest = {
  id: number;
  channel: BillingChannel;
  status: PurchaseRequestStatus;
  amount: string;
  paymentMethodLabel: string | null;
  transactionRef?: string | null;
  note?: string | null;
  reviewNote?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  madrasa: {
    id: number;
    name: string;
    slug: string;
    /** Only the frozen balances. */
    messageSubscriptions?: { channel: BillingChannel; freezeNote: string | null }[];
  };
  /** Taka the approval adds; null on requests from before the Taka balance. */
  balanceAmount: string | null;
  /** null = any-amount recharge. */
  package: { id: number; name: string; channel: BillingChannel; price?: string; balanceAmount?: string } | null;
};

export type BillingReport = {
  channel: BillingChannel;
  /** Taka institutions paid in (recharges + packages); not income until used. */
  received: string;
  /** Balance used on sent messages: the actual sales. */
  revenue: string;
  /** Messages actually sent (SMS parts / emails). */
  totalUnits: number;
  /** Taka institutions still hold. */
  totalBalance: string;
  activeWallets: number;
  providerCostTotal: string;
  profit: string;
  today: { count: number; units: number; cost: string };
  month: { count: number; units: number; cost: string };
  lowBalanceMadrasas: { madrasaId: number; name: string; slug: string; balance: string }[];
};

const BASE = "/super/message-billing";

/* =========================
   PACKAGES
========================= */

export async function listPackages(channel?: BillingChannel) {
  const res = await cachedGet(`${BASE}/packages`, { params: channel ? { channel } : undefined });
  return res.data;
}

export async function createPackage(payload: {
  channel: BillingChannel;
  name: string;
  description?: string;
  price: number;
  balanceAmount: number;
}) {
  const res = await api.post(`${BASE}/packages`, payload);
  return res.data;
}

export async function updatePackage(
  id: number,
  payload: Partial<{
    channel: BillingChannel;
    name: string;
    description: string;
    price: number;
    balanceAmount: number;
  }>,
) {
  const res = await api.put(`${BASE}/packages/${id}`, payload);
  return res.data;
}

export async function togglePackage(id: number) {
  const res = await api.patch(`${BASE}/packages/${id}/toggle`);
  return res.data;
}

export async function deletePackage(id: number) {
  const res = await api.delete(`${BASE}/packages/${id}`);
  return res.data;
}

/* =========================
   PRICING
========================= */

export async function listPricing() {
  const res = await cachedGet(`${BASE}/pricing`);
  return res.data;
}

export async function updatePricing(
  channel: BillingChannel,
  payload: Partial<{ sellingPrice: number; providerCost: number; lowBalanceThreshold: number; minRecharge: number }>,
) {
  const res = await api.put(`${BASE}/pricing/${channel}`, payload);
  return res.data;
}

export async function setMadrasaPricingOverride(
  channel: BillingChannel,
  madrasaId: number,
  sellingPrice: number,
) {
  const res = await api.put(`${BASE}/pricing/${channel}/madrasas/${madrasaId}`, { sellingPrice });
  return res.data;
}

export async function deleteMadrasaPricingOverride(channel: BillingChannel, madrasaId: number) {
  const res = await api.delete(`${BASE}/pricing/${channel}/madrasas/${madrasaId}`);
  return res.data;
}

/* =========================
   PURCHASE REQUESTS
========================= */

export async function listPurchaseRequests(params?: {
  status?: PurchaseRequestStatus;
  limit?: number;
}) {
  const res = await cachedGet(`${BASE}/purchase-requests`, { params });
  return res.data;
}

/** `amount` is accepted only while the request is pending; the same Taka is added to the balance. */
export async function updatePurchaseRequest(
  id: number,
  payload: Partial<{ amount: number; paymentMethodLabel: string; transactionRef: string; note: string }>,
) {
  const res = await api.patch(`${BASE}/purchase-requests/${id}`, payload);
  return res.data;
}

/** Rejected -> pending again. */
export async function reopenPurchaseRequest(id: number) {
  const res = await api.post(`${BASE}/purchase-requests/${id}/reopen`);
  return res.data;
}

export async function approvePurchaseRequest(id: number, reviewNote?: string) {
  const res = await api.post(`${BASE}/purchase-requests/${id}/approve`, { reviewNote });
  return res.data;
}

export async function rejectPurchaseRequest(id: number, reviewNote?: string) {
  const res = await api.post(`${BASE}/purchase-requests/${id}/reject`, { reviewNote });
  return res.data;
}

/* =========================
   MADRASA BILLING (support/inspect + manual balance change)
========================= */

/** `delta` is in Taka and can only add. */
export async function manualCredit(
  madrasaId: number,
  payload: { channel: BillingChannel; delta: number; note?: string },
) {
  const res = await api.post(`${BASE}/madrasas/${madrasaId}/manual-credit`, payload);
  return res.data;
}

/** Frozen: the balance stays but the institution cannot send from it. */
export async function setBalanceFrozen(madrasaId: number, frozen: boolean, payload: { channel: BillingChannel; note?: string }) {
  const res = await api.post(`${BASE}/madrasas/${madrasaId}/${frozen ? "freeze" : "unfreeze"}`, payload);
  return res.data;
}

export type MessageWallet = { channel: BillingChannel; balance: string; frozenAt: string | null; freezeNote: string | null };

/** Never cached: the balance falls with every message sent. */
export async function getMadrasaBillingSubscriptions(madrasaId: number) {
  const res = await api.get(`${BASE}/madrasas/${madrasaId}/subscriptions`);
  return res.data;
}

export async function getMadrasaBillingUsage(madrasaId: number) {
  const res = await cachedGet(`${BASE}/madrasas/${madrasaId}/usage`);
  return res.data;
}

export async function getMadrasaBillingTransactions(madrasaId: number) {
  const res = await cachedGet(`${BASE}/madrasas/${madrasaId}/transactions`);
  return res.data;
}

/* =========================
   REPORTS
========================= */

export async function getBillingReport(channel: BillingChannel) {
  const res = await cachedGet(`${BASE}/reports`, { params: { channel } });
  return res.data;
}
