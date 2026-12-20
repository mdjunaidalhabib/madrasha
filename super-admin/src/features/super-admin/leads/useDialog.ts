import { useEffect, useRef, type RefObject } from "react";

// Stack of open dialogs so Escape / Tab only act on the top-most one
// (e.g. the lost-reason dialog opened from inside the drawer).
const stack: symbol[] = [];
const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Focus trap + Escape-to-close + body scroll lock, restoring focus on close. */
export function useDialog(ref: RefObject<HTMLElement>, onClose: () => void, busy = false) {
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  busyRef.current = busy;
  useEffect(() => {
    const id = Symbol("dialog");
    stack.push(id);
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const previous = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const focusables = () => node ? Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement) : [];
    const initial = node?.querySelector<HTMLElement>("[data-autofocus]") ?? focusables()[0];
    initial?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return;
      if (event.key === "Escape") { if (!busyRef.current) { event.stopPropagation(); closeRef.current(); } return; }
      if (event.key !== "Tab") return;
      const els = focusables();
      if (!els.length) return;
      const first = els[0], last = els[els.length - 1];
      if (event.shiftKey && (document.activeElement === first || !node?.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !node?.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const at = stack.indexOf(id);
      if (at >= 0) stack.splice(at, 1);
      document.body.style.overflow = oldOverflow;
      previous?.focus?.();
    };
  }, [ref]);
}
