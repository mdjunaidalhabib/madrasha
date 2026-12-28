import { BadRequestError, ConflictError, NotFoundError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { smsQueueService } from "../attendance-device/sms-queue.service";
import { smsComposeRepository, SmsComposeRepository } from "./sms-compose.repository";
import { normalizeSmsPhone } from "./sms-compose.utils";

/** The same text to the same number is refused for this long after a send. */
export const DUPLICATE_WINDOW_MS = 10 * 60_000;

/** Saved numbers per institution; the admin shows the same limit. */
export const MAX_SMS_CONTACTS = 5;

export interface EnqueueSmsDto {
  recipient?: unknown;
  recipientName?: unknown;
  message?: unknown;
  /** Generated once per compose; a repeated request never queues twice. */
  clientRequestId?: unknown;
}

const isUniqueViolation = (err: unknown) => (err as { code?: string })?.code === "P2002";

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const required = (value: unknown, max: number, bn: string, en: string): string => {
  const out = text(value);
  if (!out) throw new BadRequestError(t({ bn: `${bn} আবশ্যক`, en: `${en} is required` }));
  if (out.length > max) {
    throw new BadRequestError(
      t({ bn: `${bn} সর্বোচ্চ ${max} অক্ষরের হতে পারবে`, en: `${en} can be at most ${max} characters` }),
    );
  }
  return out;
};

const MESSAGE_MAX = 2000;
const messageOf = (value: unknown) => required(value, MESSAGE_MAX, "বার্তা", "Message");

const duplicateSms = () =>
  new ConflictError(
    t({
      bn: "এই নম্বরে একই SMS গত ১০ মিনিটের মধ্যে পাঠানো হয়েছে বা পাঠানোর লাইনে আছে, তাই আবার পাঠানো হয়নি",
      en: "The same SMS was sent to this number, or is waiting to be sent, within the last 10 minutes, so it was not sent again",
    }),
    { code: "DUPLICATE_SMS" },
  );

const duplicatePhone = (err: unknown): never => {
  if (!isUniqueViolation(err)) throw err;
  throw new ConflictError(t({ bn: "এই নম্বরটি আগেই সেভ করা আছে", en: "This number is already saved" }));
};

const notFound = () => new NotFoundError(t({ bn: "তথ্য পাওয়া যায়নি", en: "Not found" }));

export class SmsComposeService {
  constructor(
    private readonly repository: SmsComposeRepository = smsComposeRepository,
    private readonly queue: Pick<typeof smsQueueService, "sendNow"> = smsQueueService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private duplicateSince() {
    return new Date(this.now().getTime() - DUPLICATE_WINDOW_MS);
  }

  /** Queues one SMS and starts sending it without making the caller wait. */
  async enqueue(madrasaId: number, createdById: number | undefined, dto: EnqueueSmsDto) {
    const recipient = normalizeSmsPhone(dto.recipient);
    const message = messageOf(dto.message);
    const recipientName = text(dto.recipientName).slice(0, 100) || null;
    const requestId = text(dto.clientRequestId);
    if (!/^[\w-]{8,64}$/.test(requestId)) {
      throw new BadRequestError(t({ bn: "অনুরোধটি সঠিক নয়", en: "Invalid clientRequestId" }));
    }
    const dedupeKey = `manual:${madrasaId}:${requestId}`;

    const run = () =>
      this.repository.transaction(async (tx) => {
        await this.repository.lockMessage(tx, madrasaId, recipient, message);
        const existing = await this.repository.findByDedupeKey(tx, madrasaId, dedupeKey);
        if (existing) {
          // A reused id with other content would silently drop the new SMS.
          if (existing.recipient !== recipient || existing.message !== message) {
            throw new ConflictError(
              t({ bn: "অনুরোধটি আগেই ব্যবহার হয়েছে, আবার চেষ্টা করুন", en: "This request was already used, please try again" }),
            );
          }
          return { row: existing, created: false };
        }
        if (await this.repository.findActiveDuplicate(tx, madrasaId, recipient, message, this.duplicateSince())) {
          throw duplicateSms();
        }
        const row = await this.repository.createQueued(tx, {
          madrasaId,
          dedupeKey,
          recipient,
          recipientName,
          message,
          createdById: createdById ?? null,
        });
        return { row, created: true };
      });

    const { row, created } = await run().catch((err) => {
      // Same id, different text at the same moment: the second pass finds the row.
      if (isUniqueViolation(err)) return run();
      throw err;
    });
    if (created) void this.queue.sendNow(row.id);
    return row;
  }

  list(madrasaId: number, limitRaw?: unknown) {
    const limit = Math.trunc(Number(limitRaw)) || 10;
    return this.repository.listManual(madrasaId, Math.min(50, Math.max(1, limit)));
  }

  async retry(madrasaId: number, id: number) {
    const row = await this.repository.transaction(async (tx) => {
      const found = await this.repository.findManual(tx, madrasaId, id);
      if (!found) throw notFound();
      await this.repository.lockMessage(tx, madrasaId, found.recipient, found.message);
      if (
        await this.repository.findActiveDuplicate(tx, madrasaId, found.recipient, found.message, this.duplicateSince())
      ) {
        throw duplicateSms();
      }
      const { count } = await this.repository.requeueFailed(tx, madrasaId, id, this.now());
      if (!count) {
        throw new ConflictError(
          t({ bn: "শুধু ব্যর্থ SMS আবার পাঠানো যাবে", en: "Only a failed SMS can be sent again" }),
        );
      }
      return (await this.repository.findManual(tx, madrasaId, id))!;
    });
    void this.queue.sendNow(row.id);
    return row;
  }

  /* ================= SAVED TEXTS ================= */

  listTemplates(madrasaId: number) {
    return this.repository.listTemplates(madrasaId);
  }

  private templateData(body: any) {
    return { title: required(body?.title, 100, "শিরোনাম", "Title"), message: messageOf(body?.message) };
  }

  async createTemplate(madrasaId: number, body: unknown) {
    return this.repository.createTemplate(madrasaId, this.templateData(body));
  }

  async updateTemplate(madrasaId: number, id: number, body: unknown) {
    const row = await this.repository.updateTemplate(madrasaId, id, this.templateData(body));
    if (!row) throw notFound();
    return row;
  }

  async deleteTemplate(madrasaId: number, id: number) {
    if (!(await this.repository.deleteTemplate(madrasaId, id)).count) throw notFound();
  }

  /* ================= SAVED NUMBERS ================= */

  listContacts(madrasaId: number) {
    return this.repository.listContacts(madrasaId);
  }

  private contactData(body: any) {
    return { name: required(body?.name, 100, "নাম", "Name"), phone: normalizeSmsPhone(body?.phone) };
  }

  async createContact(madrasaId: number, body: unknown) {
    const data = this.contactData(body);
    return this.repository
      .transaction(async (tx) => {
        await this.repository.lockContacts(tx, madrasaId);
        if ((await this.repository.countContacts(tx, madrasaId)) >= MAX_SMS_CONTACTS) {
          throw new ConflictError(
            t({
              bn: "সর্বোচ্চ ৫টি নম্বর সেভ করা যায়। নতুন নম্বর সেভ করতে আগের একটি মুছুন",
              en: `At most ${MAX_SMS_CONTACTS} numbers can be saved. Delete one to save a new number`,
            }),
            { code: "SMS_CONTACT_LIMIT" },
          );
        }
        return this.repository.createContact(tx, madrasaId, data);
      })
      .catch(duplicatePhone);
  }

  async updateContact(madrasaId: number, id: number, body: unknown) {
    const row = await this.repository.updateContact(madrasaId, id, this.contactData(body)).catch(duplicatePhone);
    if (!row) throw notFound();
    return row;
  }

  async deleteContact(madrasaId: number, id: number) {
    if (!(await this.repository.deleteContact(madrasaId, id)).count) throw notFound();
  }
}

export const smsComposeService = new SmsComposeService();
