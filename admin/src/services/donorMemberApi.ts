import api, { cachedGet, clearGetCache } from "./api";
import type {
  DonorCollectionGroupBy,
  DonorCollectionReport,
  DonorDuesReport,
  DonorListParams,
  DonorMemberBody,
  DonorMemberDetail,
  DonorMemberListResponse,
  DonorMemberType,
  DonorPaymentBody,
  DonorPaymentResponse,
  DonorPledgeBody,
  DonorReceipt,
  DonorStatement,
  DonorSummary,
  DonorTotals,
  DonorTypeBody,
  DonorWaiver,
  DonorArea,
  DonorAreaBody,
  DonorBookLeaves,
  DonorCollector,
  DonorCollectorBody,
  DonorCollectorReportRow,
  DonorHandover,
  DonorHandoverBody,
  DonorHandoverDetail,
  DonorLeaf,
  DonorLinkableUser,
  DonorMemberListItem,
  DonorMyCollector,
  DonorPendingPayment,
  DonorReceiptAuditRow,
  DonorReceiptBook,
  DonorReceiptBookBody,
  DonorRef,
  DonorReminderFilter,
  DonorReminderLog,
  DonorReminderPreview,
  DonorReminderSendResult,
  DonorReminderSettings,
  DonorClaim,
  DonorClaimApproveBody,
  DonorClaimApproveResult,
  DonorClaimList,
  DonorClaimStatus,
  DonorImportCandidates,
  DonorImportEntry,
  DonorImportFilter,
  DonorImportGroup,
  DonorImportItem,
  DonorImportResult,
  DonorPaymentSource,
  DonorPortalAccountInfo,
  DonorPortalResetResult,
  DonorPortalSettings,
} from "../features/donor-member/donorMember.types";

/** দাতা সদস্য admin API (`/api/donor-members`). */

const BASE = "/donor-members";

/** The API wraps payloads as `{ success, message, data }`; tolerate a bare body too. */
function unwrap<T>(body: unknown): T {
  const outer = body as { data?: unknown } | null;
  return (outer && typeof outer === "object" && "data" in outer ? outer.data : body) as T;
}

const n = (value: unknown) => {
  const num = Number(value ?? 0);
  return Number.isFinite(num) ? num : 0;
};
const arr = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

const EMPTY_TOTALS: DonorTotals = { pledged: 0, paid: 0, waived: 0, totalDue: 0, advanceBalance: 0, legacyPaid: 0 };

function normalizeTotals(value: Partial<DonorTotals> | null | undefined): DonorTotals {
  return {
    pledged: n(value?.pledged),
    paid: n(value?.paid),
    waived: n(value?.waived),
    totalDue: n(value?.totalDue),
    advanceBalance: n(value?.advanceBalance),
    legacyPaid: n(value?.legacyPaid),
  };
}

const nullableNum = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

/** `{id,name}` | null - tolerates a bare object without id or a plain string name. */
function ref(value: unknown, fallbackId?: unknown): DonorRef | null {
  if (!value) return null;
  if (typeof value === "string") return value.trim() ? { id: n(fallbackId), name: value } : null;
  if (typeof value === "object") {
    const obj = value as { id?: unknown; name?: unknown };
    if (obj.name === undefined && obj.id === undefined) return null;
    return { id: n(obj.id ?? fallbackId), name: String(obj.name ?? "") };
  }
  return null;
}

/** Phase 2: `area` may be the old text or `{id,name}`; `collector` is `{id,name}` | null. */
function normalizeAreaCollector(raw: Record<string, unknown> | null | undefined) {
  const areaRef = ref(raw?.area, raw?.areaId);
  const collector = ref(raw?.collector, raw?.collectorId);
  return {
    area: areaRef?.name || null,
    areaRef: areaRef && areaRef.id ? areaRef : null,
    areaId: nullableNum(raw?.areaId) ?? (areaRef?.id || null),
    collector: collector && (collector.id || collector.name) ? collector : null,
    collectorId: nullableNum(raw?.collectorId) ?? (collector?.id || null),
  };
}

function normalizeListItem(item: DonorMemberListItem): DonorMemberListItem {
  const { area, areaRef, collector } = normalizeAreaCollector(item as unknown as Record<string, unknown>);
  return {
    ...item,
    memberNo: n(item.memberNo),
    totalDue: n(item.totalDue),
    advanceBalance: n(item.advanceBalance),
    pledge: item.pledge ? { ...item.pledge, amount: n(item.pledge.amount) } : null,
    area,
    areaRef,
    collector,
  };
}

function normalizeMember(data: DonorMemberDetail): DonorMemberDetail {
  return {
    ...data,
    ...normalizeAreaCollector(data as unknown as Record<string, unknown>),
    memberNo: n(data?.memberNo),
    smsOptIn: data?.smsOptIn !== false,
    currentPledge: data?.currentPledge ? { ...data.currentPledge, amount: n(data.currentPledge.amount) } : null,
    totals: data?.totals ? normalizeTotals(data.totals) : { ...EMPTY_TOTALS },
  };
}

