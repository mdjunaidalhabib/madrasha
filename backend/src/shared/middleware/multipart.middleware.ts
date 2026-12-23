import express, { NextFunction, Request, Response } from "express";
import { t } from "../i18n";

/** One file part of a multipart/form-data body, held in memory. */
export interface MemoryFile {
  fieldname: string;
  originalname: string;
  mimetype: string;
  buffer: Buffer;
  size: number;
}

export interface MultipartOptions {
  /** Max bytes of one file. */
  maxFileBytes: number;
  /** Max number of file parts. */
  maxFiles: number;
  /** Only parts with this field name count as files (others are rejected). */
  fileField: string;
  /** Error code sent with each rejection, keyed by reason. */
  codes: { tooLarge: string; tooMany: string; invalid: string };
}

const CRLF = Buffer.from("\r\n");
const HEADER_END = Buffer.from("\r\n\r\n");

/** Parses `name="..."` / `filename="..."` from a Content-Disposition header. */
const dispositionParam = (header: string, key: string): string | null => {
  const m = new RegExp(`(?:^|;)\\s*${key}="((?:[^"\\\\]|\\\\.)*)"`, "i").exec(header);
  if (m) return m[1].replace(/\\(.)/g, "$1");
  const bare = new RegExp(`(?:^|;)\\s*${key}=([^;]+)`, "i").exec(header);
  return bare ? bare[1].trim() : null;
};

/**
 * Splits a fully buffered multipart body into fields + file parts. Throws
 * "invalid" on anything malformed. Exported for tests.
 */
export function parseMultipartBody(body: Buffer, boundary: string): { fields: Record<string, string>; files: MemoryFile[] } {
  const delimiter = Buffer.from(`--${boundary}`);
  const fields: Record<string, string> = {};
  const files: MemoryFile[] = [];

  let pos = body.indexOf(delimiter);
  if (pos < 0) throw new Error("invalid");
  for (;;) {
    pos += delimiter.length;
    // "--" right after a delimiter = closing delimiter.
    if (body[pos] === 0x2d && body[pos + 1] === 0x2d) break;
    if (!body.subarray(pos, pos + 2).equals(CRLF)) throw new Error("invalid");
    pos += 2;
    const headerEnd = body.indexOf(HEADER_END, pos);
    if (headerEnd < 0) throw new Error("invalid");
    const headers = body.subarray(pos, headerEnd).toString("utf8").split("\r\n");
    const next = body.indexOf(Buffer.concat([CRLF, delimiter]), headerEnd + 4);
    if (next < 0) throw new Error("invalid");
    const content = body.subarray(headerEnd + 4, next);

    let disposition = "";
    let contentType = "application/octet-stream";
    for (const line of headers) {
      const idx = line.indexOf(":");
      if (idx < 0) continue;
      const name = line.slice(0, idx).trim().toLowerCase();
      const value = line.slice(idx + 1).trim();
      if (name === "content-disposition") disposition = value;
      else if (name === "content-type") contentType = value;
    }
    const fieldname = dispositionParam(disposition, "name");
    if (!fieldname) throw new Error("invalid");
    const filename = dispositionParam(disposition, "filename");
    if (filename !== null) {
      files.push({ fieldname, originalname: filename, mimetype: contentType, buffer: Buffer.from(content), size: content.length });
    } else {
      fields[fieldname] = content.toString("utf8");
    }
    pos = next + 2; // skip CRLF, land on the delimiter
  }
  return { fields, files };
}

/**
 * In-memory multipart/form-data parser (the repo has no multer): buffers the
 * body (bounded by maxFiles × maxFileBytes + 1 MB), then sets `req.body` to
 * the text fields and `req.memoryFiles` to the file parts. Rejections are
 * `{ success:false, message, code }` like the portal's other errors.
 */
export function memoryMultipart(options: MultipartOptions) {
  const limit = options.maxFiles * options.maxFileBytes + 1024 * 1024;
  const raw = express.raw({ type: "multipart/form-data", limit });
  const reject = (res: Response, status: number, code: string, message: string) =>
    res.status(status).json({ success: false, message, code });
  const invalid = (res: Response) =>
    reject(res, 400, options.codes.invalid, t({ bn: "ফাইল আপলোডের অনুরোধটি সঠিক নয়", en: "The file upload request is invalid" }));
  const tooLarge = (res: Response) =>
    reject(
      res,
      413,
      options.codes.tooLarge,
      t({
        bn: `প্রতিটি ফাইল সর্বোচ্চ ${Math.round(options.maxFileBytes / (1024 * 1024))} MB হতে পারবে`,
        en: `Each file may be at most ${Math.round(options.maxFileBytes / (1024 * 1024))} MB`,
      }),
    );

  return (req: Request, res: Response, next: NextFunction) => {
    const contentType = String(req.headers["content-type"] || "");
    const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
    if (!/^multipart\/form-data/i.test(contentType) || !boundary) return invalid(res);

    raw(req, res, (err?: unknown) => {
      if (err) {
        const type = (err as { type?: string })?.type;
        return type === "entity.too.large" ? tooLarge(res) : invalid(res);
      }
      if (!Buffer.isBuffer(req.body)) return invalid(res);
      let parsed: ReturnType<typeof parseMultipartBody>;
      try {
        parsed = parseMultipartBody(req.body, (boundary[1] || boundary[2]).trim());
      } catch {
        return invalid(res);
      }
      if (parsed.files.some((f) => f.fieldname !== options.fileField)) return invalid(res);
      if (parsed.files.length > options.maxFiles) {
        return reject(
          res,
          400,
          options.codes.tooMany,
          t({ bn: `একবারে সর্বোচ্চ ${options.maxFiles}টি ফাইল দেওয়া যাবে`, en: `At most ${options.maxFiles} files at a time` }),
        );
      }
      if (parsed.files.some((f) => f.size > options.maxFileBytes)) return tooLarge(res);
      req.body = parsed.fields;
      req.memoryFiles = parsed.files;
      next();
    });
  };
}
