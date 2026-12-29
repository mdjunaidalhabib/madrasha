import type { ReportColumn } from "./types";

/**
 * হাজিরার QR আলাদা ছবি হিসেবে - যারা আইডি কার্ড বাইরে/নিজের ডিজাইনে ছাপায় তাদের জন্য।
 * ছবিতে ঠিক সেই সাইন করা `attendance_qr` থাকে যা আমাদের আইডি কার্ডে ছাপা হয়, তাই একই স্ক্যান স্টেশনে চলে।
 */
export type QrImageFormat = "png" | "svg";

type Row = Record<string, any>;

type QrDownloadOptions = {
  rows: Row[];
  format: QrImageFormat;
  /** Name of the zip, without extension. */
  zipName: string;
  /** Columns of the Excel list inside the zip. */
  columns: ReportColumn[];
  labels: { fileName: string; qrValue: string; listName: string };
  onProgress?: (done: number, total: number) => void;
};

/** Quiet zone in QR modules: scanners need these 4 white modules on any card background. */
const QUIET_ZONE = 4;
const PNG_MIN_SIZE = 1000;

const MIME = { png: "image/png", svg: "image/svg+xml", zip: "application/zip" } as const;

export const hasAttendanceQr = (row: Row) => typeof row?.attendance_qr === "string" && row.attendance_qr !== "";

const safeName = (value: unknown) =>
  String(value ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .replace(/[. ]+$/, "");

/** "1001-নাম" - reg no first so the files sort like the list. */
const baseNameOf = (row: Row) =>
  [row.registration_no ?? `id${row.student_id ?? row.id}`, row.student_name ?? row.name].map(safeName).filter(Boolean).join("-");

/** Students get one folder per class; teachers/staff stay flat. */
const folderOf = (row: Row) =>
  row.person_type ? "" : [row.division_name, row.class_name].map(safeName).filter(Boolean).join(" - ");

const loadQrSvgRenderer = async () => {
  const [{ createElement }, { renderToStaticMarkup }, { QRCodeSVG }] = await Promise.all([
    import("react"),
    import("react-dom/server"),
    import("qrcode.react"),
  ]);
  return (value: string) =>
    renderToStaticMarkup(
      createElement(QRCodeSVG, {
        value,
        level: "M",
        marginSize: QUIET_ZONE,
        size: PNG_MIN_SIZE,
        xmlns: "http://www.w3.org/2000/svg",
      }),
    );
};

/** Draws the SVG's module paths at a whole-number scale, so every module edge stays sharp. */
const svgToPng = (svg: string): Uint8Array => {
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  const cells = Number(root.getAttribute("viewBox")?.split(" ")[2]);
  if (!cells) throw new Error("QR render failed");
  const scale = Math.ceil(PNG_MIN_SIZE / cells);

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = cells * scale;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not available");
  ctx.scale(scale, scale);
  root.querySelectorAll("path").forEach((path) => {
    ctx.fillStyle = path.getAttribute("fill") || "#000000";
    ctx.fill(new Path2D(path.getAttribute("d") || ""));
  });

  // Not toBlob(): Chrome runs that as an idle task, which can stall for seconds per image after a click.
  const binary = atob(canvas.toDataURL("image/png").split(",")[1]);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

const buildListXlsx = async (header: string[], body: string[][], sheetName: string): Promise<Uint8Array> => {
  const XLSX = await import("xlsx-js-style");
  const sheet = XLSX.utils.aoa_to_sheet([header, ...body]);
  sheet["!cols"] = header.map((title, i) => ({
    wch: Math.min(Math.max(title.length, ...body.map((row) => row[i].length)) + 2, 50),
  }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, sheetName.slice(0, 31));
  return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
};

type SaveTarget = (data: Uint8Array) => Promise<void>;

/**
 * Asks where to save BEFORE the slow work (the picker needs a fresh click). Writing straight to the
 * chosen file also avoids `blob:` links, which download managers like IDM grab and then fail on.
 * Browsers without the picker get a normal download. Returns null when the user cancels.
 */
const pickSaveTarget = async (fileName: string, mime: string): Promise<SaveTarget | null> => {
  const picker = (window as any).showSaveFilePicker as ((options: unknown) => Promise<any>) | undefined;
  if (picker) {
    try {
      const extension = fileName.slice(fileName.lastIndexOf("."));
      const handle = await picker.call(window, {
        suggestedName: fileName,
        types: [{ accept: { [mime]: [extension] } }],
      });
      return async (data) => {
        const stream = await handle.createWritable();
        await stream.write(data);
        await stream.close();
      };
    } catch (error: any) {
      if (error?.name === "AbortError") return null;
      // Blocked by browser policy: fall through to the normal download.
    }
  }
  return async (data) => {
    const url = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
};

/**
 * One person = the image itself; several = a zip with one image each plus an Excel list whose
 * file-name column can drive a print shop's data merge. Returns the count, or null if cancelled.
 */
export const downloadAttendanceQrs = async ({
  rows,
  format,
  zipName,
  columns,
  labels,
  onProgress,
}: QrDownloadOptions): Promise<number | null> => {
  const people = rows.filter(hasAttendanceQr);
  if (people.length === 0) return 0;

  const single = people.length === 1;
  const save = single
    ? await pickSaveTarget(`QR-${baseNameOf(people[0])}.${format}`, MIME[format])
    : await pickSaveTarget(`${safeName(zipName) || "QR"}.zip`, MIME.zip);
  if (!save) return null;

  const renderSvg = await loadQrSvgRenderer();
  const encoder = new TextEncoder();
  const imageOf = (row: Row) => {
    const svg = renderSvg(row.attendance_qr);
    return format === "svg" ? encoder.encode(svg) : svgToPng(svg);
  };

  if (single) {
    await save(imageOf(people[0]));
    return 1;
  }

  const files: Record<string, Uint8Array> = {};
  const listRows: string[][] = [];
  for (const [index, row] of people.entries()) {
    const folder = folderOf(row);
    const base = `${folder ? `${folder}/` : ""}${baseNameOf(row)}`;
    let path = `${base}.${format}`;
    for (let n = 2; files[path]; n += 1) path = `${base}-${n}.${format}`;
    files[path] = imageOf(row);
    listRows.push([...columns.map((column) => String(row[column.key] ?? "")), path, row.attendance_qr]);
    if ((index + 1) % 20 === 0) {
      onProgress?.(index + 1, people.length);
      // Let the browser paint the progress message.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  const header = [...columns.map((column) => column.header), labels.fileName, labels.qrValue];
  files[`${safeName(labels.listName)}.xlsx`] = await buildListXlsx(header, listRows, labels.listName);

  const { zipSync } = await import("fflate");
  // PNG/xlsx are compressed already.
  await save(zipSync(files, { level: format === "svg" ? 6 : 0 }));
  return people.length;
};