function normalizeReceipt(data: DonorReceipt): DonorReceipt {
  return {
    ...data,
    amount: n(data?.amount),
    totalDueAfter: n(data?.totalDueAfter),
    advanceAfter: n(data?.advanceAfter),
    periodsCovered: arr<string>(data?.periodsCovered),
    member: data?.member ?? { memberNo: 0, name: "", phone: null, address: null },
    bookReceiptNo: nullableNum(data?.bookReceiptNo),
    collectorName: data?.collectorName ?? ref((data as unknown as { collector?: unknown })?.collector)?.name ?? null,
  };
}

function normalizeArea(raw: DonorArea): DonorArea {
  return {
    ...raw,
    id: n(raw?.id),
    name: String(raw?.name ?? ""),
    defaultCollector: ref(raw?.defaultCollector),
    memberCount: n(raw?.memberCount),
    sortOrder: n(raw?.sortOrder),
    isActive: raw?.isActive !== false,
  };
}

function normalizeCollector(raw: DonorCollector): DonorCollector {
  return {
    ...raw,
    id: n(raw?.id),
    name: String(raw?.name ?? ""),
    phone: raw?.phone || null,
    user: ref(raw?.user),
    isActive: raw?.isActive !== false,
    memberCount: n(raw?.memberCount),
    cashInHand: n(raw?.cashInHand),
  };
}

function normalizePending(raw: DonorPendingPayment): DonorPendingPayment {
  return {
    ...raw,
    id: n(raw?.id),
    receiptNo: String(raw?.receiptNo ?? ""),
    bookReceiptNo: nullableNum(raw?.bookReceiptNo),
    member: { memberNo: n(raw?.member?.memberNo), name: String(raw?.member?.name ?? "") },
    amount: n(raw?.amount),
    paidOn: String(raw?.paidOn ?? "").slice(0, 10),
  };
}

function normalizeHandover(raw: DonorHandover & { receivedBy?: unknown; _count?: { payments?: unknown }; payments?: unknown[] }): DonorHandover {
  const receivedBy = ref(raw?.receivedBy);
  return {
    id: n(raw?.id),
    handoverNo: nullableNum(raw?.handoverNo),
    collectorId: nullableNum(raw?.collectorId),
    amount: n(raw?.amount),
    handedOn: String(raw?.handedOn ?? "").slice(0, 10),
    receivedByName: raw?.receivedByName ?? receivedBy?.name ?? null,
    note: raw?.note ?? null,
    paymentCount: n(raw?.paymentCount ?? raw?._count?.payments ?? (Array.isArray(raw?.payments) ? raw.payments.length : 0)),
    createdAt: raw?.createdAt,
  };
}

function normalizeBook(raw: DonorReceiptBook): DonorReceiptBook {
  const startNo = n(raw?.startNo);
  const endNo = n(raw?.endNo);
  const used = n(raw?.used);
  const voided = n(raw?.voided);
  return {
    ...raw,
    id: n(raw?.id),
    bookNo: String(raw?.bookNo ?? ""),
    startNo,
    endNo,
    collector: ref(raw?.collector),
    issuedOn: raw?.issuedOn ? String(raw.issuedOn).slice(0, 10) : null,
    status: raw?.status || "ACTIVE",
    note: raw?.note ?? null,
    used,
    voided,
    remaining: raw?.remaining === undefined ? Math.max(0, endNo - startNo + 1 - used - voided) : n(raw.remaining),
    nextLeaf: nullableNum(raw?.nextLeaf),
  };
}

/** Gaps = UNUSED leaves below the highest USED leaf (also computed here if the API omits them). */
const computeGaps = (leaves: DonorLeaf[]) => {
  const highest = leaves.reduce((max, leaf) => (leaf.state === "USED" && leaf.leafNo > max ? leaf.leafNo : max), -Infinity);
  return leaves.filter((leaf) => leaf.state === "UNUSED" && leaf.leafNo < highest).map((leaf) => leaf.leafNo);
};

/** Lists may come bare or wrapped as `{ rows }` / `{ items }` / a named key. */
const listOf = <T>(data: unknown, ...keys: string[]): T[] => {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") {
    for (const key of [...keys, "rows", "items"]) {
      const value = (data as Record<string, unknown>)[key];
      if (Array.isArray(value)) return value as T[];
    }
  }
  return [];
};

const numList = (value: unknown): number[] =>
  arr<unknown>(value)
    .map((item) => (item && typeof item === "object" ? n((item as { leafNo?: unknown; bookReceiptNo?: unknown }).leafNo ?? (item as { bookReceiptNo?: unknown }).bookReceiptNo) : n(item)))
    .filter((num) => num > 0);

