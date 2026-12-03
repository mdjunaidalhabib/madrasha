import { create } from "zustand";

/** Tenant-defined name per language (সেটিংস -> মেনুর নাম); absent = default. */
export type CustomMenuLabel = { bn?: string; en?: string };

export type SidebarChildItem = {
  key: string;
  label: string;
  custom_label?: CustomMenuLabel;
  disabled?: boolean;
  count?: number;
};

export type SidebarItem = {
  key: string;
  label: string;
  group: string;
  custom_label?: CustomMenuLabel;
  disabled?: boolean;
  children: SidebarChildItem[];
};

type SidebarState = {
  items: SidebarItem[];
  loaded: boolean;
  setItems: (items: SidebarItem[]) => void;
};

export const useSidebarStore = create<SidebarState>((set) => ({
  items: [],
  loaded: false,
  setItems: (items) => set({ items, loaded: true }),
}));
