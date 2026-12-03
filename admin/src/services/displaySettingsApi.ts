import api from "./api";
import type { Lang } from "@madrasha/shared-ui/src/i18n";

/** সাধারণ সেটিংস -> প্রদর্শন ও ভাষা: the institution-wide admin-panel defaults.
 * null = no override (language -> print language, theme -> device OS setting). */
export type DisplaySettings = {
  ui_language: Lang | null;
  ui_theme: "light" | "dark" | null;
  default_language: Lang;
  languages: Lang[];
};

export async function getDisplaySettings(): Promise<DisplaySettings> {
  const res = await api.get("/settings/display");
  return res.data.data;
}

export async function saveDisplaySettings(
  body: Partial<Pick<DisplaySettings, "ui_language" | "ui_theme">>,
): Promise<DisplaySettings> {
  const res = await api.put("/settings/display", body);
  return res.data.data;
}
