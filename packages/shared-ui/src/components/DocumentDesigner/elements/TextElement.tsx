import { Children, cloneElement, isValidElement, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { renderTemplateText } from "../../../utils/documentTemplates";
import type { DocumentElementProps, TextLayerContent } from "../types";

/** হাইফেনের মাঝ ০.২৫em উঁচুতে, বাংলা অক্ষর ও অঙ্কের মাঝ ~০.৩২em - পার্থক্যটুকু তোলা। */
const HYPHEN_RISE = "-0.07em";

const centerHyphens = (node: ReactNode): ReactNode =>
  Children.map(node, (child) => {
    if (typeof child === "string") {
      return child.split(" - ").flatMap((part, i) =>
        i === 0
          ? [part]
          : [" ", <span key={i} style={{ position: "relative", top: HYPHEN_RISE }}>-</span>, ` ${part}`],
      );
    }
    return isValidElement<{ children?: ReactNode }>(child)
      ? cloneElement(child, undefined, centerHyphens(child.props.children))
      : child;
  });

/** এর চেয়ে ছোট হলে ছাপায় পড়া যায় না - তখন বাকিটা কাটা পড়ে। */
const MIN_SHRINK = 0.6;

/** বক্সে না আঁটলে ফন্ট ছোট হয় - এক লাইনের লেখা চওড়া দেখে, একাধিক লাইনের (`wrap`) লেখা উচ্চতা দেখে। */
const ShrinkText = ({ children, className, wrap, bold }: { children: ReactNode; className?: string; wrap: boolean; bold: boolean }) => {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    let cancelled = false;
    const fit = () => {
      const el = ref.current;
      const available = el?.parentElement?.clientWidth;
      if (cancelled || !el || !available) return;
      el.style.fontSize = "1em";
      if (wrap) {
        const maxHeight = el.parentElement!.clientHeight + 1;
        for (let scale = 0.96; el.offsetHeight > maxHeight && scale >= MIN_SHRINK; scale -= 0.04) {
          el.style.fontSize = `${scale}em`;
        }
        return;
      }
      const ratio = available / el.offsetWidth;
      if (ratio < 1) el.style.fontSize = `${Math.max(MIN_SHRINK, ratio * 0.99)}em`;
    };
    fit();
    // ফন্ট পরে লোড হলে চওড়া বদলায় - আবার মাপা।
    document.fonts?.ready.then(fit);
    return () => {
      cancelled = true;
    };
  }, [children, wrap]);

  return (
    <div
      ref={ref}
      className={className}
      data-card-text=""
      // Kalpurush-এর আলাদা Bold ফাইল নেই - মোটা লেখা পাতলা stroke দিয়ে, প্রিভিউ ও ছাপায় একই।
      style={{
        flex: "none",
        width: wrap ? "100%" : undefined,
        WebkitTextStroke: bold ? "0.025em currentColor" : "0",
      }}
    >
      {children}
    </div>
  );
};

/** ফন্টের মাপ বদলালে চওড়া একদম আনুপাতিক হয় না - কিনারায় একটু ছাড়। */
const LINE_SAFETY = 0.985;

/** এক লাইনে আঁটাতে ফন্ট ডিজাইনের মাপের এর চেয়ে ছোট হলে তবেই নাম দুই লাইনে ভাঙে। */
const TWO_LINE_BELOW = 0.75;
/** দুই লাইনে নাম অন্তত এত গুণ বড় না হলে এক লাইনই থাকে। */
const TWO_LINE_MIN_GAIN = 1.15;
/** দুই লাইনের নামের জায়গা করতে নিচের ঠিকানা সর্বোচ্চ এতটুকু ছোট হয়। */
const TWO_LINE_SUB_SCALES = [1, 0.9, 0.8, 0.7];

/**
 * এক লাইনের লেখা (প্রতিষ্ঠানের নাম): আগে চওড়ায় আঁটানো হয়, তারপর ব্যবহারকারীর `scale` - তাই লম্বা নামেও
 * "ছোট করুন" সাথে সাথে কাজ করে; বড় করলে চওড়া/উচ্চতায় যতটা আঁটে ততটাই। নিচের `sub` নামের চওড়ার জন্য ছোট হয় না।
 * `twoLines` (আইডি কার্ড): লম্বা নাম এক লাইনে বেশি ছোট হয়ে গেলে সমান দুই লাইনে ভাঙে।
 */
