import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const SLOT_ID = "admin-page-nav-slot";

/**
 * লেআউটের breadcrumb লাইনে (হোম › … ) ঠিক breadcrumb-এর পাশের জায়গা। পেজগুলো
 * <PageNavPortal> দিয়ে এখানে নিজের কন্টেন্ট (যেমন কুইক সার্চ) বসাতে পারে।
 */
export function PageNavSlot() {
  return <div id={SLOT_ID} className="mb-2 flex min-w-0 shrink-0 items-center empty:hidden md:mb-4" />;
}

/** children-কে breadcrumb লাইনে পাঠায়; slot না পেলে জায়গাতেই রেন্ডার করে। */
export function PageNavPortal({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    setTarget(document.getElementById(SLOT_ID));
    setChecked(true);
  }, []);
  if (!checked) return null;
  return target ? createPortal(children, target) : <>{children}</>;
}
