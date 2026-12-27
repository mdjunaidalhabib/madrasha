import { SubscriptionPurchaseDto } from "./subscriptions.dto";
export interface CreateMadrasaRequestDto extends SubscriptionPurchaseDto {
  name: string;
  address?: string;
  slug?: string;
  phone?: string;
  plan_id?: number | string;
  student_limit?: number | string;
  user_limit?: number | string;
  duration_days?: number | string;
  /** Plan's real start date (YYYY-MM-DD) - super admin can backdate this for
   * madrasas that were already subscribed before being entered into the
   * system. Defaults to today when omitted. */
  start_date?: string;
  divisions?: unknown;
  modules?: unknown;
  classes?: unknown;
  books?: unknown;
  /** MADRASA (default) | SCHOOL | COLLEGE | KINDERGARTEN. */
  institution_type?: string;
  /** "bn" | "en"; null/"" = the institution type default. */
  default_language?: string | null;
  /** "FULL" (default) | "WEBSITE_ONLY" - website-only ignores divisions/
   * modules/classes/books and skips academic seeding. */
  service_package?: string;
  default_users?: Array<{ role: string; name?: string; email: string; password: string }>;
}

export interface UpdateMadrasaRequestDto extends SubscriptionPurchaseDto {
  name?: string;
  slug?: string;
  address?: string;
  phone?: string;
  student_limit?: number | string;
  user_limit?: number | string;
  is_active?: unknown;
  website_status?: string;
  /** Hostname only (no protocol/path), e.g. "www.example.com" - null/"" clears it. */
  custom_domain?: string | null;
  admin_domain?: string | null;
  institution_type?: string;
  default_language?: string | null;
  /** Omitted = unchanged. WEBSITE_ONLY forces the website modules and ignores
   * divisions/modules/classes/books; WEBSITE_ONLY -> FULL is an upgrade. */
  service_package?: string;
  plan_id?: number | string;
  /** See CreateMadrasaRequestDto.start_date. */
  start_date?: string;
  /** Start day + number of days of the term; the end date is worked out from
   * them. Applies to the current term, or to the one this request purchases. */
  subscription_term?: { start_date?: unknown; days?: unknown };
  divisions?: unknown;
  modules?: unknown;
  classes?: unknown;
  books?: unknown;
}

export interface AssignPlanRequestDto extends SubscriptionPurchaseDto {
  plan_id: number | string;
  /** See CreateMadrasaRequestDto.start_date. */
  start_date?: string;
}

export interface CreateMadrasaUserRequestDto {
  name: string;
  email: string;
  password: string;
  role_id: number | string;
}

