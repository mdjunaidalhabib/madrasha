import { formatNumber, type Lang } from "@madrasha/shared-ui/src/i18n";

/** Taka amount without the sign, at most 2 decimals. */
export const taka = (value: number | string, lang: Lang) => formatNumber(Math.round(Number(value) * 100) / 100, lang);
