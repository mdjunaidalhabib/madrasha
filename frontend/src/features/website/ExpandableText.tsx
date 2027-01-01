import { useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { websiteText } from "./website.text";

/** Never hide just a line or two behind a button. */
const SPARE_LINES = 2;
/** Height covered by the sticky site header (matches scroll-mt-28). */
const HEADER_OFFSET = 112;

/** Website text that folds to `lines` lines with a show more / show less button when it is long. */
export default function ExpandableText({
  text,
  lines,
  className = "",
  buttonColor,
}: {
  text: string;
  lines: number;
  className?: string;
  /** Defaults to the surrounding text color. */
  buttonColor?: string;
}) {
  const t = useText(websiteText);
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let active = true;
    // scrollHeight is the full text height whether or not it is folded.
    const measure = () => {
      if (!active) return;
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 24;
      setLong(el.scrollHeight > (lines + SPARE_LINES) * lineHeight + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    void document.fonts?.ready.then(measure);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [text, lines]);

  const folded = long && !expanded;
  const toggle = () => {
    setExpanded(!expanded);
    // Folding a long text from its end would leave the visitor far below it.
    const el = ref.current;
    if (expanded && el && el.getBoundingClientRect().top < HEADER_OFFSET) {
      requestAnimationFrame(() => el.scrollIntoView({ block: "start" }));
    }
  };

  return (
    <>
      <p
        ref={ref}
        id={id}
        className={`scroll-mt-28 whitespace-pre-line break-words ${className}`}
        style={
          folded
            ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: lines, overflow: "hidden" }
            : undefined
        }
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={expanded}
          aria-controls={id}
          className="mt-1 inline-flex items-center gap-1 py-1.5 text-sm font-bold underline-offset-4 hover:underline focus-visible:underline"
          style={{ color: buttonColor }}
        >
          {expanded ? t.showLess : t.showMore}
          <ChevronDown size={16} aria-hidden="true" className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>
      )}
    </>
  );
}
