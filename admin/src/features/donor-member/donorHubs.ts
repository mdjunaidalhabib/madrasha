import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  BarChart3,
  BookCopy,
  ClipboardCheck,
  Globe,
  HandCoins,
  History,
  Inbox,
  Upload,
  MapPin,
  MessageSquareText,
  ReceiptText,
  Settings2,
  Smartphone,
  Tags,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import { defineText } from "@madrasha/shared-ui/src/i18n";

/** Same gates as the routes in router.tsx (any one key is enough). */
export const DONOR_VIEW = ["donor_member.read", "donor_member.manage", "donor_member.collect"] as const;
export const DONOR_MY = ["donor_member.own", "donor_member.collect"] as const;

export const donorHubText = defineText({
  bn: {
    menu: "মেনু",
    hubs: {
      collection: "চাঁদা আদায়",
      field: "আদায়কারী ও রসিদ বই",
      reports: "রিপোর্ট",
      settings: "সেটিংস",
    },
    items: {
      collect: "চাঁদা গ্রহণ",
      claims: "অনলাইন আবেদন",
      my: "আমার আদায়",
      collectors: "আদায়কারী",
      receiptBooks: "রসিদ বই",
      dues: "বকেয়া রিপোর্ট",
      collection: "আদায় রিপোর্ট",
      collectorsReport: "আদায়কারী রিপোর্ট",
      receiptAudit: "রসিদ অডিট",
      types: "সদস্যের ধরণ",
      areas: "এলাকা",
      reminders: "রিমাইন্ডার SMS",
      portal: "সদস্য পোর্টাল",
      import: "পুরনো দাতা আমদানি",
    },
  },
  en: {
    menu: "Menu",
    hubs: {
      collection: "Collection",
      field: "Collectors & Receipt Books",
      reports: "Reports",
      settings: "Settings",
    },
    items: {
      collect: "Collect Donation",
      claims: "Online Claims",
      my: "My Collection",
      collectors: "Collectors",
      receiptBooks: "Receipt Books",
      dues: "Dues Report",
      collection: "Collection Report",
      collectorsReport: "Collectors Report",
      receiptAudit: "Receipt Audit",
      types: "Member Types",
      areas: "Areas",
      reminders: "Reminder SMS",
      portal: "Member Portal",
      import: "Import Old Donors",
    },
  },
});

type HubText = typeof donorHubText.bn;
export type DonorHubKey = keyof HubText["hubs"];

export type DonorHubItemDef = {
  /** Route path without the leading slash. */
  path: string;
  label: keyof HubText["items"];
  icon: LucideIcon;
  permission: readonly string[];
};

/**
 * দাতা সদস্য sidebar groups - one sidebar entry each (backend
 * sidebar.constants.ts DONOR_MEMBER_SIDEBAR_HUBS, keys hub_<key>; keep in
 * sync). The entry links to /donor-members/hub/<key>, which opens the first
 * page the user may see; every page of a group shows the group's inner menu.
 */
export const DONOR_HUBS: Record<DonorHubKey, { icon: LucideIcon; items: DonorHubItemDef[] }> = {
  collection: {
    icon: HandCoins,
    items: [
      { path: "donor-members/collect", label: "collect", icon: Wallet, permission: ["donor_member.collect"] },
      { path: "donor-members/claims", label: "claims", icon: Inbox, permission: ["donor_member.collect"] },
      { path: "donor-members/my", label: "my", icon: Smartphone, permission: DONOR_MY },
    ],
  },
  field: {
    icon: UserCheck,
    items: [
      { path: "donor-members/collectors", label: "collectors", icon: Users, permission: ["donor_member.manage"] },
      { path: "donor-members/receipt-books", label: "receiptBooks", icon: BookCopy, permission: ["donor_member.manage"] },
    ],
  },
  reports: {
    icon: BarChart3,
    items: [
      { path: "donor-members/reports/dues", label: "dues", icon: AlertTriangle, permission: DONOR_VIEW },
      { path: "donor-members/reports/collection", label: "collection", icon: ReceiptText, permission: DONOR_VIEW },
      { path: "donor-members/reports/collectors", label: "collectorsReport", icon: ClipboardCheck, permission: ["donor_member.read"] },
      { path: "donor-members/reports/receipt-audit", label: "receiptAudit", icon: History, permission: ["donor_member.read"] },
    ],
  },
  settings: {
    icon: Settings2,
    items: [
      { path: "donor-members/types", label: "types", icon: Tags, permission: ["donor_member.manage"] },
      { path: "donor-members/areas", label: "areas", icon: MapPin, permission: ["donor_member.manage"] },
      { path: "donor-members/reminders", label: "reminders", icon: MessageSquareText, permission: ["donor_member.manage"] },
      { path: "donor-members/portal", label: "portal", icon: Globe, permission: ["donor_member.manage"] },
      { path: "donor-members/import", label: "import", icon: Upload, permission: ["donor_member.manage"] },
    ],
  },
};

export const DONOR_HUB_KEYS = Object.keys(DONOR_HUBS) as DonorHubKey[];
export const donorHubPath = (hub: DonorHubKey) => `donor-members/hub/${hub}`;

/** [page path prefix, hub entry path] - every page (and its sub-pages such as
 * /donor-members/collectors/5) lights up its group's sidebar entry. */
export const DONOR_HUB_ROUTE_PREFIXES: [string, string][] = DONOR_HUB_KEYS.flatMap((hub) =>
  DONOR_HUBS[hub].items.map((item) => [item.path, donorHubPath(hub)] as [string, string]),
);
