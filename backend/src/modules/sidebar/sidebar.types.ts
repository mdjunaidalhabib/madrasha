export interface SidebarChildItem {
  id: number;
  key: string | null;
  label: string | null;
  sort_order: number | null;
  disabled: boolean;
  /** Tenant-defined name override (সেটিংস -> মেনুর নাম); absent = default. */
  custom_label?: { bn?: string; en?: string };
  /** Optional notification-style count badge, e.g. pending admissions waiting for review. */
  count?: number;
}

export interface SidebarModuleItem {
  id: number;
  key: string | null;
  label: string | null;
  group: string | null;
  /** Tenant-defined name override (সেটিংস -> মেনুর নাম); absent = default. */
  custom_label?: { bn?: string; en?: string };
  sort_order: number | null;
  disabled: boolean;
  children: SidebarChildItem[];
}
