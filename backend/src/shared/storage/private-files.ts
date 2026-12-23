import { randomUUID } from "crypto";
import type { Response } from "express";

/**
 * Confidential uploads (প্রশ্নপত্র জমা). Keys sit under `private/` - outside
 * the `madrasas/` and `platform/` prefixes the image cleanup sweep lists -
 * and are NEVER sent to a client: files are streamed back through
 * authenticated endpoints only. Deletes always name one exact key.
 */

export type PrivateFileKind = "pdf" | "doc" | "docx" | "jpg" | "png" | "webp";

export const PRIVATE_FILE_MIME: Record<PrivateFileKind, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/** Allowed file extensions → the kind its bytes must match. */
const EXTENSION_KIND: Record<string, PrivateFileKind> = {
  pdf: "pdf",
  doc: "doc",
  docx: "docx",
  jpg: "jpg",
  jpeg: "jpg",
  png: "png",
  webp: "webp",
};

export const ALLOWED_PRIVATE_EXTENSIONS = Object.keys(EXTENSION_KIND);

const startsWith = (buf: Buffer, bytes: number[], offset = 0) =>
  buf.length >= offset + bytes.length && bytes.every((b, i) => buf[offset + i] === b);

/** What the bytes actually are (magic numbers), or null. */
export function sniffFileKind(buf: Buffer): PrivateFileKind | null {
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf"; // %PDF-
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return "jpg";
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && startsWith(buf, [0x57, 0x45, 0x42, 0x50], 8)) return "webp"; // RIFF....WEBP
  if (startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return "doc"; // OLE compound file
  // docx = zip whose entries include word/... (entry names are stored uncompressed).
  if (startsWith(buf, [0x50, 0x4b, 0x03, 0x04]) && buf.includes("word/")) return "docx";
  return null;
}

export const fileExtension = (name: string) => {
  const m = /\.([A-Za-z0-9]+)$/.exec(name.trim());
  return m ? m[1].toLowerCase() : "";
};

/**
 * Extension must be allowed AND the content must really be that kind -
 * the client-sent mime type is ignored. Returns the stored kind/mime or null.
 */
export function detectAllowedFile(name: string, buf: Buffer): { kind: PrivateFileKind; mime: string; ext: string } | null {
  const ext = fileExtension(name);
  const expected = EXTENSION_KIND[ext];
  if (!expected) return null;
  const actual = sniffFileKind(buf);
  if (actual !== expected) return null;
  return { kind: actual, mime: PRIVATE_FILE_MIME[actual], ext: actual };
}

/** Display name only: no path, no control chars, bounded length. */
export function safeDisplayName(name: string, fallbackExt: string): string {
  const base = (name.split(/[\\/]/).pop() || "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"<>|*?:]/g, "")
    .trim();
  if (!base) return `file.${fallbackExt}`;
  if (base.length <= 150) return base;
  const ext = fileExtension(base);
  return `${base.slice(0, 140)}${ext ? `.${ext}` : ""}`;
}

/** `private/madrasa-<id>/<folder>/<uuid>.<ext>` */
export const privateObjectKey = (madrasaId: number, folder: string, ext: string) =>
  `private/madrasa-${Math.trunc(madrasaId)}/${folder.replace(/[^a-z0-9-]/g, "")}/${randomUUID()}.${ext.replace(/[^a-z0-9]/g, "")}`;

/** True only for a key this madrasa's private folder could have produced. */
export const isOwnPrivateKey = (madrasaId: number, folder: string, key: unknown): key is string =>
  typeof key === "string" &&
  new RegExp(`^private/madrasa-${Math.trunc(madrasaId)}/${folder}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.[a-z0-9]+$`).test(key);

/** RFC 6266 Content-Disposition with a UTF-8 (Bangla-safe) file name. */
export function contentDisposition(name: string, inline = false): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_") || "file";
  return `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** Streams a private file: never cached, never sniffed; inline only for PDF/images. */
export function sendPrivateFile(res: Response, file: { body: Buffer; name: string; mime: string }, inline = false) {
  const canInline = inline && (file.mime === "application/pdf" || file.mime.startsWith("image/"));
  res.setHeader("Content-Type", file.mime);
  res.setHeader("Content-Length", String(file.body.length));
  res.setHeader("Content-Disposition", contentDisposition(file.name, canInline));
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.status(200).end(file.body);
}