/** Every write changes dues/totals - drop cached list/report GETs. */
const mutated = <T>(value: T): T => {
  clearGetCache();
  return value;
};

export const donorMemberApi = {
  /* ------------------------------- Types ------------------------------- */
  types: async (): Promise<DonorMemberType[]> => {
    const res = await api.get(`${BASE}/types`);
    return arr<DonorMemberType>(unwrap(res.data)).map((type) => ({
      ...type,
      defaultAmount: n(type.defaultAmount),
      memberCount: n(type.memberCount),
      isActive: type.isActive !== false,
    }));
  },
  createType: async (body: DonorTypeBody): Promise<DonorMemberType> => {
    const res = await api.post(`${BASE}/types`, body);
    return mutated(unwrap<DonorMemberType>(res.data));
  },
  updateType: async (id: number, body: DonorTypeBody): Promise<DonorMemberType> => {
    const res = await api.put(`${BASE}/types/${id}`, body);
    return mutated(unwrap<DonorMemberType>(res.data));
  },
  removeType: async (id: number): Promise<void> => {
    await api.delete(`${BASE}/types/${id}`);
    mutated(null);
  },
  reorderTypes: async (ids: number[]): Promise<void> => {
    await api.put(`${BASE}/types/order`, { ids });
    mutated(null);
  },

  /* ------------------------------ Members ------------------------------ */
  nextNo: async (): Promise<number> => {
    const res = await api.get(`${BASE}/next-no`, { silent: true });
    return n(unwrap<{ memberNo?: number }>(res.data)?.memberNo);
  },
  /** Phase 2: managed এলাকা list (objects). A legacy string[] is mapped to id-less areas. */
  areas: async (): Promise<DonorArea[]> => {
    const res = await cachedGet(`${BASE}/areas`, { silent: true }, 60_000);
    return listOf<DonorArea | string>(unwrap(res.data), "areas")
      .map((item, index) =>
        typeof item === "string"
          ? normalizeArea({ id: 0, name: item, defaultCollector: null, memberCount: 0, sortOrder: index, isActive: true })
          : normalizeArea(item),
      )
      .filter((area) => area.name.trim())
      .sort((a, b) => a.sortOrder - b.sortOrder);
  },
  list: async (params: DonorListParams, silent = false): Promise<DonorMemberListResponse> => {
    const res = await api.get(BASE, { params, silent });
    const data = unwrap<Partial<DonorMemberListResponse>>(res.data);
    return {
      items: arr<DonorMemberListItem>(data?.items).map(normalizeListItem),
      total: n(data?.total),
      summary: {
        members: n(data?.summary?.members),
        active: n(data?.summary?.active),
        totalDue: n(data?.summary?.totalDue),
      },
    };
  },
  create: async (body: DonorMemberBody): Promise<DonorMemberDetail> => {
    const res = await api.post(BASE, body);
    return mutated(normalizeMember(unwrap<DonorMemberDetail>(res.data)));
  },
  get: async (memberNo: number): Promise<DonorMemberDetail> => {
    const res = await api.get(`${BASE}/${memberNo}`, { silent: true });
    return normalizeMember(unwrap<DonorMemberDetail>(res.data));
  },
  update: async (memberNo: number, body: Omit<DonorMemberBody, "pledge">): Promise<DonorMemberDetail> => {
    const res = await api.put(`${BASE}/${memberNo}`, body);
    return mutated(normalizeMember(unwrap<DonorMemberDetail>(res.data)));
  },
  remove: async (memberNo: number): Promise<void> => {
    await api.delete(`${BASE}/${memberNo}`);
    mutated(null);
  },
  changePledge: async (memberNo: number, body: DonorPledgeBody): Promise<DonorStatement> => {
    const res = await api.put(`${BASE}/${memberNo}/pledge`, body);
    return mutated(normalizeStatement(unwrap<DonorStatement>(res.data)));
  },
  statement: async (memberNo: number, silent = true): Promise<DonorStatement> => {
    const res = await api.get(`${BASE}/${memberNo}/statement`, { silent });
    return normalizeStatement(unwrap<DonorStatement>(res.data));
  },
  addWaiver: async (memberNo: number, body: { periodStart: string; reason: string }): Promise<DonorWaiver> => {
    const res = await api.post(`${BASE}/${memberNo}/waivers`, body);
    return mutated(unwrap<DonorWaiver>(res.data));
  },
  removeWaiver: async (id: number): Promise<void> => {
    await api.delete(`${BASE}/waivers/${id}`);
    mutated(null);
  },

  /* ------------------------------ Payments ----------------------------- */
  collect: async (memberNo: number, body: DonorPaymentBody): Promise<DonorPaymentResponse> => {
    const res = await api.post(`${BASE}/${memberNo}/payments`, body);
    const data = unwrap<DonorPaymentResponse>(res.data);
    return mutated({ payment: data?.payment, receipt: normalizeReceipt(data?.receipt) });
  },
  receipt: async (paymentId: number): Promise<DonorReceipt> => {
    const res = await api.get(`${BASE}/payments/${paymentId}/receipt`);
    return normalizeReceipt(unwrap<DonorReceipt>(res.data));
  },
  removePayment: async (paymentId: number): Promise<void> => {
    await api.delete(`${BASE}/payments/${paymentId}`);
    mutated(null);
  },

  /* ------------------------------ Reports ------------------------------ */
  duesReport: async (params: { area?: string; areaId?: number; collectorId?: number; typeId?: number; minMonths?: number }): Promise<DonorDuesReport> => {
    const res = await api.get(`${BASE}/reports/dues`, { params });
    const data = unwrap<Partial<DonorDuesReport>>(res.data);
    return {
      rows: arr<DonorDuesReport["rows"][number]>(data?.rows).map((row) => ({
        ...row,
        area: ref(row.area)?.name || null,
        collectorName:
          row.collectorName ?? ref((row as unknown as { collector?: unknown }).collector)?.name ?? null,
        memberNo: n(row.memberNo),
        dueMonths: n(row.dueMonths),
        totalDue: n(row.totalDue),
      })),
      totals: data?.totals ?? {},
    };
  },
  collectionReport: async (params: {
    from?: string;
    to?: string;
    groupBy: DonorCollectionGroupBy;
    areaId?: number;
    collectorId?: number;
  }): Promise<DonorCollectionReport> => {
    const res = await api.get(`${BASE}/reports/collection`, { params });
    const data = unwrap<Partial<DonorCollectionReport> & { total?: unknown }>(res.data);
    const rows = arr<DonorCollectionReport["rows"][number]>(data?.rows).map((row) => ({
      ...row,
      count: n(row.count),
      amount: n(row.amount),
    }));
    // `total` may arrive as a number or as `{ amount }` - fall back to the row sum.
    const rawTotal = data?.total as unknown;
    const total =
      typeof rawTotal === "number" || typeof rawTotal === "string"
        ? n(rawTotal)
        : rawTotal && typeof rawTotal === "object" && "amount" in rawTotal
          ? n((rawTotal as { amount: unknown }).amount)
          : rows.reduce((sum, row) => sum + row.amount, 0);
    return { rows, total };
  },
  summary: async (): Promise<DonorSummary> => {
    const res = await api.get(`${BASE}/summary`, { silent: true });
    const data = unwrap<Partial<DonorSummary>>(res.data);
    return {
      activeMembers: n(data?.activeMembers),
      monthTarget: n(data?.monthTarget),
      monthCollected: n(data?.monthCollected),
      totalDue: n(data?.totalDue),
      newThisMonth: n(data?.newThisMonth),
    };
  },

  /* =============================== Phase 2 =============================== */

  /* ------------------------------- এলাকা ------------------------------- */
  createArea: async (body: DonorAreaBody): Promise<DonorArea> => {
    const res = await api.post(`${BASE}/areas`, body);
    return mutated(normalizeArea(unwrap<DonorArea>(res.data)));
  },
  updateArea: async (id: number, body: Partial<DonorAreaBody>): Promise<DonorArea> => {
    const res = await api.put(`${BASE}/areas/${id}`, body);
    return mutated(normalizeArea(unwrap<DonorArea>(res.data)));
  },
  removeArea: async (id: number): Promise<void> => {
    await api.delete(`${BASE}/areas/${id}`);
    mutated(null);
  },
  reorderAreas: async (ids: number[]): Promise<void> => {
    await api.put(`${BASE}/areas/order`, { ids });
    mutated(null);
  },
  /** Sets the collector of every member in the area (or only the unassigned ones). Returns the updated count if sent. */
  assignAreaCollector: async (id: number, body: { collectorId: number; onlyUnassigned: boolean }): Promise<number | null> => {
    const res = await api.put(`${BASE}/areas/${id}/assign-collector`, body);
    const data = unwrap<{ updated?: unknown; count?: unknown } | null>(res.data);
    mutated(null);
    return nullableNum(data?.updated ?? data?.count);
  },

  /* ------------------------------ আদায়কারী ------------------------------ */
  collectors: async (silent = true): Promise<DonorCollector[]> => {
    const res = await api.get(`${BASE}/collectors`, { silent });
    return listOf<DonorCollector>(unwrap(res.data), "collectors").map(normalizeCollector);
  },
  collectorUsers: async (): Promise<DonorLinkableUser[]> => {
    const res = await api.get(`${BASE}/collectors/users`, { silent: true });
    return listOf<DonorLinkableUser>(unwrap(res.data), "users").map((u) => ({ id: n(u.id), name: String(u.name ?? ""), phone: u.phone || null }));
  },
  createCollector: async (body: DonorCollectorBody): Promise<DonorCollector> => {
    const res = await api.post(`${BASE}/collectors`, body);
    return mutated(normalizeCollector(unwrap<DonorCollector>(res.data)));
  },
  updateCollector: async (id: number, body: Partial<DonorCollectorBody>): Promise<DonorCollector> => {
    const res = await api.put(`${BASE}/collectors/${id}`, body);
    return mutated(normalizeCollector(unwrap<DonorCollector>(res.data)));
  },
  removeCollector: async (id: number): Promise<void> => {
    await api.delete(`${BASE}/collectors/${id}`);
    mutated(null);
  },
  /** Assign these members to the collector (bulk reassign). */
  assignCollectorMembers: async (id: number, memberNos: number[]): Promise<void> => {
    await api.put(`${BASE}/collectors/${id}/members`, { memberNos });
    mutated(null);
  },
  pendingCash: async (collectorId: number): Promise<DonorPendingPayment[]> => {
    const res = await api.get(`${BASE}/collectors/${collectorId}/pending`, { silent: true });
    return listOf<DonorPendingPayment>(unwrap(res.data), "payments").map(normalizePending);
  },
  handovers: async (collectorId: number): Promise<DonorHandover[]> => {
    const res = await api.get(`${BASE}/collectors/${collectorId}/handovers`, { silent: true });
    return listOf<DonorHandover>(unwrap(res.data), "handovers").map(normalizeHandover);
  },
  createHandover: async (collectorId: number, body: DonorHandoverBody): Promise<DonorHandover> => {
    const res = await api.post(`${BASE}/collectors/${collectorId}/handovers`, body);
    const data = unwrap<DonorHandover | { handover?: DonorHandover }>(res.data);
    const raw = data && typeof data === "object" && "handover" in data && data.handover ? data.handover : (data as DonorHandover);
    return mutated(normalizeHandover(raw));
  },
  handover: async (id: number): Promise<DonorHandoverDetail> => {
    const res = await api.get(`${BASE}/handovers/${id}`);
    const data = unwrap<Partial<DonorHandoverDetail>>(res.data);
    const collector = data?.collector;
    return {
      handover: normalizeHandover((data?.handover ?? {}) as DonorHandover),
      collector: { id: n(collector?.id), name: String(collector?.name ?? ""), phone: collector?.phone || null },
      payments: arr<DonorPendingPayment>(data?.payments).map(normalizePending),
    };
  },
  removeHandover: async (id: number): Promise<void> => {
    await api.delete(`${BASE}/handovers/${id}`);
    mutated(null);
  },
  myCollector: async (): Promise<DonorMyCollector> => {
    const res = await api.get(`${BASE}/me/collector`, { silent: true });
    const data = unwrap<Partial<DonorMyCollector>>(res.data);
    const c = data?.collector;
    return {
      collector: c ? { id: n(c.id), name: String(c.name ?? ""), phone: c.phone || null } : null,
      memberCount: n(data?.memberCount),
      totalDue: n(data?.totalDue),
      cashInHand: n(data?.cashInHand),
      todayCollected: n(data?.todayCollected),
    };
  },

  /* ------------------------------- রসিদ বই ------------------------------- */
  receiptBooks: async (silent = true): Promise<DonorReceiptBook[]> => {
    const res = await api.get(`${BASE}/receipt-books`, { silent });
    return listOf<DonorReceiptBook>(unwrap(res.data), "books").map(normalizeBook);
  },
  createReceiptBook: async (body: DonorReceiptBookBody): Promise<DonorReceiptBook> => {
    const res = await api.post(`${BASE}/receipt-books`, body);
    return mutated(normalizeBook(unwrap<DonorReceiptBook>(res.data)));
  },
  updateReceiptBook: async (id: number, body: Partial<DonorReceiptBookBody>): Promise<DonorReceiptBook> => {
    const res = await api.put(`${BASE}/receipt-books/${id}`, body);
    return mutated(normalizeBook(unwrap<DonorReceiptBook>(res.data)));
  },
  removeReceiptBook: async (id: number): Promise<void> => {
    await api.delete(`${BASE}/receipt-books/${id}`);
    mutated(null);
  },
  /** Leaf grid. Accepts a bare leaf array or `{ book?, leaves, gaps }`. */
  bookLeaves: async (id: number): Promise<DonorBookLeaves> => {
    const res = await api.get(`${BASE}/receipt-books/${id}/leaves`, { silent: true });
    const data = unwrap<unknown>(res.data);
    const obj = (data && typeof data === "object" && !Array.isArray(data) ? data : {}) as { book?: DonorReceiptBook; gaps?: unknown };
    const leaves = listOf<DonorLeaf>(data, "leaves").map((leaf) => ({
      ...leaf,
      leafNo: n(leaf.leafNo),
      state: (leaf.state || "UNUSED") as DonorLeaf["state"],
      payment: leaf.payment
        ? {
            ...leaf.payment,
            id: n(leaf.payment.id),
            amount: n(leaf.payment.amount),
            paidOn: String(leaf.payment.paidOn ?? "").slice(0, 10),
            member: { memberNo: n(leaf.payment.member?.memberNo), name: String(leaf.payment.member?.name ?? "") },
          }
        : undefined,
      void: leaf.void ? { id: n(leaf.void.id), reason: String(leaf.void.reason ?? "") } : undefined,
    }));
    return {
      book: obj.book ? normalizeBook(obj.book) : null,
      leaves,
      gaps: Array.isArray(obj.gaps) ? numList(obj.gaps) : computeGaps(leaves),
    };
  },
  voidLeaf: async (bookId: number, body: { leafNo: number; reason: string }): Promise<void> => {
    await api.post(`${BASE}/receipt-books/${bookId}/voids`, body);
    mutated(null);
  },
  removeVoid: async (voidId: number): Promise<void> => {
    await api.delete(`${BASE}/receipt-voids/${voidId}`);
    mutated(null);
  },

  /* ---------------------------- রিমাইন্ডার SMS ---------------------------- */
  reminderSettings: async (): Promise<DonorReminderSettings> => {
    const res = await api.get(`${BASE}/reminders/settings`, { silent: true });
    const data = unwrap<Partial<DonorReminderSettings>>(res.data);
    return {
      autoEnabled: data?.autoEnabled === true,
      dayOfMonth: n(data?.dayOfMonth) || 5,
      minDueMonths: n(data?.minDueMonths) || 1,
      template: data?.template ?? null,
      defaultTemplate: data?.defaultTemplate || undefined,
    };
  },
  saveReminderSettings: async (body: Omit<DonorReminderSettings, "defaultTemplate">): Promise<void> => {
    await api.put(`${BASE}/reminders/settings`, body);
    mutated(null);
  },
  reminderPreview: async (body: DonorReminderFilter): Promise<DonorReminderPreview> => {
    const res = await api.post(`${BASE}/reminders/preview`, body);
    const data = unwrap<Partial<DonorReminderPreview>>(res.data);
    return {
      recipients: arr<DonorReminderPreview["recipients"][number]>(data?.recipients).map((r) => ({
        ...r,
        memberNo: n(r.memberNo),
        due: n(r.due),
        months: n(r.months),
        text: String(r.text ?? ""),
      })),
      skipped: arr<DonorReminderPreview["skipped"][number]>(data?.skipped).map((s) => ({ ...s, memberNo: n(s.memberNo) })),
      smsCount: n(data?.smsCount),
    };
  },
  sendReminders: async (body: DonorReminderFilter): Promise<DonorReminderSendResult> => {
    const res = await api.post(`${BASE}/reminders/send`, body);
    const data = unwrap<Partial<DonorReminderSendResult>>(res.data);
    mutated(null);
    return { sent: n(data?.sent), failed: n(data?.failed), skipped: n(data?.skipped) };
  },
  reminderLogs: async (params: { month?: string; status?: string }): Promise<DonorReminderLog[]> => {
    const res = await api.get(`${BASE}/reminders/logs`, { params, silent: true });
    return listOf<DonorReminderLog>(unwrap(res.data), "logs").map((log) => {
      const member = log.member as DonorReminderLog["member"];
      return {
        ...log,
        id: n(log.id),
        member: member ? { ...member, memberNo: n(member.memberNo) } : null,
        month: String(log.month ?? "").slice(0, 7),
        error: log.error ?? null,
      };
    });
  },

  /* ---------------------------- নতুন রিপোর্ট ---------------------------- */
  collectorsReport: async (params: { from?: string; to?: string }): Promise<DonorCollectorReportRow[]> => {
    const res = await api.get(`${BASE}/reports/collectors`, { params });
    return listOf<DonorCollectorReportRow>(unwrap(res.data)).map((row) => ({
      collector: ref(row.collector),
      members: n(row.members),
      collected: n(row.collected),
      handedOver: n(row.handedOver),
      cashInHand: n(row.cashInHand),
      dueTotal: n(row.dueTotal),
    }));
  },
  receiptAudit: async (): Promise<DonorReceiptAuditRow[]> => {
    const res = await api.get(`${BASE}/reports/receipt-audit`);
    return listOf<DonorReceiptAuditRow & { id?: unknown }>(unwrap(res.data), "books").map((row) => ({
      bookId: nullableNum(row.bookId ?? row.id),
      bookNo: String(row.bookNo ?? ""),
      collector: ref(row.collector),
      used: n(row.used),
      voided: n(row.voided),
      gaps: numList(row.gaps),
      duplicates: numList(row.duplicates),
    }));
  },
  /* =============================== Phase 3 =============================== */

  /* ------------------------- অনলাইন চাঁদার আবেদন ------------------------- */
  claims: async (params: { status: DonorClaimStatus; page?: number; pageSize?: number }, silent = false): Promise<DonorClaimList> => {
    const res = await api.get(`${BASE}/claims`, { params, silent });
    const data = unwrap<Partial<DonorClaimList> | DonorClaim[]>(res.data);
    const items = listOf<DonorClaim>(data, "claims").map(normalizeClaim);
    const obj = (data && !Array.isArray(data) ? data : {}) as Partial<DonorClaimList>;
    const counts = obj.counts && typeof obj.counts === "object" ? (Object.fromEntries(Object.entries(obj.counts).map(([k, v]) => [k, n(v)])) as DonorClaimList["counts"]) : null;
    return { items, total: obj.total === undefined ? items.length : n(obj.total), pendingCount: n(obj.pendingCount ?? counts?.PENDING), counts };
  },
  claimsPendingCount: async (): Promise<number> => {
    const res = await api.get(`${BASE}/claims/pending-count`, { silent: true });
    const data = unwrap<{ count?: unknown } | number>(res.data);
    return typeof data === "number" ? data : n(data?.count);
  },
  approveClaim: async (id: number, body: DonorClaimApproveBody): Promise<DonorClaimApproveResult> => {
    const res = await api.post(`${BASE}/claims/${id}/approve`, body);
    const data = unwrap<{ claim?: DonorClaim; receipt?: DonorReceipt }>(res.data);
    return mutated({ claim: data?.claim ? normalizeClaim(data.claim) : null, receipt: normalizeReceipt(data?.receipt as DonorReceipt) });
  },
  rejectClaim: async (id: number, body: { reason: string; sendSms?: boolean }): Promise<DonorClaim | null> => {
    const res = await api.post(`${BASE}/claims/${id}/reject`, body);
    const data = unwrap<DonorClaim | { claim?: DonorClaim } | null>(res.data);
    const raw = data && typeof data === "object" && "claim" in data ? data.claim : (data as DonorClaim | null);
    return mutated(raw ? normalizeClaim(raw) : null);
  },

  /* ------------------------------ সদস্য পোর্টাল ------------------------------ */
  portalSettings: async (): Promise<DonorPortalSettings> => {
    const res = await api.get(`${BASE}/portal/settings`, { silent: true });
    return normalizePortalSettings(unwrap<Partial<DonorPortalSettings>>(res.data));
  },
  savePortalSettings: async (body: Pick<DonorPortalSettings, "enabled" | "allowOnlineClaim" | "payInstructions">): Promise<DonorPortalSettings> => {
    const res = await api.put(`${BASE}/portal/settings`, body);
    return mutated(normalizePortalSettings({ ...body, ...unwrap<Partial<DonorPortalSettings>>(res.data) }));
  },
  portalAccount: async (memberNo: number): Promise<DonorPortalAccountInfo> => {
    const res = await api.get(`${BASE}/${memberNo}/portal`, { silent: true });
    const data = unwrap<Partial<DonorPortalAccountInfo>>(res.data);
    return {
      phone: data?.phone || null,
      hasAccount: data?.hasAccount === true,
      mustChangePassword: data?.mustChangePassword === true,
      lastLoginAt: data?.lastLoginAt || null,
      isActive: data?.isActive !== false,
      lockedUntil: data?.lockedUntil || null,
      passwordResetAt: data?.passwordResetAt || null,
    };
  },
  resetPortalPassword: async (memberNo: number): Promise<DonorPortalResetResult> => {
    const res = await api.post(`${BASE}/${memberNo}/portal/reset-password`, {});
    const data = unwrap<Partial<DonorPortalResetResult>>(res.data);
    return { phone: String(data?.phone ?? ""), temporaryPassword: String(data?.temporaryPassword ?? "") };
  },

  /* --------------------------- পুরনো দাতা আমদানি --------------------------- */
  importCandidates: async (params: DonorImportFilter): Promise<DonorImportCandidates> => {
    const res = await api.get(`${BASE}/import/candidates`, { params });
    const data = unwrap<Partial<DonorImportCandidates> | DonorImportGroup[]>(res.data);
    const groups = listOf<DonorImportGroup>(data, "groups").map(normalizeImportGroup);
    const obj = (data && !Array.isArray(data) ? data : {}) as Partial<DonorImportCandidates>;
    return { groups, totalGroups: obj.totalGroups === undefined ? groups.length : n(obj.totalGroups) };
  },
  /** Same from/to/fund filter as the list, so the entries match the group shown. */
  importEntries: async (key: string, params: Pick<DonorImportFilter, "from" | "to" | "fund"> = {}): Promise<DonorImportEntry[]> => {
    const res = await api.get(`${BASE}/import/candidates/${encodeURIComponent(key)}/entries`, { params, silent: true });
    return listOf<DonorImportEntry>(unwrap(res.data), "entries").map((row) => ({
      id: n(row.id),
      entryDate: String(row.entryDate ?? "").slice(0, 10),
      amount: n(row.amount),
      fund: row.fund || null,
      category: row.category || null,
      receiptNo: row.receiptNo ? String(row.receiptNo) : null,
      description: row.description || null,
      paymentMethod: row.paymentMethod || null,
    }));
  },
  applyImport: async (items: DonorImportItem[]): Promise<DonorImportResult> => {
    const res = await api.post(`${BASE}/import/apply`, { items });
    const data = unwrap<Partial<DonorImportResult>>(res.data);
    return mutated({ created: n(data?.created), linked: n(data?.linked), payments: n(data?.payments), skipped: n(data?.skipped) });
  },

};

