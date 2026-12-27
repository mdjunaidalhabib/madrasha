import { create } from "zustand";

export type Theme = "light" | "dark";
/** What a device follows when the user hasn't picked a theme themselves. */
export type ThemePreference = Theme | "system";

/** The user's own explicit pick on this device (topbar toggle / প্রদর্শন ও ভাষা). */
const THEME_KEY = "theme";
/** Last known tenant default (admin's প্রদর্শন ও ভাষা setting), cached so a
 * hard reload paints the right theme before /auth/me answers. */
const TENANT_DEFAULT_KEY = "app-default-theme";

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable - choice just won't persist */
  }
};

const isTheme = (value: unknown): value is Theme => value === "light" || value === "dark";

const systemTheme = (): Theme =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";

/** Precedence: the user's own pick on this device -> the institution's
 * default -> the device's OS setting. */
function resolveTheme(): Theme {
  const chosen = read(THEME_KEY);
  if (isTheme(chosen)) return chosen;
  const tenantDefault = read(TENANT_DEFAULT_KEY);
  if (isTheme(tenantDefault)) return tenantDefault;
  return systemTheme();
}

function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
}

type ThemeState = {
  theme: Theme;
  /** true when the current theme is the user's own pick on this device
   * (rather than the institution default / OS setting). */
  hasOwnChoice: boolean;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  /** Forget this device's own pick, so it follows the institution default again. */
  clearThemeChoice: () => void;
  /** Institution default from the backend (null = follow the device's OS setting). */
  setTenantDefaultTheme: (theme: Theme | null) => void;
};

const initialTheme = resolveTheme();
applyTheme(initialTheme);

export const useThemeStore = create<ThemeState>((set, get) => {
  const sync = () => {
    const theme = resolveTheme();
    if (theme !== get().theme) applyTheme(theme);
    set({ theme, hasOwnChoice: isTheme(read(THEME_KEY)) });
  };

  return {
    theme: initialTheme,
    hasOwnChoice: isTheme(read(THEME_KEY)),

    toggleTheme: () => get().setTheme(get().theme === "dark" ? "light" : "dark"),

    setTheme: (theme) => {
      write(THEME_KEY, theme);
      sync();
    },

    clearThemeChoice: () => {
      write(THEME_KEY, null);
      sync();
    },

    setTenantDefaultTheme: (theme) => {
      write(TENANT_DEFAULT_KEY, isTheme(theme) ? theme : null);
      sync();
    },
  };
});
