import type { DocumentLayer, TextLayerContent } from "../types";

const NAME_TEMPLATE = "{{madrasa_name}}";
/** প্রায় পুরো কার্ড জোড়া নামের বক্স দুই পাশে এতটুকু (প্রস্থের অংশ) ফাঁকা রেখে চওড়া হয় - এক লাইনে নাম যেন বড় থাকে। */
const FULL_WIDTH_INSET = 0.035;

/**
 * আইডি কার্ড ও প্রবেশপত্রে প্রতিষ্ঠানের নাম সব ডিজাইনেই এক লাইনে - লম্বা হলে ফন্ট ছোট হয়।
 * শুধু আইডি কার্ডে, এক লাইনে পড়ার অযোগ্য ছোট হয়ে গেলে নাম দুই লাইনে ভাঙে; প্রবেশপত্রে (`fill`) কখনো ভাঙে না।
 * `scalePercent` = সেটিংসের "নামের মাপ" (১০০ = ডিজাইনের নিজস্ব মাপ)।
 * `fill` (প্রবেশপত্র): ১০০ = নামের পুরো জায়গা জুড়ে।
 */
export const withInstitutionName = (
  layers: DocumentLayer[],
  canvasWidth: number,
  scalePercent: number | null | undefined,
  fill = false,
): DocumentLayer[] =>
  layers.map((layer) => {
    const content = layer.content as TextLayerContent | undefined;
    if (layer.type !== "text" || content?.template !== NAME_TEMPLATE) return layer;
    const inset = canvasWidth * FULL_WIDTH_INSET;
    const fullWidth = layer.width >= canvasWidth * 0.85;
    return {
      ...layer,
      ...(fullWidth ? { x: inset, width: canvasWidth - inset * 2 } : {}),
      content: { ...content, singleLineScale: (scalePercent || 100) / 100, singleLineFill: fill, twoLineWhenLong: !fill },
    };
  });
