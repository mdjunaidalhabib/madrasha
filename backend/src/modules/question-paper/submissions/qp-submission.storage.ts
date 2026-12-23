import { ApiError, BadRequestError } from "../../../shared/errors";
import { t } from "../../../shared/i18n";
import { logger } from "../../../shared/logger/logger";
import type { MemoryFile } from "../../../shared/middleware/multipart.middleware";
import { r2Service } from "../../../shared/storage/r2.service";
import { imageCleanupBlockReason } from "../../../shared/storage/image-cleanup";
import { detectAllowedFile, isOwnPrivateKey, privateObjectKey, safeDisplayName } from "../../../shared/storage/private-files";
import { platformSettingsService } from "../../super-admin/platform-settings.service";
import { QP_CODES, QP_MAX_FILE_BYTES, QP_STORAGE_FOLDER, QpStoredFile } from "./qp-submission.constants";
import { randomUUID } from "crypto";

const storageUnavailable = () =>
  new ApiError(
    t({ bn: "ফাইল সংরক্ষণের ব্যবস্থা চালু নেই। অফিসের সাথে যোগাযোগ করুন।", en: "File storage is not configured. Please contact the office." }),
    503,
    { code: QP_CODES.STORAGE_UNAVAILABLE },
  );

export const badFileType = (name: string) =>
  new BadRequestError(
    t({
      bn: `"${name}" ফাইলটি গ্রহণযোগ্য নয় — শুধু PDF, Word (doc/docx) বা ছবি (jpg/png/webp) দেওয়া যাবে`,
      en: `"${name}" is not accepted — only PDF, Word (doc/docx) or images (jpg/png/webp) are allowed`,
    }),
    { code: QP_CODES.FILE_TYPE },
  );

export const fileTooLarge = (name: string) =>
  new ApiError(
    t({ bn: `"${name}" ফাইলটি ১০ MB-এর বেশি`, en: `"${name}" is larger than 10 MB` }),
    413,
    { code: QP_CODES.FILE_TOO_LARGE },
  );

/** A validated upload, ready to store. */
export interface QpPreparedFile {
  meta: QpStoredFile;
  buffer: Buffer;
}

/**
 * Private প্রশ্নপত্র storage on the shared R2 bucket. Only exact keys of this
 * madrasa's own question-paper folder are ever read or deleted; nothing here
 * lists the bucket.
 */
export class QpSubmissionStorage {
  constructor(
    private readonly r2 = r2Service,
    private readonly credentials = () => platformSettingsService.resolveStorageCredentials(),
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Size + extension + magic-byte checks. Throws on the first bad file. */
  prepare(madrasaId: number, files: MemoryFile[]): QpPreparedFile[] {
    return files.map((file) => {
      const display = safeDisplayName(file.originalname, "bin");
      if (file.size > QP_MAX_FILE_BYTES || file.buffer.length > QP_MAX_FILE_BYTES) throw fileTooLarge(display);
      const detected = file.buffer.length ? detectAllowedFile(display, file.buffer) : null;
      if (!detected) throw badFileType(display);
      return {
        buffer: file.buffer,
        meta: {
          id: randomUUID(),
          key: privateObjectKey(madrasaId, QP_STORAGE_FOLDER, detected.ext),
          name: safeDisplayName(file.originalname, detected.ext),
          size: file.buffer.length,
          mime: detected.mime,
          uploadedAt: this.now().toISOString(),
        },
      };
    });
  }

  private async creds() {
    const c = await this.credentials();
    if (!c) throw storageUnavailable();
    return c;
  }

  async put(files: QpPreparedFile[]): Promise<void> {
    const c = await this.creds();
    const done: string[] = [];
    try {
      for (const f of files) {
        await this.r2.putPrivateObject(c, f.meta.key, f.buffer, f.meta.mime);
        done.push(f.meta.key);
      }
    } catch (err) {
      logger.error("Question paper upload failed", err);
      await this.removeKeys(done);
      throw new ApiError(t({ bn: "ফাইল আপলোড করা যায়নি, আবার চেষ্টা করুন", en: "Could not upload the file, please try again" }), 502);
    }
  }

  async get(madrasaId: number, key: string): Promise<Buffer | null> {
    if (!isOwnPrivateKey(madrasaId, QP_STORAGE_FOLDER, key)) return null;
    const object = await this.r2.getObject(await this.creds(), key);
    return object?.body ?? null;
  }

  /**
   * Deletes exactly these keys (each re-checked to be a question-paper key).
   * A dev/test process never deletes from the shared bucket (same guard as
   * the image cleanup) - the object is simply left orphaned there.
   */
  async removeKeys(keys: string[], madrasaId?: number): Promise<void> {
    if (!keys.length || imageCleanupBlockReason()) return;
    const c = await this.credentials().catch(() => null);
    if (!c) return;
    for (const key of keys) {
      if (!/^private\/madrasa-\d+\/question-papers\//.test(key)) continue;
      if (madrasaId !== undefined && !isOwnPrivateKey(madrasaId, QP_STORAGE_FOLDER, key)) continue;
      await this.r2.deleteObject(c, key);
    }
  }
}

export const qpSubmissionStorage = new QpSubmissionStorage();
