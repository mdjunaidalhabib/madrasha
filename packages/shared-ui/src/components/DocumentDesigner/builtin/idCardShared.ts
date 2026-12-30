import type { DocumentLayer } from "../types";

/** CR80 পোর্ট্রেট (54 × 85.6 mm) - design-time px। */
export const ID_CARD_WIDTH = 204;
export const ID_CARD_HEIGHT = 324;

/** পিছনের পাতার ওয়াটারমার্ক উপরের লেখার অংশে - নিচের বড় QR-এর ওপর পড়লে স্ক্যানে সমস্যা হতে পারে। */
export const ID_CARD_BACK_WATERMARK_BOX = { x: 12, y: 62, width: ID_CARD_WIDTH - 24, height: 100 };

/** স্বাক্ষরের লেয়ার-দল (ছবি, রেখা, পদবি) - "কার্ড সেটিং"-এ স্বাক্ষর বন্ধ থাকলে IdCardGrid এগুলো বাদ দেয়। */
export const ID_CARD_SIGNATURE_TAG = "signature";
export const signatureGroup = (layers: DocumentLayer[]) =>
  layers.map((layer) => ({ ...layer, tag: ID_CARD_SIGNATURE_TAG }));

/**
 * পুরো কার্ড জোড়া SVG নকশা (ভেক্টর), k.rect(0, 0, W, H, ...)-এর fill হিসেবে বসে - image লেয়ার
 * PVC কার্ডের bleed-এ যায় না (bleedLayoutOf)।
 */
export const cardArtFill = (body: string) =>
  `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ID_CARD_WIDTH}" height="${ID_CARD_HEIGHT}" viewBox="0 0 ${ID_CARD_WIDTH} ${ID_CARD_HEIGHT}" preserveAspectRatio="none">${body}</svg>`,
  )}") 0 0 / 100% 100% no-repeat`;
