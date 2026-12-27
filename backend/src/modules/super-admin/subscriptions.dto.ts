export interface SubscriptionPurchaseDto {
  plan_id?: number | string;
  /** Per-institution term override; omitted uses the plan's configured term. */
  duration_days?: number | string;
  start_date?: string;
  custom_amount?: number | string;
  /** Negotiated discount for the term, taken off the plan fee. */
  discount_amount?: number;
  payment_method?: string;
  transaction_id?: string;
  amount_paid?: number | string;
}
