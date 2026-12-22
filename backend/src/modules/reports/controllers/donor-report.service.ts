import { Prisma } from "@prisma/client";
import { prisma } from "../../../shared/database/prisma";

/**
 * দাতা সদস্য আইডি কার্ড - rows in the same snake_case shape as the teacher /
 * staff ID-card rows (admin useIdCardPersonRows maps them onto the card
 * tokens). person_type "DONOR"; deliberately NO attendance_qr - donors don't
 * use the QR হাজিরা station.
 */

export const DONOR_ID_CARD_STATUSES = ["ACTIVE", "INACTIVE", "DECEASED", "CANCELLED"] as const;
export type DonorIdCardStatus = (typeof DONOR_ID_CARD_STATUSES)[number];

export interface DonorIdCardFilters {
  typeId?: number;
  areaId?: number;
  collectorId?: number;
  /** Default ACTIVE; "ALL" = every status. With memberNos and no explicit status: every status. */
  status?: DonorIdCardStatus | "ALL";
  memberNos?: number[];
}

const MAX_MEMBER_NOS = 500;

const positiveInt = (value: unknown): number | undefined => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n <= 2_000_000_000 ? n : undefined;
};

/** Query string → filters (accepts typeId/type_id, areaId/area_id, collectorId/collector_id, memberNos/members). */
export const parseDonorIdCardQuery = (query: Record<string, unknown>): DonorIdCardFilters => {
  const pick = (...keys: string[]) => keys.map((k) => query[k]).find((v) => v !== undefined && v !== "");
  const rawStatus = String(pick("status") ?? "").trim().toUpperCase();
  const status = rawStatus === "ALL" ? "ALL" : (DONOR_ID_CARD_STATUSES as readonly string[]).includes(rawStatus) ? (rawStatus as DonorIdCardStatus) : undefined;
  const rawNos = pick("memberNos", "member_nos", "members");
  const memberNos = rawNos === undefined
    ? undefined
    : [...new Set(String(rawNos).split(/[,\s]+/).map(positiveInt).filter((n): n is number => n !== undefined))].slice(0, MAX_MEMBER_NOS);
  return {
    typeId: positiveInt(pick("typeId", "type_id")),
    areaId: positiveInt(pick("areaId", "area_id")),
    collectorId: positiveInt(pick("collectorId", "collector_id")),
    status,
    memberNos: memberNos && memberNos.length ? memberNos : undefined,
  };
};

export const donorIdCardWhere = (madrasaId: number, f: DonorIdCardFilters): Prisma.DonorMemberWhereInput => {
  const status = f.status ?? (f.memberNos ? "ALL" : "ACTIVE");
  return {
    madrasaId,
    deletedAt: null,
    ...(status !== "ALL" ? { status } : {}),
    ...(f.typeId ? { typeId: f.typeId } : {}),
    ...(f.areaId ? { areaId: f.areaId } : {}),
    ...(f.collectorId ? { collectorId: f.collectorId } : {}),
    ...(f.memberNos ? { memberNo: { in: f.memberNos } } : {}),
  };
};

const memberSelect = Prisma.validator<Prisma.DonorMemberSelect>()({
  id: true,
  memberNo: true,
  name: true,
  phone: true,
  altPhone: true,
  address: true,
  area: true,
  photoUrl: true,
  joinDate: true,
  status: true,
  type: { select: { id: true, name: true } },
  areaRef: { select: { id: true, name: true } },
  collector: { select: { id: true, name: true } },
});
export type DonorIdCardMember = Prisma.DonorMemberGetPayload<{ select: typeof memberSelect }>;

export const toDonorIdCardRow = (m: DonorIdCardMember) => {
  const joinDate = m.joinDate ? m.joinDate.toISOString().slice(0, 10) : null;
  return {
    id: m.id,
    person_type: "DONOR" as const,
    member_no: m.memberNo,
    // The card's {{registration_no}} slot (label "সদস্য নং").
    registration_no: m.memberNo,
    name: m.name,
    phone: m.phone ?? m.altPhone ?? null,
    alt_phone: m.altPhone,
    address: m.address,
    type_id: m.type?.id ?? null,
    type_name: m.type?.name ?? null,
    area_id: m.areaRef?.id ?? null,
    area_name: m.areaRef?.name ?? m.area ?? null,
    collector_name: m.collector?.name ?? null,
    image: m.photoUrl,
    join_date: joinDate,
    join_year: joinDate ? Number(joinDate.slice(0, 4)) : null,
    status: m.status,
  };
};

export class DonorReportService {
  async getIdCards(madrasaId: number, filters: DonorIdCardFilters) {
    const members = await prisma.donorMember.findMany({
      where: donorIdCardWhere(madrasaId, filters),
      select: memberSelect,
      orderBy: { memberNo: "asc" },
    });
    return members.map(toDonorIdCardRow);
  }
}

export const donorReportService = new DonorReportService();
