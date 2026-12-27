import { forwardRef, useImperativeHandle, useRef, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { useText } from "../../i18n";
import { uiText } from "./ui.text";

/**
 * অ্যাডমিন প্যানেলের একমাত্র সার্চ বক্স (সুপার অ্যাডমিনের অ্যাক্টিভিটি লগেও এটাই)।
 * অ্যাডমিনের পেজগুলো components/common/SearchInput দিয়ে এটা নেয়।
 *
 * ছাত্র/শিক্ষক/স্টাফ তালিকা, প্রোফাইল ও এডিট পেজের কুইক-সার্চ, ফটো/নাম
 * ম্যানেজার, ফি, লাইব্রেরি, হাজিরা, রিপোর্ট — সব জায়গায় এই কম্পোনেন্টটাই
 * বসানো। তাই সার্চ বক্সের চেহারা (উচ্চতা, বর্ডার, ফোকাস রিং, আইকন, মুছুন
 * বাটন) বা আচরণ (Esc চাপলে মুছে যাওয়া) বদলাতে হলে শুধু এই ফাইলটাই বদলান।
 *
 * placeholder না দিলে লেখা থাকে "নাম, রেজি. নং, ফোন দিয়ে খুঁজুন" — ছাত্র/শিক্ষক/
 * স্টাফ খোঁজার সব বক্সে এটাই। আর মিলবেও শুধু এই তিনটায় — সেই নিয়ম
 * utils/personSearch.ts-এ (searchPeople)। বই, মেনু, প্রশ্নপত্রের মতো
 * মানুষ-নয় এমন তালিকাতেই শুধু নিজস্ব placeholder দেওয়া হয়।
 *
 * পেজগুলো শুধু প্রস্থ/লেআউট (`className`) আর উচ্চতা (`size`) ঠিক করে —
 * স্টাইল নিজে লেখে না।
 *
 * সাজেশন ড্রপডাউন লাগলে `children` হিসেবে দিন — র‍্যাপারটা `relative`,
 * তাই `absolute top-full` ড্রপডাউন ঠিক বক্সের নিচে বসে।
 */

export type SearchInputSize = "sm" | "md" | "lg";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "size" | "type" | "className"> & {
  value: string;
  onChange: (value: string) => void;
  /** মুছুন বাটন / Esc চাপলে। না দিলে `onChange("")`। */
  onClear?: () => void;
  /** sm = h-8 (ঘন টুলবার), md = h-9 (ডিফল্ট, ফিল্টার সিলেক্টের সমান), lg = h-11 (মূল খোঁজার ঘর) */
  size?: SearchInputSize;
  /** র‍্যাপারের প্রস্থ/লেআউট ক্লাস — যেমন "w-full sm:w-[220px]" বা "flex-1" */
  className?: string;
  /** মুছুন (✕) বাটন দেখাবে কিনা — ডিফল্ট হ্যাঁ */
  clearable?: boolean;
  /** বক্সের নিচে ড্রপডাউন ইত্যাদি */
  children?: ReactNode;
};

const SIZE: Record<SearchInputSize, { input: string; icon: number; iconPos: string }> = {
  sm: { input: "h-8 ps-8 pe-7 text-[13px]", icon: 14, iconPos: "start-2.5" },
  md: { input: "h-9 ps-8 pe-8 text-sm", icon: 15, iconPos: "start-2.5" },
  lg: { input: "h-11 ps-10 pe-9 text-base", icon: 17, iconPos: "start-3" },
};

const INPUT_CLASS =
  "peer w-full rounded-md border border-gray-300 bg-white text-gray-800 outline-none transition " +
  "placeholder:text-gray-400 hover:border-gray-400 " +
  "focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 " +
  "disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400 " +
  "dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 " +
  "dark:hover:border-slate-600 dark:focus:border-blue-500 dark:focus:ring-blue-500/20 " +
  "dark:disabled:bg-slate-800/60 dark:disabled:text-slate-500";

const SearchInput = forwardRef<HTMLInputElement, Props>(function SearchInput(
  { value, onChange, onClear, size = "md", className = "", clearable = true, children, onKeyDown, placeholder, ...rest },
  ref,
) {
  const t = useText(uiText);
  const s = SIZE[size];
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);

  const shownPlaceholder = placeholder ?? t.peopleSearchPlaceholder;

  const clear = () => (onClear ? onClear() : onChange(""));

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key === "Escape" && clearable && value !== "") clear();
  };

  return (
    <div className={`relative min-w-0 ${className}`}>
      <input
        ref={inputRef}
        type="text"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        aria-label={rest["aria-label"] ?? shownPlaceholder}
        title={shownPlaceholder}
        placeholder={shownPlaceholder}
        {...rest}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        className={`${INPUT_CLASS} ${s.input}`}
      />

      {/* input-এর পরে বসানো, যাতে peer-focus-এ আইকনের রঙও বদলায় */}
      <Search
        size={s.icon}
        aria-hidden="true"
        className={`pointer-events-none absolute ${s.iconPos} top-1/2 -translate-y-1/2 text-gray-400 transition-colors peer-focus:text-blue-500 dark:text-slate-500 dark:peer-focus:text-blue-400`}
      />

      {clearable && value !== "" && !rest.disabled && (
        <button
          type="button"
          aria-label={t.clearSearch}
          title={t.clearSearch}
          onClick={() => {
            clear();
            inputRef.current?.focus();
          }}
          className="absolute end-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 active:scale-90 dark:text-slate-500 dark:hover:bg-slate-700 dark:hover:text-slate-200"
        >
          <X size={13} />
        </button>
      )}

      {children}
    </div>
  );
});

export default SearchInput;
