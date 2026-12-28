import { createContext, useContext } from "react";
import {
  ADMISSION_FORM_BLUE_ID,
  ADMISSION_FORM_NAVY_ID,
  ADMISSION_FORM_MODERN_ID,
  ADMISSION_FORM_MONO_ID,
  ADMISSION_FORM_TABLE_ID,
} from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/admissionFormDesigns";

/**
 * ভর্তি ফরমের ডিজাইনগুলোর থিম। সব ডিজাইনে তথ্য/ঘর একই (AdmissionFormSheet) - বদলায় শুধু
 * রং আর নিচের ধরনগুলো। নতুন ডিজাইন: এখানে থিম + shared-ui-র admissionFormDesigns.ts-এ এন্ট্রি।
 */
export type AdmissionFormTheme = {
  primary: string;
  dark: string;
  /** দ্বিতীয় রং (সোনালি রেখা ইত্যাদি)। */
  accent: string;
  pageBg: string;
  panelBg: string;
  line: string;
  /** ঘর/বাক্সের হালকা বর্ডার। */
  boxBorder: string;
  /** band = ভরাট রঙের; curve = নিচে বাঁকানো ভরাট; open = সাদা পাতায় রঙিন লেখা; modern = বাঁয়ে সাজানো নাম। */
  letterhead: "band" | "curve" | "open" | "modern";
  /** true = পাতার চারপাশে চিকন বর্ডার। */
  frame?: boolean;
  title: "ribbon" | "pill" | "outline";
  section: "pill" | "underline" | "side" | "bar";
  /** dotted = ডট লাইনে লেখা; cell = প্রতিটি তথ্যের আলাদা ঘর। */
  field: "dotted" | "cell";
};

const BLUE: AdmissionFormTheme = {
  // Palette sampled from the madrasa's approved paper form.
  primary: "#17709c",
  dark: "#1b5d86",
  accent: "#17709c",
  pageBg: "#d4e8f4",
  panelBg: "#e6f2fa",
  line: "#3b4a57",
  boxBorder: "#9cc3dc",
  letterhead: "band",
  title: "ribbon",
  section: "pill",
  field: "dotted",
};

const THEMES: Record<number, AdmissionFormTheme> = {
  [ADMISSION_FORM_BLUE_ID]: BLUE,
  [ADMISSION_FORM_MONO_ID]: {
    primary: "#111827",
    dark: "#111827",
    accent: "#111827",
    pageBg: "#ffffff",
    panelBg: "#ffffff",
    line: "#374151",
    boxBorder: "#4b5563",
    letterhead: "open",
    frame: true,
    title: "outline",
    section: "underline",
    field: "dotted",
  },
  [ADMISSION_FORM_MODERN_ID]: {
    primary: "#0f766e",
    dark: "#134e4a",
    accent: "#f59e0b",
    pageBg: "#ffffff",
    panelBg: "#ffffff",
    line: "#64748b",
    boxBorder: "#b6d8d4",
    letterhead: "modern",
    title: "pill",
    section: "side",
    field: "dotted",
  },
  [ADMISSION_FORM_TABLE_ID]: {
    primary: "#334155",
    dark: "#1e293b",
    accent: "#334155",
    pageBg: "#ffffff",
    panelBg: "#ffffff",
    line: "#64748b",
    boxBorder: "#94a3b8",
    letterhead: "open",
    title: "pill",
    section: "bar",
    field: "cell",
  },
  [ADMISSION_FORM_NAVY_ID]: {
    primary: "#1f3a68",
    dark: "#172c50",
    accent: "#d4a843",
    pageBg: "#f7f9fc",
    panelBg: "#ffffff",
    line: "#475569",
    boxBorder: "#b9c6da",
    letterhead: "curve",
    title: "pill",
    section: "underline",
    field: "dotted",
  },
};

/** null / অজানা id = ডিফল্ট নীল ডিজাইন। */
export const getAdmissionFormTheme = (designId?: number | null): AdmissionFormTheme =>
  (designId != null && THEMES[designId]) || BLUE;

export const AdmissionFormThemeContext = createContext<AdmissionFormTheme>(BLUE);
export const useAdmissionFormTheme = () => useContext(AdmissionFormThemeContext);
