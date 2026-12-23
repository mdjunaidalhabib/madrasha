import { z } from "zod";
import { vmsg } from "../../shared/validators/messages";

const nameField = z.string().trim().max(200).nullable().optional();

/**
 * Body shape for the নাম (৩ ভাষা) page's bulk save - only the বাংলা/আরবি/
 * English name columns (same keys the list API returns: name_bn, name_ar,
 * name_en). name_bn is required on the model, so it may be omitted but never
 * blanked. Mirrors studentNamesBulkSchema.
 */
export const teacherNamesBulkSchema = z.object({
  body: z.object({
    items: z
      .array(
        z
          .object({
            id: z.coerce.number().int().positive(),
            name_bn: z.string().trim().min(1, vmsg({ bn: "বাংলা নাম আবশ্যক", en: "Bangla name is required" })).max(200).optional(),
            name_ar: nameField,
            name_en: nameField,
          })
          .strict(),
      )
      .min(1)
      .max(500)
      .refine((items) => new Set(items.map((i) => i.id)).size === items.length, vmsg({ bn: "একই id একাধিকবার আছে", en: "Duplicate id" })),
  }),
});

/** ক্রম সাজান: teacher ids in the wanted display order. */
export const teacherReorderSchema = z.object({
  body: z
    .object({
      ids: z
        .array(z.coerce.number().int().positive())
        .min(1)
        .max(2000)
        .refine((ids) => new Set(ids).size === ids.length, vmsg({ bn: "একই id একাধিকবার আছে", en: "Duplicate id" })),
    })
    .strict(),
});
