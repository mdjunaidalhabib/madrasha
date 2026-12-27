import type { PlanGroupInfo } from "@madrasha/shared-ui/src/components/plans/planGroups";
import api from "./adminApi";
import type { PlanCardData } from "@madrasha/shared-ui/src/components/plans/PlanCard";

export type PlanDisplayFields = {
  nameBn: string | null;
  tagline: string | null;
  taglineBn: string | null;
  renewalPrice: number | null;
  extraStudentPriceFirst: number | null;
  extraStudentPriceRenewal: number | null;
  sortOrder: number;
  accentColor: string | null;
  showOnLanding: number;
  isFeatured: number;
};
export type AdminPlan = PlanCardData &
  Partial<PlanDisplayFields> & {
    id: number;
    userLimit?: number | null;
    durationDays: number;
    isActive: number | boolean;
    regBlocks?: { divisionId: number; blockSize: number }[];
    /** Display group (Starter … Max); null = ungrouped. */
    groupId?: number | null;
    group?: PlanGroupInfo | null;
  };
export type PlanDefaults = Omit<AdminPlan, "id"> & { userLimit: null };
export async function getPlanDefaults(
  id: number,
): Promise<PlanDefaults | null> {
  return (await api.get(`/super/plans/${id}/defaults`)).data.data;
}
export async function updatePlanDisplay(
  id: number,
  patch: Partial<PlanDisplayFields>,
): Promise<{ warnings?: string[] }> {
  return (await api.put(`/super/plans/${id}`, patch)).data;
}

export type SubscriptionSnapshot = {
  subscription_id: number | null;
  plan_name: string | null;
  plan_name_bn: string | null;
  cycle: "FIRST" | "RENEWAL" | null;
  start_date: string | null;
  end_date: string | null;
  price_paid: number | null;
  price: number | null;
  renewal_price: number | null;
  next_renewal_price: number | null;
  /** Net fee of the term, the fee before its discount, the discount, the due. */
  agreed_amount: number | null;
  base_fee: number | null;
  discount_amount: number;
  due_amount: number | null;
  plan_status: string;
  student_limit: number;
  usage: { students: number; users: number };
  /** Student-limit alert/enforcement (backend shared/subscription/student-limit.ts). */
  student_capacity?: {
    limit: number | null;
    used: number;
    remaining: number | null;
    percent: number | null;
    level: "OK" | "WARN_10" | "WARN_5" | "FULL" | "OVER";
    enforced: boolean;
    exempt_until: string | null;
  };
  days_remaining: number | null;
  days_since_expiry: number | null;
  retention_warning_days: number;
  retention_notice: string;
  over_limit: {
    extra_students: number;
    extra_charge: number;
    upgrade_to: { plan_name: string; charge: number } | null;
    recommended: "EXTRA" | "UPGRADE";
  } | null;
  refund: { eligible: boolean; until: string | null; amount: number };
  payments: {
    id: number;
    subscription_id: number | null;
    amount: number | null;
    method: string | null;
    status: string | null;
    date: string;
  }[];
  custom_domain: {
    domain: string;
    end_date: string;
    is_active: boolean;
  } | null;
  custom_domain_prices: { firstYear: number; renewal: number };
};
export async function getSubscription(
  id: number,
): Promise<SubscriptionSnapshot> {
  return (await api.get(`/super/madrasas/${id}`)).data.data.subscription;
}
export async function cancelSubscription(id: number, subscriptionId: number) {
  return (
    await api.post(
      `/super/madrasas/${id}/subscriptions/${subscriptionId}/cancel-refund`,
    )
  ).data;
}
export async function recordSubscriptionPayment(id: number, subscriptionId: number, payload: { amount: number; payment_method?: string; transaction_id?: string }) {
  return (await api.post(`/super/madrasas/${id}/subscriptions/${subscriptionId}/payments`, payload)).data;
}
export async function editSubscriptionPayment(id: number, subscriptionId: number, paymentId: number, payload: { amount: number; payment_method: string; payment_date?: string }) {
  return (await api.patch(`/super/madrasas/${id}/subscriptions/${subscriptionId}/payments/${paymentId}`, payload)).data;
}
type Change<T> = { from: T; to: T };
export type HistoryPayment = {
  id: number;
  subscription_id: number | null;
  amount: number;
  method: string | null;
  transaction_id: string | null;
  status: string | null;
  date: string;
  edits: { at: string; amount?: Change<number>; method?: Change<string | null>; date?: Change<string> }[];
};
export type PaymentHistoryTerm = {
  id: number;
  plan_name: string;
  plan_name_bn: string | null;
  cycle: "FIRST" | "RENEWAL";
  start_date: string | null;
  end_date: string | null;
  /** Already taken off `total`. */
  discount: number;
  total: number;
  paid: number;
  refunded_at: string | null;
  refund_amount: number | null;
  payments: HistoryPayment[];
};
export type PaymentHistoryData = { terms: PaymentHistoryTerm[]; unlinked: HistoryPayment[] };
/** Every payment of an institution, grouped by term (newest term first). */
export async function getPaymentHistory(id: number): Promise<PaymentHistoryData> {
  return (await api.get(`/super/madrasas/${id}/subscriptions/payments`)).data.data;
}
export type ExpiredSubscription = {
  id: number;
  name: string;
  endDate: string;
  daysSinceExpiry: number;
  studentCount: number;
};
export async function getExpiredSubscriptions(): Promise<
  ExpiredSubscription[]
> {
  return (await api.get("/super/madrasas/expired")).data.data;
}
export type DomainSubscription = {
  id: number;
  domain: string;
  amountPaid: number;
  startDate: string;
  endDate: string;
  isActive: number;
  registeredInNameOf: "institution" | "platform";
  expired: boolean;
};
export type DomainDraft = {
  domain: string;
  amountPaid?: number;
  startDate: string;
  endDate: string;
  isActive: 0 | 1;
  registeredInNameOf: "institution" | "platform";
};
export async function getDomainSubscriptions(
  id: number,
): Promise<DomainSubscription[]> {
  return (await api.get(`/super/madrasas/${id}/domain-subscriptions`)).data
    .data;
}
export async function saveDomainSubscription(
  id: number,
  draft: DomainDraft,
  domainId?: number,
) {
  return domainId
    ? (
        await api.put(
          `/super/madrasas/${id}/domain-subscriptions/${domainId}`,
          draft,
        )
      ).data
    : (await api.post(`/super/madrasas/${id}/domain-subscriptions`, draft))
        .data;
}
export async function removeDomainSubscription(id: number, domainId: number) {
  return (
    await api.delete(`/super/madrasas/${id}/domain-subscriptions/${domainId}`)
  ).data;
}