function normalizeStatement(data: DonorStatement): DonorStatement {
  return {
    member: normalizeMember(data?.member),
    pledges: arr<DonorStatement["pledges"][number]>(data?.pledges).map((p) => ({ ...p, amount: n(p.amount) })),
    periods: arr<DonorStatement["periods"][number]>(data?.periods).map((p) => ({
      ...p,
      periodStart: String(p.periodStart || "").slice(0, 7),
      amount: n(p.amount),
      paid: n(p.paid),
    })),
    payments: arr<DonorStatement["payments"][number]>(data?.payments).map((p) => ({
      ...p,
      amount: n(p.amount),
      collector:
        ref(p.collector) ??
        ref((p as unknown as { collectorName?: unknown }).collectorName, (p as unknown as { collectorId?: unknown }).collectorId),
      bookReceiptNo: nullableNum(p.bookReceiptNo),
      ...normalizeSource(p as unknown as Record<string, unknown>),
    })),
    waivers: arr<DonorWaiver>(data?.waivers).map((w) => ({ ...w, periodStart: String(w.periodStart || "").slice(0, 7) })),
    totals: normalizeTotals(data?.totals),
  };
}

const PAYMENT_SOURCES: DonorPaymentSource[] = ["OFFICE", "PORTAL", "IMPORT"];

