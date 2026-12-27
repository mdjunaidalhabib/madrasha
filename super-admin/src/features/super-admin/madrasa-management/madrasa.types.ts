import type { InstitutionType, Lang } from "@madrasha/shared-ui/src/i18n";
import type { AdminPlan, SubscriptionSnapshot } from "../../../services/subscriptionApi";
import type { ServicePackage } from "../../../services/superAdminApi";

/** Enrolled students + active teachers/staff/login users (list rows). */
export type MadrasaPeopleCounts = {
  students: number;
  /** বহিষ্কৃত (is_active 0). */
  expelled: number;
  teachers: number;
  staff: number;
  users: number;
};

export type Madrasa = {
  id: number;
  madrasa_no?: number | null;
  name: string;
  slug: string;
  is_active: number;
  /** Set while suspended by a super admin (null for older rows / active). */
  suspension?: { reason: string | null; note: string | null; since: string | null } | null;
  plan_id?: number | null;
  plan_name: string | null;
  student_limit: number;
  user_limit: number;
  website_status?: string;
  custom_domain?: string | null;
  admin_domain?: string | null;
  address?: string | null;
  phone?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  /** Current term's plan fee, discount, net fee and amount paid (detail page only). */
  term_base_fee?: number | null;
  term_discount?: number;
  term_fee?: number | null;
  term_paid?: number | null;
  institution_type?: InstitutionType;
  /** Effective default language (list rows resolve the type default). */
  default_language?: Lang;
  /** FULL = management software + website; WEBSITE_ONLY = public website only. */
  service_package?: ServicePackage;
  counts?: MadrasaPeopleCounts;
};

type ActiveSplit = { active: number; inactive: number; total: number };

/** GET /super/madrasas/:id - the detail page's data. */
export type MadrasaDetail = Omit<Madrasa, "default_language" | "plan_name" | "counts"> & {
  /** Raw override; null = the institution type's default. */
  default_language: Lang | null;
  created_at?: string | null;
  subscription?: SubscriptionSnapshot;
  stats: {
    /** inactive = নিষ্ক্রিয় (is_active 2); expelled = বহিষ্কৃত (is_active 0). */
    students: ActiveSplit & { expelled: number; pending: number };
    teachers: ActiveSplit;
    staff: ActiveSplit;
    users: ActiveSplit;
  };
  divisions: number[];
  modules: number[];
};

export type Plan = AdminPlan;
