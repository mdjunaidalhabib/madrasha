import { useState } from "react";
import { QrCode } from "lucide-react";
import { defineText, localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { downloadAttendanceQrs, hasAttendanceQr, type QrImageFormat } from "./attendanceQrDownload";
import ReportHeaderMenu from "./ReportHeaderMenu";
import type { ReportColumn } from "./types";

const qrDownloadText = defineText({
  bn: {
    button: "QR ডাউনলোড",
    hint: (n: string) => `নিচের তালিকার ${n} জনের হাজিরার QR। নিজের ডিজাইনের কার্ডে বসিয়ে ছাপালেও আমাদের QR স্ক্যান স্টেশনে কাজ করবে।`,
    png: "PNG ছবি",
    pngHint: "সাধারণ ব্যবহার ও Word/Photoshop-এর জন্য",
    svg: "SVG (ভেক্টর)",
    svgHint: "প্রেস ও Illustrator-এর জন্য, বড় করলেও ফাটে না",
    zipNote: "একাধিক জন হলে ZIP ফাইল: প্রতিজনের আলাদা QR ও নামের Excel তালিকা।",
    fileName: "QR ফাইল",
    qrValue: "QR কোডের লেখা",
    listName: "QR তালিকা",
    working: "QR তৈরি হচ্ছে...",
    progress: (done: string, total: string) => `QR তৈরি হচ্ছে... ${done}/${total}`,
    done: (n: string) => `${n} জনের QR ডাউনলোড হয়েছে`,
    failed: "QR ডাউনলোড করা যায়নি। আবার চেষ্টা করুন।",
  },
  en: {
    button: "Download QR",
    hint: (n) => `Attendance QR for the ${n} people listed below. Printed on your own card design, it still works at our QR scan station.`,
    png: "PNG image",
    pngHint: "For general use and Word/Photoshop",
    svg: "SVG (vector)",
    svgHint: "For print shops and Illustrator, sharp at any size",
    zipNote: "For several people you get a ZIP: one QR each plus an Excel list of names.",
    fileName: "QR file",
    qrValue: "QR code text",
    listName: "QR list",
    working: "Creating QR codes...",
    progress: (done, total) => `Creating QR codes... ${done}/${total}`,
    done: (n) => `QR codes downloaded for ${n}`,
    failed: "Could not download the QR codes. Please try again.",
  },
});

type Props = {
  rows: Record<string, any>[];
  columns: ReportColumn[];
  /** What the list is scoped to, e.g. the class name - used in the zip's file name. */
  scopeName: string;
  disabled?: boolean;
};

const AttendanceQrDownloadButton = ({ rows, columns, scopeName, disabled }: Props) => {
  const t = useText(qrDownloadText);
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const count = rows.filter(hasAttendanceQr).length;

  if (count === 0) return null;

  const download = async (format: QrImageFormat) => {
    setBusy(true);
    const toast = useToastStore.getState();
    const toastId = toast.show(t.working, "info", { duration: 0, loading: true });
    try {
      const saved = await downloadAttendanceQrs({
        rows,
        format,
        zipName: ["QR", scopeName].filter(Boolean).join("-"),
        columns,
        labels: { fileName: t.fileName, qrValue: t.qrValue, listName: t.listName },
        onProgress: (done, total) =>
          toast.update(toastId, {
            message: t.progress(localizeDigits(done, lang), localizeDigits(total, lang)),
            duration: 0,
          }),
      });
      if (saved === null) toast.remove(toastId);
      else toast.update(toastId, { message: t.done(localizeDigits(saved, lang)), type: "success", loading: false, duration: 6000 });
    } catch (error) {
      logger.error("QR download failed:", error);
      toast.update(toastId, { message: t.failed, type: "error", loading: false, duration: 0 });
    } finally {
      setBusy(false);
    }
  };

  const options = [
    { key: "png", label: t.png, hint: t.pngHint, onSelect: () => download("png") },
    { key: "svg", label: t.svg, hint: t.svgHint, onSelect: () => download("svg") },
  ];

  return (
    <ReportHeaderMenu
      icon={QrCode}
      label={t.button}
      busy={busy}
      disabled={disabled}
      hint={t.hint(localizeDigits(count, lang))}
      options={options}
      note={t.zipNote}
    />
  );
};

export default AttendanceQrDownloadButton;