/** Phase 3: payment source + legacy flag (accepts `legacy` or `isLegacy`). */
function normalizeSource(raw: Record<string, unknown>): { source: DonorPaymentSource; legacy: boolean } {
  const legacy = raw?.legacy === true || raw?.isLegacy === true;
  const value = String(raw?.source ?? "").toUpperCase() as DonorPaymentSource;
  const source = PAYMENT_SOURCES.includes(value) ? value : legacy ? "IMPORT" : "OFFICE";
  return { source, legacy: legacy || source === "IMPORT" };
}

function normalizeClaim(raw: DonorClaim): DonorClaim {
  const member = (raw?.member ?? {}) as Partial<DonorClaim["member"]>;
  const reviewedBy = ref((raw as unknown as { reviewedBy?: unknown })?.reviewedBy);
  return {
    id: n(raw?.id),
    member: { memberNo: n(member.memberNo), name: String(member.name ?? ""), phone: member.phone || null },
    amount: n(raw?.amount),
    method: String(raw?.method ?? "other"),
    senderNumber: raw?.senderNumber || null,
    trxId: raw?.trxId || null,
    paidOn: String(raw?.paidOn ?? "").slice(0, 10),
    note: raw?.note || null,
    status: (raw?.status || "PENDING") as DonorClaim["status"],
    createdAt: String(raw?.createdAt ?? ""),
    reviewedByName: raw?.reviewedByName ?? reviewedBy?.name ?? null,
    reviewedAt: raw?.reviewedAt || null,
    rejectReason: raw?.rejectReason || null,
    paymentId: nullableNum(raw?.paymentId),
    receiptNo: raw?.receiptNo ? String(raw.receiptNo) : null,
  };
}

