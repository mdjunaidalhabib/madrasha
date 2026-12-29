import api from "./adminApi";
import type { PurchaseRequest } from "./superAdminBillingApi";

/** SMS management of one institution, from its super-admin profile. */

export type SmsOverview = {
  wallet: {
    canSend: boolean;
    balance: number;
    totalAdded: number;
    totalSpent: number;
    pricePerUnit: number;
    /** How many SMS the balance covers; null when an SMS is free. */
    approxUnits: number | null;
    isLowBalance: boolean;
    isFrozen: boolean;
    freezeNote: string | null;
  };
  /** `custom` = this institution's own price, null = pays the standard one. */
  pricing: { standard: number; custom: number | null };
  sms: { sent: number; failed: number; pending: number };
  auto: { masterEnabled: boolean; enabled: number; total: number };
  pendingRequests: number;
};

export type SmsSetting = { eventKey: string; isEnabled: boolean; template: string; defaultTemplate: string };
export type SmsStatus = "PENDING" | "SENT" | "FAILED";
export type SmsLog = {
  id: number;
  recipient: string;
  message: string;
  status: SmsStatus;
  errorMessage: string | null;
  createdAt: string;
  sentAt: string | null;
};
export type FailedSmsSummary = {
  ids: number[];
  hasMore: boolean;
  smsCount: number;
  pricePerSms: number;
  totalCost: number;
  balance: number;
  isFrozen: boolean;
};
export type SmsTopUp = {
  id: number;
  type: string;
  amount: string | null;
  /** Null on rows from before the Taka balance. */
  balanceDelta: string | null;
  balanceAfterAmount: string | null;
  note: string | null;
  createdAt: string;
  package: { id: number; name: string } | null;
};

const base = (id: number) => `/super/madrasas/${id}/sms`;

// Never cached: balance and history change with every SMS sent.
const get = async <T>(url: string, params?: object, signal?: AbortSignal): Promise<T> =>
  (await api.get<{ data: T }>(url, { params, signal })).data.data;

export const madrasaSmsApi = {
  overview: (id: number) => get<SmsOverview>(`${base(id)}/overview`),
  settings: (id: number) => get<{ masterEnabled: boolean; items: SmsSetting[] }>(`${base(id)}/settings`),
  setMaster: (id: number, enabled: boolean) => api.put(`${base(id)}/master`, { enabled }),
  updateSetting: (id: number, eventKey: string, change: { isEnabled?: boolean; template?: string }) =>
    api.put(`${base(id)}/settings`, { eventKey, ...change }),
  history: (id: number, params: { status?: SmsStatus; q?: string; before?: number }, signal?: AbortSignal) =>
    get<{ rows: SmsLog[]; hasMore: boolean }>(`${base(id)}/history`, params, signal),
  resend: (id: number, logId: number) => api.post(`${base(id)}/history/${logId}/resend`),
  failed: (id: number, days: number) => get<FailedSmsSummary>(`${base(id)}/failed`, { days }),
  /** One batch (max 20). `batchTotal` only on the first: it writes the activity log row. */
  resendFailed: async (id: number, ids: number[], batchTotal?: number) =>
    (
      await api.post<{ data: { sent: number; failed: number; skipped: number; error: string | null } }>(
        `${base(id)}/resend-failed`,
        { ids, batchTotal },
      )
    ).data.data,
  account: (id: number) =>
    get<{ requests: Omit<PurchaseRequest, "madrasa">[]; topUps: SmsTopUp[] }>(`${base(id)}/account`),
};
