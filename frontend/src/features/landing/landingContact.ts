import { useEffect, useState } from "react";
import { API_BASE_URL } from "@madrasha/shared-ui/src/services/apiConfig";

/** Hikmah IT's sales contact for the EMS landing, pricing, demo and thank-you
 * pages (footer, "tel:" links, WhatsApp "wa.me" links, floating button).
 *
 * Edited in Super Admin → প্রচার সেটিংস → যোগাযোগ (the same details as the
 * Hikmah IT promo card) and read from GET /api/public/platform-contact. The
 * values below are only the fallback until that answer arrives, or when a
 * field is left empty there. The last answer is remembered in localStorage so
 * a returning visitor sees the current number straight away. */
export interface PlatformContact {
  phoneDisplay: string;
  /** wa.me needs the country code, no "+" or leading 0. */
  phoneIntl: string;
  email: string;
  /** null = show the page's own bn/en address text. */
  address: string | null;
}

const FALLBACK: PlatformContact = {
  phoneDisplay: "01624114405",
  phoneIntl: "8801624114405",
  email: "hikmahitcenter@gmail.com",
  address: null,
};

const STORAGE_KEY = "ems-platform-contact";

function readStored(): PlatformContact {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...FALLBACK, ...(JSON.parse(raw) as Partial<PlatformContact>) };
  } catch {
    /* private mode / bad JSON: use the fallback */
  }
  return FALLBACK;
}

let current: PlatformContact = typeof window === "undefined" ? FALLBACK : readStored();
let request: Promise<PlatformContact> | null = null;

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

/** One request per page load, shared by every component that asks. */
function loadContact(): Promise<PlatformContact> {
  if (!request) {
    request = fetch(`${API_BASE_URL}/public/platform-contact`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        const data = body?.data;
        if (!data) return current;
        const next: PlatformContact = {
          phoneDisplay: text(data.phone_display) ?? FALLBACK.phoneDisplay,
          phoneIntl: text(data.phone_intl)?.replace(/\D/g, "") || FALLBACK.phoneIntl,
          email: text(data.email) ?? FALLBACK.email,
          address: text(data.address),
        };
        current = next;
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      })
      .catch(() => current);
  }
  return request;
}

/** The EMS sales contact; re-renders once the Super Admin values arrive. */
export function usePlatformContact(): PlatformContact {
  const [contact, setContact] = useState(current);
  useEffect(() => {
    let alive = true;
    void loadContact().then((next) => {
      if (alive) setContact(next);
    });
    return () => {
      alive = false;
    };
  }, []);
  return contact;
}

/** WhatsApp chat link with a ready-made first message. */
export const whatsappLink = (phoneIntl: string, message?: string) =>
  `https://wa.me/${phoneIntl}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