function normalizePortalSettings(data: Partial<DonorPortalSettings> | null | undefined): DonorPortalSettings {
  return {
    enabled: data?.enabled === true,
    allowOnlineClaim: data?.allowOnlineClaim !== false,
    payInstructions: data?.payInstructions ?? null,
    portalUrl: data?.portalUrl || null,
    portalPath: data?.portalPath || null,
    available: data?.available !== false,
    hasPaymentMethods: data?.hasPaymentMethods !== false,
  };
}

function normalizeImportGroup(raw: DonorImportGroup): DonorImportGroup {
  const match = raw?.match;
  return {
    key: String(raw?.key ?? ""),
    name: String(raw?.name ?? ""),
    phone: raw?.phone || null,
    address: raw?.address || null,
    count: n(raw?.count),
    total: n(raw?.total),
    firstDate: raw?.firstDate ? String(raw.firstDate).slice(0, 10) : null,
    lastDate: raw?.lastDate ? String(raw.lastDate).slice(0, 10) : null,
    funds: arr<unknown>(raw?.funds).map(String).filter(Boolean),
    accountIds: arr<unknown>(raw?.accountIds).map(n).filter((id) => id > 0),
    match: match && n(match.memberNo) > 0 ? { memberNo: n(match.memberNo), name: String(match.name ?? "") } : null,
  };
}
