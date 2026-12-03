import api from "./api";
import type { CustomMenuLabel } from "../store/sidebarStore";

/** Keyed by module key ("students") or "<module>/<child>" ("students/list"). */
export type MenuLabels = Record<string, CustomMenuLabel>;

export async function getMenuLabels(): Promise<MenuLabels> {
  const res = await api.get("/sidebar/labels");
  return res.data?.data ?? {};
}

/** Replaces the whole map; `{}` resets every menu to its default name. */
export async function saveMenuLabels(labels: MenuLabels): Promise<MenuLabels> {
  const res = await api.put("/sidebar/labels", { labels });
  return res.data?.data ?? {};
}
