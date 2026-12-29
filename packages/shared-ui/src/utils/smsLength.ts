import { useEffect } from "react";
import { create } from "zustand";
import { API_BASE_URL } from "../services/apiConfig";

/**
 * The one SMS counter of every app. How many characters fit in an SMS is set
 * by Super Admin (Settings -> SMS) and read from GET /sms-limits; never write
 * 70/160 in a page. Same counting as backend sms-segment.util.ts, which
 * decides the real charge.
 */
export interface SmsLimits {
  unicodeSingle: number;
  unicodeMulti: number;
  gsmSingle: number;
  gsmMulti: number;
}

/** Shown until the server answers (and if it can't be reached). */
const FALLBACK: SmsLimits = { unicodeSingle: 70, unicodeMulti: 67, gsmSingle: 160, gsmMulti: 153 };
const STALE_MS = 60_000;

const useStore = create<{ limits: SmsLimits }>(() => ({ limits: FALLBACK }));
let loadedAt = 0;
let inFlight = false;

const isLimits = (value: any): value is SmsLimits =>
  !!value && (Object.keys(FALLBACK) as (keyof SmsLimits)[]).every((key) => Number.isInteger(value[key]) && value[key] > 0);

async function load() {
  if (inFlight || Date.now() - loadedAt < STALE_MS) return;
  inFlight = true;
  try {
    const res = await fetch(`${API_BASE_URL}/sms-limits`, { cache: "no-store" });
    const body = res.ok ? await res.json() : null;
    if (isLimits(body?.data)) {
      loadedAt = Date.now();
      useStore.setState({ limits: body.data });
    }
  } catch {
    /* keep the current limits */
  } finally {
    inFlight = false;
  }
}

/** Current limits; re-read whenever a page that counts SMS opens. */
export function useSmsLimits(): SmsLimits {
  useEffect(() => {
    void load();
  }, []);
  return useStore((s) => s.limits);
}

const GSM_BASIC = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà",
);
const GSM_EXTENDED = new Set("^{}\\[~]|€");

export interface SmsLength {
  /** Characters used. */
  length: number;
  /** Characters that fit when the text is a single SMS. */
  singleLimit: number;
  /** Characters all the SMS of this text can hold together. */
  capacity: number;
  segments: number;
}

export const analyzeSms = (text: string, limits: SmsLimits): SmsLength => {
  let septets = 0;
  let unicode = false;
  for (const ch of text) {
    if (GSM_BASIC.has(ch)) septets += 1;
    else if (GSM_EXTENDED.has(ch)) septets += 2;
    else {
      unicode = true;
      break;
    }
  }
  const length = unicode ? text.length : septets;
  const singleLimit = unicode ? limits.unicodeSingle : limits.gsmSingle;
  const multiLimit = unicode ? limits.unicodeMulti : limits.gsmMulti;
  const segments = length === 0 ? 0 : length <= singleLimit ? 1 : Math.ceil(length / multiLimit);
  const capacity = segments > 1 ? segments * multiLimit : singleLimit;
  return { length, singleLimit, capacity, segments };
};

/** Same {placeholder} rule as the backend: unknown ones stay as typed. */
export const fillTemplate = (template: string, vars?: Record<string, string | number>) =>
  vars ? template.replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key]) : match)) : template;
