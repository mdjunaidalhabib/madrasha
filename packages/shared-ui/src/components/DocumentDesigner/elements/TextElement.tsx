import { useLayoutEffect, useRef, type ReactNode } from "react";
import { renderTemplateText } from "../../../utils/documentTemplates";
import type { DocumentElementProps, TextLayerContent } from "../types";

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

/**
 * Renders plain text, or — when `content.template` is set — the same
 * {{token}} substitution used by the existing letter-style documents, so
 * future designer-built documents share the exact token semantics already
 * relied on by Sanad/Testimonial/Transfer Letter.
 */
const TextElement = ({ layer, row, className }: DocumentElementProps<TextLayerContent>) => {
  const content = layer.content;

  if (content?.template && content.shrinkToFit) {
    return (
      <ShrinkText className={className} wrap={layer.style?.whiteSpace !== "nowrap"} bold={Number(layer.style?.fontWeight) >= 600}>
        {renderTemplateText(content.template, row ?? {})}
        {content.sub && (
          <div data-card-sub="" style={content.sub.style}>
            {renderTemplateText(content.sub.template, row ?? {})}
          </div>
        )}
      </ShrinkText>
    );
  }

  if (content?.template) {
    return <div className={className}>{renderTemplateText(content.template, row ?? {})}</div>;
  }

  return <div className={className}>{content?.text ?? ""}</div>;
};

export default TextElement;