const SingleLineText = ({ children, sub, className, scale, fill, twoLines, subMaxWidth, bold, align }: { children: ReactNode; sub?: ReactNode; className?: string; scale: number; fill?: boolean; twoLines?: boolean; subMaxWidth?: CSSProperties["maxWidth"]; bold: boolean; align: "flex-start" | "center" }) => {
  const ref = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const subRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    let cancelled = false;
    const fit = () => {
      const el = ref.current;
      const line = lineRef.current;
      const box = el?.parentElement;
      if (cancelled || !el || !line || !box?.clientWidth) return;
      const setWrap = (wrap: boolean) => {
        line.style.whiteSpace = wrap ? "normal" : "nowrap";
        line.style.width = wrap ? "100%" : "";
        line.style.setProperty("text-wrap-style", wrap ? "balance" : "");
      };
      setWrap(false);
      el.style.fontSize = "1em";
      line.style.fontSize = "1em";
      // ঠিকানাও চওড়ায় না আঁটলে ছোট হয় (এক লাইনের ডিজাইনে); নাম নেয় বাকি উচ্চতাটুকু।
      const subEl = subRef.current;
      let subSize = 1;
      if (subEl) {
        subEl.style.fontSize = "1em";
        const subRatio = (subEl.clientWidth * LINE_SAFETY) / Math.max(1, subEl.scrollWidth);
        if (subRatio < LINE_SAFETY) subSize = subRatio;
        subEl.style.fontSize = `${subSize}em`;
      }
      const widthRatio = (box.clientWidth * LINE_SAFETY) / Math.max(1, line.offsetWidth);
      const oneLineHeight = line.offsetHeight;
      const largest = fill ? (box.clientHeight - (subEl?.offsetHeight ?? 0)) / Math.max(1, line.offsetHeight) : 1;
      if (twoLines && widthRatio < TWO_LINE_BELOW) {
        setWrap(true);
        const fits = (size: number) => {
          line.style.fontSize = `${size}em`;
          return (
            line.offsetHeight <= oneLineHeight * size * 2 + 2 &&
            line.scrollWidth <= line.clientWidth &&
            line.offsetHeight + (subEl?.offsetHeight ?? 0) <= box.clientHeight + 1
          );
        };
        const largestFrom = (from: number) => {
          let size = from;
          while (size > widthRatio && !fits(size)) size -= 0.02;
          return size;
        };
        for (const subScale of subEl ? TWO_LINE_SUB_SCALES : [1]) {
          if (subEl) subEl.style.fontSize = `${subSize * subScale}em`;
          const size = largestFrom(1);
          if (size < widthRatio * TWO_LINE_MIN_GAIN) continue;
          line.style.fontSize = `${scale > 1 ? Math.max(size, largestFrom(size * scale)) : size * scale}em`;
          return;
        }
        setWrap(false);
        if (subEl) subEl.style.fontSize = `${subSize}em`;
      }
      line.style.fontSize = `${Math.min(widthRatio, Math.min(largest, widthRatio) * scale)}em`;
      const maxHeight = box.clientHeight + 1;
      for (let s = 0.97; el.offsetHeight > maxHeight && s >= MIN_SHRINK; s -= 0.03) {
        el.style.fontSize = `${s}em`;
      }
    };
    fit();
    document.fonts?.ready.then(fit);
    return () => {
      cancelled = true;
    };
  }, [children, sub, scale, fill, twoLines, subMaxWidth]);

  return (
    <div
      ref={ref}
      className={className}
      data-card-text=""
      style={{ flex: "none", width: "100%", display: "flex", flexDirection: "column", alignItems: align, WebkitTextStroke: bold ? "0.025em currentColor" : "0" }}
    >
      <div ref={lineRef} data-single-line="" style={{ flex: "none", whiteSpace: "nowrap", lineHeight: 1.15 }}>
        {children}
      </div>
      {sub && <div ref={subRef} style={{ flex: "none", width: "100%", maxWidth: subMaxWidth }}>{sub}</div>}
    </div>
  );
};

/**
 * Renders plain text, or — when `content.template` is set — the same
 * {{token}} substitution used by the existing letter-style documents, so
 * future designer-built documents share the exact token semantics already
 * relied on by Sanad/Testimonial/Transfer Letter.
 */
const TextElement = ({ layer, row, className }: DocumentElementProps<TextLayerContent>) => {
  const content = layer.content;

  const bold = Number(layer.style?.fontWeight) >= 600;
  const sub = content?.sub && (
    <div data-card-sub="" style={content.sub.style}>
      {renderTemplateText(content.sub.template, row ?? {})}
    </div>
  );

  if (content?.template && content.singleLineScale) {
    return (
      <SingleLineText className={className} scale={content.singleLineScale} fill={content.singleLineFill} twoLines={content.twoLineWhenLong} subMaxWidth={content.sub?.maxWidth} bold={bold} sub={sub} align={layer.style?.textAlign === "left" ? "flex-start" : "center"}>
        {renderTemplateText(content.template, row ?? {})}
      </SingleLineText>
    );
  }

  const rendered = content?.template ? renderTemplateText(content.template, row ?? {}) : null;
  const text = content?.centerHyphen ? centerHyphens(rendered) : rendered;

  if (content?.template && content.shrinkToFit) {
    return (
      <ShrinkText className={className} wrap={layer.style?.whiteSpace !== "nowrap"} bold={bold}>
        {text}
        {sub}
      </ShrinkText>
    );
  }

  if (content?.template) {
    return <div className={className}>{text}</div>;
  }

  return <div className={className}>{content?.text ?? ""}</div>;
};

export default TextElement;
