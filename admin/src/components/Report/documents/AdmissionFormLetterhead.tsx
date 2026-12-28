import type { CSSProperties } from "react";
import { useAdmissionFormTheme } from "./admissionFormThemes";

const EXACT: CSSProperties = { WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" } as CSSProperties;

type Props = {
  /** আড়াআড়ি পাতা - লেটারহেডের উচ্চতা কম। */
  wide: boolean;
  name?: string | null;
  address?: string | null;
  phones?: string;
  logo?: string | null;
  photo?: string;
  photoLabel: string;
};

/** ভর্তি ফরমের লেটারহেড: লোগো | নাম-ঠিকানা | ছবির ঘর - থিমের `letterhead` অনুযায়ী সাজ। */
export const AdmissionFormLetterhead = ({ wide, name, address, phones, logo, photo, photoLabel }: Props) => {
  const th = useAdmissionFormTheme();
  const filled = th.letterhead === "band" || th.letterhead === "curve";
  const modern = th.letterhead === "modern";
  const nameColor = filled ? undefined : th.dark;

  return (
    <div
      className={`relative shrink-0 ${filled ? "text-white" : ""}`}
      style={{
        background: filled ? th.primary : undefined,
        height: wide ? "30mm" : "40mm",
        ...(th.letterhead === "curve"
          ? { borderRadius: `0 0 50% 50% / 0 0 ${wide ? "5mm" : "7mm"} ${wide ? "5mm" : "7mm"}`, borderBottom: `1.2mm solid ${th.accent}` }
          : {}),
        ...EXACT,
      }}
    >
      {modern && (
        // বাঁ কোণের রঙিন তির্যক নকশা - লোগো এর উপরে বসে
        <>
          <div className="absolute inset-y-0 left-0 w-[52mm]" style={{ background: th.accent, clipPath: "polygon(0 0, 100% 0, 66% 100%, 0 100%)", ...EXACT }} />
          <div className="absolute inset-y-0 left-0 w-[49mm]" style={{ background: th.primary, clipPath: "polygon(0 0, 100% 0, 66% 100%, 0 100%)", ...EXACT }} />
          <div className="absolute inset-x-0 bottom-0 h-[1.2mm]" style={{ background: th.primary, ...EXACT }} />
        </>
      )}
      <div className={`relative flex h-full items-center px-[8mm] ${modern ? (wide ? "gap-[21mm]" : "gap-[17mm]") : "gap-4"} ${th.letterhead === "curve" ? "pb-[2mm]" : ""}`}>
        <div
          className={`flex ${wide ? "h-[22mm] w-[22mm]" : "h-[26mm] w-[26mm]"} shrink-0 items-center justify-center overflow-hidden rounded-full bg-white`}
          style={EXACT}
        >
          {logo && <img src={logo} alt="" className="h-full w-full object-contain p-1" />}
        </div>
        <div className={`min-w-0 flex-1 ${modern ? "text-left" : "text-center"}`}>
          <div className="text-[27px] font-bold leading-tight" style={{ color: nameColor }}>{name}</div>
          {address && <div className="mt-1 text-[13.5px] leading-tight">{address}</div>}
          {phones && <div className="text-[13px] leading-tight">{phones}</div>}
        </div>
        {/* Photo slot: a soft frame on the letterhead, not a stark white block. */}
        <div
          className={`flex ${wide ? "h-[26mm] w-[22mm]" : "h-[30mm] w-[26mm]"} shrink-0 items-center justify-center overflow-hidden rounded-md border-[1.5px] border-dashed text-[13px]`}
          style={{
            background: filled ? "rgba(255,255,255,0.14)" : th.panelBg,
            borderColor: filled ? "rgba(255,255,255,0.75)" : th.boxBorder,
            ...EXACT,
          }}
        >
          {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : <span style={{ opacity: 0.85 }}>{photoLabel}</span>}
        </div>
      </div>
      {th.letterhead === "open" && (
        // লেটারহেডের নিচে মোটা + চিকন জোড়া রেখা
        <div
          className="absolute inset-x-[8mm] bottom-0 h-[1.1mm]"
          style={{ borderTop: `0.5mm solid ${th.primary}`, borderBottom: `0.25mm solid ${th.accent}`, ...EXACT }}
        />
      )}
    </div>
  );
};

/** পাতার চারপাশের বর্ডার (থিমে `frame` থাকলে)। */
export const AdmissionFormFrame = () => {
  const th = useAdmissionFormTheme();
  if (!th.frame) return null;
  return <div className="pointer-events-none absolute inset-[4mm]" style={{ border: `0.4mm solid ${th.primary}` }} />;
};
