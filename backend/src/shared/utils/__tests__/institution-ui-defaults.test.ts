import { describe, expect, it } from "vitest";
import { buildInstitutionInfo, parseUiTheme } from "../institution.util";

describe("admin-panel UI defaults (প্রদর্শন ও ভাষা)", () => {
  it("parseUiTheme: light/dark kept, empty/system clears, junk rejected", () => {
    expect(parseUiTheme("dark")).toBe("dark");
    expect(parseUiTheme("light")).toBe("light");
    expect(parseUiTheme("system")).toBeNull();
    expect(parseUiTheme("")).toBeNull();
    expect(parseUiTheme(null)).toBeNull();
    expect(parseUiTheme("blue")).toBeUndefined();
  });

  it("carries ui_language/ui_theme only when the row selected them", () => {
    const admin = buildInstitutionInfo({ institutionType: "MADRASA", defaultLanguage: "bn", uiLanguage: "en", uiTheme: "dark" });
    expect(admin.default_language).toBe("bn"); // print language untouched
    expect(admin.ui_language).toBe("en");
    expect(admin.ui_theme).toBe("dark");

    const website = buildInstitutionInfo({ institutionType: "MADRASA", defaultLanguage: "bn" });
    expect("ui_language" in website).toBe(false);
    expect("ui_theme" in website).toBe(false);
  });

  it("drops unknown stored values to null", () => {
    const info = buildInstitutionInfo({ institutionType: "SCHOOL", uiLanguage: "ar", uiTheme: "neon" });
    expect(info.ui_language).toBeNull();
    expect(info.ui_theme).toBeNull();
  });
});
