import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard, School, Trash2, CreditCard, Globe2,
  Settings, Layers, Wallet, Send, Mail, Tags, BarChart3,
  Link2, Megaphone, Activity, Inbox, Users, Plus, PlayCircle, Building2, TrendingUp, MailCheck,
} from "lucide-react";
import type { NavGroupKey, NavLabelKey } from "./shell.text";

export type NavTone = "teal" | "indigo" | "amber" | "violet" | "sky" | "slate";

export type NavItem = {
  to: string;
  label: NavLabelKey;
  icon: LucideIcon;
  end?: boolean;
  group: NavGroupKey;
};

/**
 * Single source of truth for the super-admin menu. The sidebar, breadcrumbs,
 * command palette, page headers and the dashboard service hub all read it.
 */
export const SUPER_ADMIN_NAV_ITEMS: NavItem[] = [
  { to: "/dashboard", label: "dashboard", icon: LayoutDashboard, end: true, group: "main" },
  { to: "/activity", label: "activity", icon: Activity, group: "main" },
  { to: "/madrasas", label: "institutions", icon: School, end: true, group: "institutions" },
  { to: "/madrasas/new", label: "newInstitution", icon: Plus, end: true, group: "institutions" },
  { to: "/leads", label: "leads", icon: Megaphone, end: true, group: "institutions" },
  { to: "/leads/analytics", label: "leadAnalytics", icon: TrendingUp, end: true, group: "institutions" },
  { to: "/leads/email-log", label: "leadEmailLog", icon: MailCheck, end: true, group: "institutions" },
  { to: "/madrasas/trash", label: "trash", icon: Trash2, group: "institutions" },
  { to: "/plans", label: "plans", icon: CreditCard, group: "billing" },
  { to: "/billing/requests", label: "billingRequests", icon: Inbox, group: "billing" },
  { to: "/billing/sms-packages", label: "smsPackages", icon: Send, group: "billing" },
  { to: "/billing/email-packages", label: "emailPackages", icon: Mail, group: "billing" },
  { to: "/billing/pricing", label: "billingPricing", icon: Tags, group: "billing" },
  { to: "/billing/reports", label: "billingReports", icon: BarChart3, group: "billing" },
  { to: "/catalog", label: "catalog", icon: Layers, group: "content" },
  { to: "/fee-structure-templates", label: "feeTemplates", icon: Wallet, group: "content" },
  { to: "/tutorial-videos", label: "tutorialVideos", icon: PlayCircle, group: "content" },
  { to: "/websites", label: "websites", icon: Globe2, group: "websites" },
  { to: "/important-links", label: "importantLinks", icon: Link2, group: "websites" },
  { to: "/vendor-promo", label: "vendorPromo", icon: Megaphone, group: "websites" },
  { to: "/settings", label: "settings", icon: Settings, group: "settings" },
];

export const GROUP_TONES: Record<NavGroupKey, NavTone> = {
  main: "teal",
  activity: "teal",
  institutions: "indigo",
  billing: "amber",
  content: "violet",
  websites: "sky",
  settings: "slate",
};

/** Tailwind classes per tone (kept literal so Tailwind can see them). */
export const TONE_CLASSES: Record<NavTone, { tile: string; soft: string; ring: string; text: string }> = {
  teal: {
    tile: "bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-teal-600/30",
    soft: "bg-teal-50 text-teal-700 dark:bg-teal-500/10 dark:text-teal-300",
    ring: "group-hover:ring-teal-200 dark:group-hover:ring-teal-500/30",
    text: "text-teal-700 dark:text-teal-300",
  },
  indigo: {
    tile: "bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-indigo-600/30",
    soft: "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300",
    ring: "group-hover:ring-indigo-200 dark:group-hover:ring-indigo-500/30",
    text: "text-indigo-700 dark:text-indigo-300",
  },
  amber: {
    tile: "bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-orange-500/30",
    soft: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
    ring: "group-hover:ring-amber-200 dark:group-hover:ring-amber-500/30",
    text: "text-amber-700 dark:text-amber-300",
  },
  violet: {
    tile: "bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-violet-600/30",
    soft: "bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300",
    ring: "group-hover:ring-violet-200 dark:group-hover:ring-violet-500/30",
    text: "text-violet-700 dark:text-violet-300",
  },
  sky: {
    tile: "bg-gradient-to-br from-sky-500 to-cyan-600 text-white shadow-sky-600/30",
    soft: "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300",
    ring: "group-hover:ring-sky-200 dark:group-hover:ring-sky-500/30",
    text: "text-sky-700 dark:text-sky-300",
  },
  slate: {
    tile: "bg-gradient-to-br from-slate-600 to-slate-800 text-white shadow-slate-700/30",
    soft: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    ring: "group-hover:ring-slate-200 dark:group-hover:ring-slate-600",
    text: "text-slate-700 dark:text-slate-300",
  },
};

/** Extra (non-menu) routes that still deserve a page identity. */
export const EXTRA_ROUTES: { test: RegExp; label: "staff" | "newInstitution" | "institutionDetail" | "domainSettings" | "smsManagement"; icon: LucideIcon; group: NavGroupKey; parent: string }[] = [
  { test: /^\/madrasas\/new$/, label: "newInstitution", icon: Plus, group: "institutions", parent: "/madrasas" },
  { test: /^\/madrasas\/[^/]+\/staff$/, label: "staff", icon: Users, group: "institutions", parent: "/madrasas" },
  { test: /^\/madrasas\/\d+\/domain$/, label: "domainSettings", icon: Globe2, group: "institutions", parent: "/madrasas" },
  { test: /^\/madrasas\/\d+\/sms(\/|$)/, label: "smsManagement", icon: Send, group: "institutions", parent: "/madrasas" },
  { test: /^\/madrasas\/\d+$/, label: "institutionDetail", icon: Building2, group: "institutions", parent: "/madrasas" },
];

export function groupNavItems(items: NavItem[] = SUPER_ADMIN_NAV_ITEMS) {
  const groups = new Map<NavGroupKey, NavItem[]>();
  for (const item of items) {
    const list = groups.get(item.group);
    if (list) list.push(item);
    else groups.set(item.group, [item]);
  }
  return Array.from(groups.entries());
}

/** Longest-prefix match of the current path against the menu. */
export function matchNavItem(pathname: string): NavItem | undefined {
  const path = pathname.replace(/\/+$/, "") || "/";
  return [...SUPER_ADMIN_NAV_ITEMS]
    .sort((a, b) => b.to.length - a.to.length)
    .find((item) => path === item.to || (!item.end && path.startsWith(`${item.to}/`)));
}

/** Menu item + identity for any path, including the extra detail routes. */
export function resolveRoute(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  const extra = EXTRA_ROUTES.find((r) => r.test.test(path));
  if (extra) {
    return { item: SUPER_ADMIN_NAV_ITEMS.find((i) => i.to === extra.parent), extra };
  }
  return { item: matchNavItem(path), extra: undefined };
}
