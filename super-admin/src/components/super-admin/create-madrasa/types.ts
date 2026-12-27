import type { InstitutionType, Lang } from "@madrasha/shared-ui/src/i18n";
import type { ServicePackage } from "../../../services/superAdminApi";

export type UserRole = "muhtamim" | "talimat" | "accountant";

export type DefaultUserType = {
  role: UserRole;
  name: string;
  email: string;
  password: string;
};

export type CreateMadrasaPayload = {
  /* ========================
  Madrasa Info
  ======================== */
  name: string;
  slug: string;
  address?: string;
  phone?: string;
  institution_type: InstitutionType;
  /** null = the institution type's own default language. */
  default_language: Lang | null;
  /** WEBSITE_ONLY: backend ignores divisions/classes/books and forces the website modules. */
  service_package: ServicePackage;

  /* ========================
  Plan
  ======================== */
  plan_id: number;
  student_limit: number;
  user_limit: number;
  duration_days: number;
  start_date: string;
  amount_paid?: number;
  /** Taken off the plan price for this term. */
  discount_amount?: number;

  /* ========================
  System Setup
  ======================== */
  divisions: number[];
  modules: number[];
  classes: number[];
  books: number[];

  /* ========================
  Default Users
  ======================== */
  default_users: DefaultUserType[];
};
