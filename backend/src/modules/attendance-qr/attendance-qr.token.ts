import crypto from "crypto";
import { env } from "../../shared/config/env";
import type { PersonType } from "../attendance-device/attendance-device.constants";

/**
 * Signed QR token printed on ID cards:  MQ1-S123-Ab3dEf9hKl2m
 *   MQ1 = format version, S/T/F = student/teacher/staff, 123 = person id,
 *   last part = 72-bit HMAC bound to (madrasa, type, id).
 * A photocopy still works (same card), but a hand-made QR for another id cannot.
 */
const PREFIX = "MQ1";
const LETTER: Record<PersonType, string> = { STUDENT: "S", TEACHER: "T", STAFF: "F" };
const TYPE_OF: Record<string, PersonType> = { S: "STUDENT", T: "TEACHER", F: "STAFF" };
const TOKEN_RE = /^MQ1-([STF])(\d{1,9})-([A-Za-z0-9_-]{12})$/;

const key = () => process.env.ATTENDANCE_QR_SECRET || `${env.jwtSecret}:attendance-qr`;

const sign = (madrasaId: number, type: PersonType, id: number): string =>
  crypto.createHmac("sha256", key()).update(`${madrasaId}:${type}:${id}`).digest("base64url").slice(0, 12);

export const createQrToken = (madrasaId: number, type: PersonType, id: number): string =>
  `${PREFIX}-${LETTER[type]}${id}-${sign(madrasaId, type, id)}`;

export type QrTokenResult =
  | { ok: true; type: PersonType; id: number }
  | { ok: false; reason: "format" | "signature" };

export const verifyQrToken = (madrasaId: number, raw: string): QrTokenResult => {
  const m = TOKEN_RE.exec(raw.trim());
  if (!m) return { ok: false, reason: "format" };
  const type = TYPE_OF[m[1]];
  const id = Number(m[2]);
  const expected = Buffer.from(sign(madrasaId, type, id));
  const given = Buffer.from(m[3]);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    return { ok: false, reason: "signature" };
  }
  return { ok: true, type, id };
};
