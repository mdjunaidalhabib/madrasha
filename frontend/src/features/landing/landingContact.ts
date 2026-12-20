// Hikmah IT's sales contact, shared by the EMS landing, demo and thank-you
// pages ("tel:" links, WhatsApp "wa.me" links and the contact section).
export const CONTACT_PHONE_DISPLAY = "01624114405";
export const CONTACT_PHONE_INTL = "8801624114405"; // wa.me needs country code, no "+" or leading 0
export const CONTACT_EMAIL = "hikmahitcenter@gmail.com";

/** WhatsApp chat link with a ready-made first message. */
export const whatsappLink = (message?: string) =>
  `https://wa.me/${CONTACT_PHONE_INTL}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
