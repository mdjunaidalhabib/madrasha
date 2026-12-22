import crypto from "crypto";
import { z } from "zod";
import { prisma } from "../../shared/database/prisma";
import { env } from "../../shared/config/env";
import { logger } from "../../shared/logger/logger";
import { attendanceDeviceIngestService } from "../attendance-device/attendance-device-ingest.service";
import { attendanceDevicePeopleRepository, PersonRef } from "../attendance-device/attendance-device-people.repository";
import { attendanceDevicePeopleService } from "../attendance-device/attendance-device-people.service";
import { attendanceDeviceRepository } from "../attendance-device/attendance-device.repository";
import { generateDeviceKey, hashDeviceKey } from "../attendance-device/device-secret.util";
import { dateOnly, localDateString, parseIsoWithOffset } from "../attendance-device/time.util";
import { createQrToken, verifyQrToken } from "./attendance-qr.token";

export const QR_DEVICE_CODE = "qr-station";
const COOLDOWN_MS = 8_000;

export const scanSchema = z.object({
  code: z.string().min(1).max(100),
  /** Offline queue: ISO time WITH offset of the real scan. Omitted = now. */
  scanned_at: z.string().optional(),
  /** Idempotency key from the browser (offline retries never double-count). */
  client_event_id: z.string().max(60).optional(),
});
export type ScanDto = z.infer<typeof scanSchema>;

export const tokensSchema = z.object({
  people: z
    .array(z.object({ type: z.enum(["STUDENT", "TEACHER", "STAFF"]), id: z.number().int().positive() }))
    .min(1)
    .max(500),
});

export type ScanResult = "present" | "late" | "checkout" | "already" | "not_enrolled" | "inactive" | "invalid";

class AttendanceQrService {
  private lastScan = new Map<string, number>();

  private get tz() {
    return env.attendanceTimezone;
  }

  /** One virtual "device" per madrasa so QR scans flow through the exact same ingest pipeline. */
  private async qrDevice(madrasaId: number) {
    const find = () => prisma.attendanceDevice.findFirst({ where: { madrasaId, deviceCode: QR_DEVICE_CODE } });
    const found = await find();
    if (found) return found;
    try {
      return await attendanceDeviceRepository.createDevice({
        madrasaId,
        deviceCode: QR_DEVICE_CODE,
        name: "QR Scan Station",
        ipAddress: "qr",
        port: 0,
        apiKeyHash: hashDeviceKey(generateDeviceKey()), // never used for connector auth
        pollIntervalSec: 3600,
        status: "online",
      });
    } catch (err) {
      if ((err as { code?: string })?.code === "P2002") return (await find())!;
      throw err;
    }
  }

  private async resolve(madrasaId: number, code: string): Promise<PersonRef | null> {
    const v = verifyQrToken(madrasaId, code);
    if (v.ok) return { type: v.type, id: v.id };
    // Cards printed before this feature carry the bare registration number. Opt-in only: it is forgeable.
    if (process.env.ATTENDANCE_QR_ALLOW_LEGACY === "true" && /^\d{1,9}$/.test(code.trim())) {
      const s = await prisma.student.findFirst({
        where: { madrasaId, registrationNo: Number(code.trim()), deletedAt: null },
        select: { id: true },
      });
      if (s) return { type: "STUDENT", id: s.id };
    }
    return null;
  }

  async scan(madrasaId: number, dto: ScanDto) {
    const ref = await this.resolve(madrasaId, dto.code);
    if (!ref) return { result: "invalid" as ScanResult, person: null };

    const person = await attendanceDevicePeopleRepository.findPerson(madrasaId, ref);
    if (!person) return { result: "invalid" as ScanResult, person: null };
    const card = {
      type: person.type,
      name: person.nameBn,
      name_en: person.nameEn,
      image: person.image,
      class_name: person.className,
      roll: person.roll,
      registration_no: person.registrationNo,
      designation: person.designation,
    };
    if (!person.eligible) return { result: "inactive" as ScanResult, person: card };

    // A signed ID-card QR is proof enough: give an unmapped (but active) person a system PIN
    // on first scan instead of rejecting them, so freshly printed cards work immediately.
    const map = await attendanceDevicePeopleService.ensureMap(madrasaId, ref).catch((err) => {
      logger.warn("QR scan: PIN auto-assign failed", { madrasaId, type: ref.type, id: ref.id, err: String(err) });
      return null;
    });
    if (!map) return { result: "not_enrolled" as ScanResult, person: card };

    const punchedAt = dto.scanned_at ? parseIsoWithOffset(dto.scanned_at) : new Date();
    if (!punchedAt) return { result: "invalid" as ScanResult, person: card };

    // Live scans only: a camera sees the same card for several frames.
    const cooldownKey = `${madrasaId}:${ref.type}:${ref.id}`;
    if (!dto.scanned_at) {
      const last = this.lastScan.get(cooldownKey) ?? 0;
      if (Date.now() - last < COOLDOWN_MS) return { result: "already" as ScanResult, person: card };
      this.lastScan.set(cooldownKey, Date.now());
      if (this.lastScan.size > 5000) this.lastScan.clear();
    }

    const device = await this.qrDevice(madrasaId);
    const eventId = `qr:${dto.client_event_id || crypto.randomUUID()}`;
    const { results, summary } = await attendanceDeviceIngestService.ingest(device, {
      device_id: device.deviceCode,
      events: [
        { event_id: eventId, device_user_id: map.deviceUserId, timestamp: punchedAt.toISOString(), verify_type: "qr", in_out_state: null },
      ],
    } as never);

    const status = results[0]?.status;
    if (status === "rejected") {
      logger.warn("QR scan rejected", { madrasaId, reason: results[0]?.reason });
      return { result: "invalid" as ScanResult, person: card };
    }

    const row = await attendanceDeviceRepository.findAttendance(
      prisma,
      madrasaId,
      ref.type,
      ref.id,
      dateOnly(localDateString(punchedAt, this.tz)),
    );
    const justCheckedOut = !!row?.checkOutAt && Math.abs(row.checkOutAt.getTime() - punchedAt.getTime()) < 1000;
    let result: ScanResult = "already";
    if (status !== "duplicate") {
      if (justCheckedOut) result = "checkout";
      else if (summary.attendance_marked > 0) result = row?.status === "LATE" ? "late" : "present";
    }
    return {
      result,
      person: card,
      check_in_at: row?.checkInAt ?? null,
      check_out_at: row?.checkOutAt ?? null,
      scanned_at: punchedAt.toISOString(),
      sms_enqueued: summary.sms_enqueued,
    };
  }

  tokens(madrasaId: number, people: { type: "STUDENT" | "TEACHER" | "STAFF"; id: number }[]) {
    return people.map((p) => ({ type: p.type, id: p.id, token: createQrToken(madrasaId, p.type, p.id) }));
  }
}

export const attendanceQrService = new AttendanceQrService();
