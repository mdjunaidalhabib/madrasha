import { useEffect, useMemo } from "react";
import type { BackendDocumentType } from "@madrasha/shared-ui/src/components/DocumentDesigner/documentTypeMap";
import { DOCUMENT_TYPE_TO_KIND } from "@madrasha/shared-ui/src/components/DocumentDesigner/documentTypeMap";
import type { DocumentLayout } from "@madrasha/shared-ui/src/components/DocumentDesigner/types";
import {
  DEFAULT_ID_CARD_BACK_ID,
  getBuiltinDesign,
  getDefaultBuiltinDesign,
  isBuiltinDesignId,
} from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/registry";
import { buildAdmitCardDesign } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/admitCardDesigns";
import { withInstitutionName } from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/institutionName";
import { useLogoBadge } from "../../../../store/logoBadgeStore";
import { useBrandingStore } from "../../../../store/brandingStore";
import { DEFAULT_ADMIT_CARD_FIELDS } from "../../../../services/brandingApi";

/** সনদের ডিফল্ট (কোনো ডিজাইন বাছা না থাকলে) = পূর্ণ-পাতা ল্যান্ডস্কেপ "ঐতিহ্যবাহী সনদ" - মার্জিন ছাড়া, প্রফেশনাল। */
const DEFAULT_CERTIFICATE_DESIGN_ID = -304;

export type ResolvedDocumentLayout = {
  layout: DocumentLayout | null;
  /** সবসময় true - ডিজাইন কোডে লেখা, কিছু লোড হওয়ার অপেক্ষা নেই (পুরোনো কলারদের জন্য রাখা)। */
  loaded: boolean;
};

/**
 * একটি ডকুমেন্টের ডিজাইন ঠিক করে - সব ডিজাইন কোডে লেখা বিল্ট-ইন (ডকুমেন্ট টেমপ্লেট/ডিজাইনার
 * ফিচার বাদ দেওয়া হয়েছে):
 *   - templateId < 0  → সেই বিল্ট-ইন ডিজাইন।
 *   - অন্য যেকোনো মান (null, বা পুরোনো লিংকের DB টেমপ্লেট id > 0) → ডিফল্ট বিল্ট-ইন ডিজাইন।
 *     লেটার-ধাঁচের ডকুমেন্টে ডিফল্ট না থাকলে layout = null, মানে কলার সাধারণ
 *     রিপোর্ট-ধাঁচের ফলব্যাক দেখাবে।
 */
export const useDocumentLayout = (
  type: BackendDocumentType,
  rawTemplateId: number | null | undefined,
): ResolvedDocumentLayout => {
  // বাদ দেওয়া ডিজাইনের id (পুরোনো লিংক) এলেও ডিফল্ট ডিজাইনই আসে।
  const templateId = getBuiltinDesign(rawTemplateId)?.id ?? null;
  // ADMIT_CARD-এর চারটা বিল্ট-ইন ডিজাইনেই লাগে - কোন তথ্য-ফিল্ড দেখাবে/কোন ক্রমে
  // (দেখুন brandingApi.ts-এর admit_card_fields)।
  const admitCardFields = useBrandingStore((s) => s.branding?.admit_card_fields);
  const nameScale = useBrandingStore((s) =>
    type === "ID_CARD"
      ? s.branding?.report_brand_layout?.id_card_name_scale
      : type === "ADMIT_CARD"
        ? s.branding?.report_brand_layout?.admit_card_name_scale
        : undefined,
  );

  return useMemo(() => {
    // ADMIT_CARD-এ templateId null/undefined (ডিফল্ট) অথবা কোনো বিল্ট-ইন id (ঋণাত্মক)
    // হলে চারটা ডিজাইনই লাইভ ফিল্ড-সেটিংসসহ বানানো হয় - registry-র স্ট্যাটিক
    // getBuiltinDesign() এড়িয়ে (সেটা ডিফল্ট ফিল্ড দিয়ে একবারই বানানো, সেটিংস বদলালে
    // রিঅ্যাক্ট করবে না)।
    const isAdmitCardBuiltin = type === "ADMIT_CARD" && (templateId == null || isBuiltinDesignId(templateId));
    const builtin = !isAdmitCardBuiltin && isBuiltinDesignId(templateId) ? getBuiltinDesign(templateId) : null;
    const design =
      builtin ??
      (isAdmitCardBuiltin
        ? buildAdmitCardDesign(templateId, admitCardFields || DEFAULT_ADMIT_CARD_FIELDS)
        : templateId
          ? null
          : type === "CERTIFICATE"
            ? getBuiltinDesign(DEFAULT_CERTIFICATE_DESIGN_ID)
            : getDefaultBuiltinDesign(type));

    if (design) {
      return {
        loaded: true,
        layout: {
          id: `builtin-${design.key}`,
          kind: DOCUMENT_TYPE_TO_KIND[type],
          width: design.width,
          height: design.height,
          background: design.background,
          layers:
            type === "ID_CARD" || type === "ADMIT_CARD"
              ? withInstitutionName(design.layers, design.width, nameScale, type === "ADMIT_CARD")
              : design.layers,
          watermarkBox: design.watermarkBox,
        },
      };
    }

    return { layout: null, loaded: true };
  }, [type, templateId, admitCardFields, nameScale]);
};

/**
 * আইডি কার্ডের পিছনের পাতার লেআউট: বিল্ট-ইন পিছনের ডিজাইন (ডিফল্ট/রেডিমেড)। অজানা id → ডিফল্ট পিছন।
 * backId = null → পিছনের পাতা নেই (null)।
 */
export const useBackLayout = (backId: number | null): DocumentLayout | null => {
  const known = backId !== null && getBuiltinDesign(backId)?.side === "back";
  const { layout } = useDocumentLayout("ID_CARD", known ? backId : DEFAULT_ID_CARD_BACK_ID);
  return backId === null ? null : layout;
};

/**
 * প্রতিটি row-তে মাদরাসার নাম/ঠিকানা/ফোন/লোগো যোগ করে - ডিজাইনের
 * {{madrasa_name}} ইত্যাদি টোকেন ও `madrasa_logo` ছবি-ফিল্ড এখান থেকেই ভরে।
 * ফাঁকা মান " " (একটি স্পেস) - না হলে টোকেন রেন্ডারার ফাঁকাকে "—" দেখাত।
 */
export const useBrandedRows = (rows: Record<string, any>[]) => {
  const branding = useBrandingStore((s) => s.branding);
  const fetchBranding = useBrandingStore((s) => s.fetchBranding);

  useEffect(() => {
    fetchBranding();
  }, [fetchBranding]);
  const { src: fullLogo } = useLogoBadge();

  return useMemo((): Record<string, any>[] => {
    const extra = {
      madrasa_name: branding?.name || " ",
      madrasa_address: branding?.address || " ",
      madrasa_phone: branding?.phones?.filter(Boolean).join(", ") || " ",
      madrasa_email: branding?.emails?.find(Boolean) || " ",
      madrasa_logo: branding?.report_logo || "",
      madrasa_logo_full: fullLogo || "",
    };
    return rows.map((row) => ({ ...row, ...extra }));
  }, [rows, branding, fullLogo]);
};
