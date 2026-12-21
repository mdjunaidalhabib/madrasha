/**
 * Meta (Facebook) Pixel for the EMS marketing site. The ID lives only in the
 * database (PlatformMetaPixel, id = 1), set in Super Admin → Settings →
 * Facebook / Meta Pixel — never in code or env.
 *
 * The public site reads it through GET /api/public/meta-pixel. That answer is
 * kept in memory for a short while and dropped on every save, so a new ID or
 * the on/off switch works on the site right away without a deploy.
 */
import { z } from "zod";
import { prisma } from "../../shared/database/prisma";
import { logger } from "../../shared/logger/logger";
import { LeadHttpError } from "./lead.service";

/** Meta Pixel / dataset IDs are 15–16 digits. */
export const META_PIXEL_ID_PATTERN = /^\d{15,16}$/;

export const metaPixelSettingsSchema = z
  .object({
    enabled: z.boolean(),
    pixelId: z
      .string()
      .trim()
      .max(20)
      .transform((v) => v || null)
      .nullable()
      .optional(),
  })
  .strict();

type MetaPixelSettings = { enabled: boolean; pixelId: string | null };

async function readSettings(): Promise<MetaPixelSettings> {
  const row = await prisma.platformMetaPixel.findUnique({ where: { id: 1 } });
  return { enabled: row?.enabled ?? false, pixelId: row?.pixelId ?? null };
}

export async function getMetaPixelSettings() {
  return readSettings();
}

export async function saveMetaPixelSettings(input: z.output<typeof metaPixelSettingsSchema>) {
  const pixelId = input.pixelId === undefined ? (await readSettings()).pixelId : input.pixelId;
  if (pixelId && !META_PIXEL_ID_PATTERN.test(pixelId)) {
    throw new LeadHttpError(400, {
      message: "Pixel ID শুধু সংখ্যা, ১৫–১৬ অঙ্কের হতে হবে। / The Pixel ID must be 15–16 digits.",
      errors: { pixelId: ["invalid"] },
    });
  }
  if (input.enabled && !pixelId) {
    throw new LeadHttpError(400, {
      message: "চালু করার আগে Pixel ID দিন। / Add the Pixel ID before switching it on.",
      errors: { pixelId: ["required"] },
    });
  }
  const data = { enabled: input.enabled, pixelId };
  await prisma.platformMetaPixel.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  clearPublicMetaPixelCache();
  return readSettings();
}

/* ---------- public (marketing site) ---------- */
const PUBLIC_TTL_MS = 60_000;
let cached: { value: string | null; at: number } | null = null;

export function clearPublicMetaPixelCache() {
  cached = null;
}

/** The Pixel ID the site should load, or null (off / empty / unreadable).
 * Never throws: a missing table or a database hiccup only means "no Pixel". */
export async function getPublicMetaPixelId(): Promise<string | null> {
  if (cached && Date.now() - cached.at < PUBLIC_TTL_MS) return cached.value;
  try {
    const { enabled, pixelId } = await readSettings();
    const value = enabled && pixelId && META_PIXEL_ID_PATTERN.test(pixelId) ? pixelId : null;
    cached = { value, at: Date.now() };
    return value;
  } catch (error) {
    logger.error("getPublicMetaPixelId ERROR:", error);
    return null;
  }
}
