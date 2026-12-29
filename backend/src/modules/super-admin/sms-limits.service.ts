import { z } from "zod";
import { prisma } from "../../shared/database/prisma";
import { BadRequestError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { DEFAULT_SMS_LIMITS, getSmsLimits, setSmsLimits, type SmsLimits } from "../../shared/utils/sms-segment.util";

/** The one row of platform_sms_limits. */
const ROW_ID = 1;

const limit = z.coerce.number().int().min(20).max(1000);
const limitsSchema = z
  .object({ unicodeSingle: limit, unicodeMulti: limit, gsmSingle: limit, gsmMulti: limit })
  .refine((v) => v.unicodeMulti <= v.unicodeSingle && v.gsmMulti <= v.gsmSingle);

/**
 * Characters per SMS for the whole platform. The database row is the only
 * source; it is copied into sms-segment.util, which every charge, and through
 * GET /api/sms-limits every on-screen counter, reads.
 */
export const smsLimitsService = {
  /** Never throws: on a database error the last known limits stay in use. */
  async refresh(): Promise<void> {
    try {
      const row = await prisma.platformSmsLimit.findUnique({ where: { id: ROW_ID } });
      setSmsLimits(
        row
          ? {
              unicodeSingle: row.unicodeSingle,
              unicodeMulti: row.unicodeMulti,
              gsmSingle: row.gsmSingle,
              gsmMulti: row.gsmMulti,
            }
          : DEFAULT_SMS_LIMITS,
      );
    } catch (error) {
      logger.warn("[sms-limits] could not load, keeping the current limits", { error: (error as Error)?.message });
    }
  },

  async save(input: unknown): Promise<SmsLimits> {
    const parsed = limitsSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestError(
        t({
          bn: "প্রতিটি ঘরে ২০ থেকে ১০০০-এর মধ্যে সংখ্যা দিন; একাধিক SMS-এর সীমা ১টি SMS-এর সীমার বেশি হবে না",
          en: "Enter a number from 20 to 1000 in every field; the multi-SMS limit cannot be above the single-SMS limit",
        }),
      );
    }
    const data = parsed.data;
    await prisma.platformSmsLimit.upsert({ where: { id: ROW_ID }, update: data, create: { id: ROW_ID, ...data } });
    setSmsLimits(data);
    return getSmsLimits();
  },
};
