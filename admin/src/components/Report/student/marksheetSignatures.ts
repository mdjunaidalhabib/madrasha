import {
  DEFAULT_MARKSHEET_FIELDS,
  type MarksheetFieldItem,
  type MarksheetSignaturePosition,
} from "../../../services/brandingApi";
import type { ReportText } from "../report.text";

export type SignatureKey = "sig_teacher" | "sig_principal";

export const SIGNATURE_KEYS: SignatureKey[] = ["sig_teacher", "sig_principal"];

/** Watermark on/off lives in the same marksheet_fields list (no extra DB column). */
export const WATERMARK_KEY = "watermark";

/** Whether the marksheet prints its watermark (missing = shown, the original behaviour). */
export const isMarksheetWatermarkVisible = (fields: MarksheetFieldItem[] | undefined | null): boolean => {
  const item = fields?.find((f) => f.key === WATERMARK_KEY);
  return item ? item.visible : true;
};

/** Printed caption of a marksheet signature, from the report dictionary
 * (print language on the marksheet, UI language in the settings panel). */
export const signatureLabel = (t: ReportText, key: SignatureKey) =>
  key === "sig_teacher" ? t.sign.classTeacher : t.sign.head;

export const SIGNATURE_POSITIONS: MarksheetSignaturePosition[] = ["left", "center", "right"];

// Same sides the signatures always printed on before the position setting existed.
const DEFAULT_POSITION: Record<SignatureKey, MarksheetSignaturePosition> = {
  sig_teacher: "left",
  sig_principal: "right",
};

export type SignatureSetting = { key: SignatureKey; visible: boolean; position: MarksheetSignaturePosition };

const isPosition = (value: unknown): value is MarksheetSignaturePosition =>
  value === "left" || value === "center" || value === "right";

/** Effective visibility + side of both signatures (missing = shown at the default side). */
export const getSignatureSettings = (fields: MarksheetFieldItem[] | undefined | null): SignatureSetting[] =>
  SIGNATURE_KEYS.map((key) => {
    const item = fields?.find((f) => f.key === key);
    return {
      key,
      visible: item ? item.visible : true,
      position: isPosition(item?.position) ? item.position : DEFAULT_POSITION[key],
    };
  });

/** Full field list with one signature's visibility/side changed. Moving a
 * signature onto the side the other one already holds swaps them, so the two
 * never end up printed on top of each other. */
export const applySignatureChange = (
  fields: MarksheetFieldItem[] | undefined | null,
  key: SignatureKey,
  change: { visible?: boolean; position?: MarksheetSignaturePosition },
): MarksheetFieldItem[] => {
  const base = fields?.length ? fields : DEFAULT_MARKSHEET_FIELDS;
  const current = getSignatureSettings(base);
  const target = current.find((s) => s.key === key)!;
  const other = current.find((s) => s.key !== key)!;

  const next = new Map<SignatureKey, SignatureSetting>(current.map((s) => [s.key, { ...s }]));
  if (change.visible !== undefined) next.get(key)!.visible = change.visible;
  if (change.position !== undefined && change.position !== target.position) {
    if (other.position === change.position) next.get(other.key)!.position = target.position;
    next.get(key)!.position = change.position;
  }

  const withoutSignatures = base.filter((f) => !SIGNATURE_KEYS.includes(f.key as SignatureKey));
  return [
    ...withoutSignatures,
    ...SIGNATURE_KEYS.map((k) => {
      const s = next.get(k)!;
      return { key: k, visible: s.visible, position: s.position };
    }),
  ];
};
