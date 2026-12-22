/** দাতা সদস্য (donor member) module - API shapes for `/api/donor-members`.
 * Money = number, dates = "YYYY-MM-DD", months = "YYYY-MM". */

export type DonorFrequency = "MONTHLY" | "QUARTERLY" | "YEARLY" | "ONE_TIME";
export type DonorMemberStatus = "ACTIVE" | "INACTIVE" | "DECEASED" | "CANCELLED";
export type DonorPeriodStatus = "PAID" | "PARTIAL" | "DUE" | "WAIVED" | "ADVANCE";
export type DonorPaymentSource = "OFFICE" | "PORTAL" | "IMPORT";

export const DONOR_FREQUENCIES: DonorFrequency[] = ["MONTHLY", "QUARTERLY", "YEARLY", "ONE_TIME"];
export const DONOR_STATUSES: DonorMemberStatus[] = ["ACTIVE", "INACTIVE", "DECEASED", "CANCELLED"];

/* ------------------------------ Types (সদস্যের ধরণ) ------------------------------ */

export type DonorMemberType = {
  id: number;
  name: string;
  frequency: DonorFrequency;
  defaultAmount: number;
  fundName: string | null;
  categoryName: string | null;
  sortOrder: number;
  isActive: boolean;
  memberCount: number;
};

export type DonorTypeBody = {
  name: string;
  frequency: DonorFrequency;
  defaultAmount: number;
  fundName?: string | null;
  categoryName?: string | null;
  isActive?: boolean;
};

/* ------------------------------------ Members ----------------------------------- */

export type DonorTypeRef = { id: number; name: string };

/** `{ id, name }` reference (area, collector, user...). */
export type DonorRef = { id: number; name: string };

export type DonorMemberListItem = {
  memberNo: number;
  name: string;
  phone: string | null;
  /** Area NAME (normalized by the API client from `area` text or `area:{id,name}`). */
  area: string | null;
  areaRef: DonorRef | null;
  collector: DonorRef | null;
  photoUrl: string | null;
  status: DonorMemberStatus;
  type: DonorTypeRef | null;
  pledge: { amount: number; frequency: DonorFrequency } | null;
  totalDue: number;
  advanceBalance: number;
  lastPaidOn: string | null;
};

export type DonorMemberListResponse = {
  items: DonorMemberListItem[];
  total: number;
  summary: { members: number; active: number; totalDue: number };
};

export type DonorListParams = {
  search?: string;
  status?: DonorMemberStatus;
  typeId?: number;
  area?: string;
  areaId?: number;
  collectorId?: number;
  due?: "only";
  page?: number;
  pageSize?: number;
};

export type DonorPledge = {
  id: number;
  amount: number;
  frequency: DonorFrequency;
  /** "YYYY-MM" */
  startMonth: string;
  /** "YYYY-MM" | null (open pledge) */
  endMonth: string | null;
  createdAt?: string;
};

export type DonorTotals = {
  pledged: number;
  paid: number;
  waived: number;
  totalDue: number;
  advanceBalance: number;
  /** Phase 3: sum of পুরনো (imported, isLegacy) payments - history only, never allocated. */
  legacyPaid?: number;
};

export type DonorMemberDetail = {
  id?: number;
  memberNo: number;
  typeId: number | null;
  type: (DonorTypeRef & Partial<Pick<DonorMemberType, "frequency" | "defaultAmount" | "fundName" | "categoryName">>) | null;
  name: string;
  phone: string | null;
  altPhone: string | null;
  address: string | null;
  /** Area name (see DonorMemberListItem.area). */
  area: string | null;
  areaId: number | null;
  areaRef: DonorRef | null;
  collectorId: number | null;
  collector: DonorRef | null;
  photoUrl: string | null;
  referenceName: string | null;
  joinDate: string | null;
  status: DonorMemberStatus;
  smsOptIn: boolean;
  note: string | null;
  createdAt?: string;
  currentPledge: DonorPledge | null;
  totals: DonorTotals;
  lastPaidOn?: string | null;
};

export type DonorMemberBody = {
  memberNo?: number;
  typeId?: number | null;
  name: string;
  phone?: string | null;
  altPhone?: string | null;
  address?: string | null;
  /** Legacy text - unknown names are auto-created as areas by the backend. Prefer areaId. */
  area?: string | null;
  areaId?: number | null;
  collectorId?: number | null;
  photoUrl?: string | null;
  referenceName?: string | null;
  joinDate?: string | null;
  status?: DonorMemberStatus;
  smsOptIn?: boolean;
  note?: string | null;
  pledge?: DonorPledgeBody;
};

export type DonorPledgeBody = { amount: number; frequency: DonorFrequency; startMonth: string };

/* ----------------------------------- Statement ---------------------------------- */

export type DonorPeriod = {
  /** "YYYY-MM" */
  periodStart: string;
  label: string;
  amount: number;
  paid: number;
  status: DonorPeriodStatus;
};

export type DonorPaymentRow = {
  id: number;
  receiptNo: string;
  amount: number;
  paidOn: string;
  method: string | null;
  note: string | null;
  collectedByName: string | null;
  collector?: DonorRef | null;
  bookReceiptNo?: number | null;
  bookNo?: string | null;
  handoverId?: number | null;
  /** Phase 3: OFFICE (অফিস) | PORTAL (অনলাইন আবেদন) | IMPORT (পুরনো). */
  source?: DonorPaymentSource;
  /** Imported old accounts entry - never allocated to periods; delete = unlink. */
  legacy?: boolean;
};

export type DonorWaiver = { id: number; periodStart: string; reason: string };

export type DonorStatement = {
  member: DonorMemberDetail;
  pledges: DonorPledge[];
  periods: DonorPeriod[];
  payments: DonorPaymentRow[];
  waivers: DonorWaiver[];
  totals: DonorTotals;
};

/* ----------------------------------- Payments ----------------------------------- */

export type DonorPaymentBody = {
  amount: number;
  paidOn: string;
  method?: string;
  note?: string;
  fundName?: string;
  categoryName?: string;
  sendSms?: boolean;
  /** Who physically received the money (forced server-side for own-scoped collectors). */
  collectorId?: number;
  bookId?: number;
  /** Printed (manual) receipt-book leaf number. */
  bookReceiptNo?: number;
  /** Book assigned to another collector - accept anyway (manage only). */
  force?: boolean;
};

export type DonorReceipt = {
  receiptNo: string;
  paidOn: string;
  amount: number;
  amountInWords?: string;
  member: { memberNo: number; name: string; phone: string | null; address: string | null };
  periodsCovered: string[];
  method: string | null;
  fundName: string | null;
  categoryName: string | null;
  totalDueAfter: number;
  advanceAfter: number;
  bookReceiptNo?: number | null;
  bookNo?: string | null;
  collectorName?: string | null;
};

export type DonorPaymentResponse = {
  payment: DonorPaymentRow;
  receipt: DonorReceipt;
};

/* ------------------------------------ Reports ----------------------------------- */

export type DonorDuesRow = {
  memberNo: number;
  name: string;
  phone: string | null;
  area: string | null;
  collectorName?: string | null;
  typeName: string | null;
  dueMonths: number;
  totalDue: number;
  lastPaidOn: string | null;
};

export type DonorDuesReport = {
  rows: DonorDuesRow[];
  totals: { members?: number; totalDue?: number; dueMonths?: number };
};

export type DonorCollectionGroupBy = "month" | "type" | "area" | "collector";

export type DonorCollectionRow = { key: string; label: string; count: number; amount: number };

export type DonorCollectionReport = {
  rows: DonorCollectionRow[];
  total: number;
};

export type DonorSummary = {
  activeMembers: number;
  monthTarget: number;
  monthCollected: number;
  totalDue: number;
  newThisMonth: number;
};

/* ================================ Phase 2 ================================ */

/* ------------------------------ এলাকা (areas) ------------------------------ */

export type DonorArea = {
  id: number;
  name: string;
  defaultCollector: DonorRef | null;
  memberCount: number;
  sortOrder: number;
  isActive: boolean;
};

export type DonorAreaBody = { name: string; defaultCollectorId?: number | null; isActive?: boolean };

/* --------------------------- আদায়কারী (collectors) --------------------------- */

export type DonorCollector = {
  id: number;
  name: string;
  phone: string | null;
  user: DonorRef | null;
  isActive: boolean;
  memberCount: number;
  cashInHand: number;
  note?: string | null;
};

export type DonorCollectorBody = {
  name: string;
  phone?: string | null;
  userId?: number | null;
  isActive?: boolean;
  note?: string | null;
};

export type DonorLinkableUser = { id: number; name: string; phone: string | null };

/** GET /me/collector */
export type DonorMyCollector = {
  collector: { id: number; name: string; phone: string | null } | null;
  memberCount: number;
  totalDue: number;
  cashInHand: number;
  todayCollected: number;
};

/* ------------------------- জমা মেলানো (handovers) ------------------------- */

export type DonorPendingPayment = {
  id: number;
  receiptNo: string;
  bookReceiptNo: number | null;
  member: { memberNo: number; name: string };
  amount: number;
  paidOn: string;
  method?: string | null;
};

export type DonorHandover = {
  id: number;
  /** Per-madrasa জমা নং (null if the API doesn't send it). */
  handoverNo: number | null;
  collectorId: number | null;
  amount: number;
  handedOn: string;
  receivedByName: string | null;
  note: string | null;
  paymentCount: number;
  createdAt?: string;
};

export type DonorHandoverBody = { paymentIds: number[]; handedOn: string; note?: string };

export type DonorHandoverDetail = {
  handover: DonorHandover;
  collector: { id: number; name: string; phone: string | null };
  payments: DonorPendingPayment[];
};

/* ---------------------------- রসিদ বই (receipt books) ---------------------------- */

export type DonorReceiptBookStatus = "ACTIVE" | "RETURNED" | "CLOSED";
export const DONOR_BOOK_STATUSES: DonorReceiptBookStatus[] = ["ACTIVE", "RETURNED", "CLOSED"];

export type DonorReceiptBook = {
  id: number;
  bookNo: string;
  startNo: number;
  endNo: number;
  collector: DonorRef | null;
  issuedOn: string | null;
  status: DonorReceiptBookStatus;
  note: string | null;
  used: number;
  voided: number;
  remaining: number;
  nextLeaf: number | null;
};

export type DonorReceiptBookBody = {
  bookNo: string;
  startNo: number;
  endNo: number;
  collectorId?: number | null;
  issuedOn?: string | null;
  status?: DonorReceiptBookStatus;
  note?: string | null;
};

export type DonorLeafState = "USED" | "VOID" | "UNUSED";

export type DonorLeaf = {
  leafNo: number;
  state: DonorLeafState;
  payment?: { id: number; receiptNo: string; member: { memberNo: number; name: string }; amount: number; paidOn: string };
  void?: { id: number; reason: string };
};

export type DonorBookLeaves = {
  book: DonorReceiptBook | null;
  leaves: DonorLeaf[];
  /** UNUSED leaves below the highest USED leaf (সন্দেহজনক ফাঁকা পাতা). */
  gaps: number[];
};

/* ------------------------------ রিমাইন্ডার SMS ------------------------------ */

export type DonorReminderSettings = {
  autoEnabled: boolean;
  dayOfMonth: number;
  minDueMonths: number;
  /** null = the default template. */
  template: string | null;
  defaultTemplate?: string;
};

export type DonorReminderFilter = {
  memberNos?: number[];
  minDueMonths?: number;
  areaId?: number;
  collectorId?: number;
};

export type DonorReminderSkipReason = "NO_PHONE" | "SMS_OFF" | "NO_DUE" | "INACTIVE";

export type DonorReminderRecipient = { memberNo: number; name: string; phone: string; due: number; months: number; text: string };

export type DonorReminderPreview = {
  recipients: DonorReminderRecipient[];
  skipped: { memberNo: number; name: string; reason: string }[];
  smsCount: number;
};

export type DonorReminderSendResult = { sent: number; failed: number; skipped: number };

export type DonorReminderLog = {
  id: number;
  member: { memberNo: number; name: string; phone?: string | null } | null;
  /** "YYYY-MM" */
  month: string;
  kind: string;
  status: string;
  error: string | null;
  createdAt: string;
};

/* ---------------------------------- Reports ---------------------------------- */

export type DonorCollectorReportRow = {
  collector: DonorRef | null;
  members: number;
  collected: number;
  handedOver: number;
  cashInHand: number;
  dueTotal: number;
};

export type DonorReceiptAuditRow = {
  bookId: number | null;
  bookNo: string;
  collector: DonorRef | null;
  used: number;
  voided: number;
  gaps: number[];
  duplicates: number[];
};

/* ================================ Phase 3 ================================ */

/* ------------------------- অনলাইন চাঁদার আবেদন (claims) ------------------------- */

export type DonorClaimStatus = "PENDING" | "APPROVED" | "REJECTED";
export const DONOR_CLAIM_STATUSES: DonorClaimStatus[] = ["PENDING", "APPROVED", "REJECTED"];

/** bkash | nagad | rocket | bank | other (unknown values are shown as sent). */
export type DonorClaimMethod = string;

export type DonorClaim = {
  id: number;
  member: { memberNo: number; name: string; phone: string | null };
  amount: number;
  method: DonorClaimMethod;
  senderNumber: string | null;
  trxId: string | null;
  /** "YYYY-MM-DD" */
  paidOn: string;
  note: string | null;
  status: DonorClaimStatus;
  createdAt: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  rejectReason: string | null;
  paymentId: number | null;
  receiptNo: string | null;
};

export type DonorClaimList = {
  items: DonorClaim[];
  total: number;
  pendingCount: number;
  /** Per-status totals (sent by the list endpoint). */
  counts: Partial<Record<DonorClaimStatus, number>> | null;
};

export type DonorClaimApproveBody = {
  amount?: number;
  paidOn?: string;
  fundName?: string;
  categoryName?: string;
  sendSms?: boolean;
};

export type DonorClaimApproveResult = { claim: DonorClaim | null; receipt: DonorReceipt };

/* ------------------------------ সদস্য পোর্টাল ------------------------------ */

export type DonorPortalSettings = {
  enabled: boolean;
  allowOnlineClaim: boolean;
  payInstructions: string | null;
  /** Public site origin + "/donor" (read-only, from the API). */
  portalUrl?: string | null;
  /** Path part of the portal ("/donor" or "/<slug>/donor") - shown when the full URL is unknown. */
  portalPath?: string | null;
  /** FULL package + donor module active for this tenant. */
  available?: boolean;
  /** The website donation config has published payment methods (bKash/Nagad/bank). */
  hasPaymentMethods?: boolean;
};

/** GET /:memberNo/portal */
export type DonorPortalAccountInfo = {
  phone: string | null;
  hasAccount: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  isActive: boolean;
  /** Set while too many wrong passwords keep the account locked. */
  lockedUntil?: string | null;
  passwordResetAt?: string | null;
};

export type DonorPortalResetResult = { phone: string; temporaryPassword: string };

/* --------------------------- পুরনো দাতা আমদানি (import) --------------------------- */

export type DonorImportGroup = {
  key: string;
  name: string;
  phone: string | null;
  address: string | null;
  count: number;
  total: number;
  firstDate: string | null;
  lastDate: string | null;
  funds: string[];
  accountIds: number[];
  match: { memberNo: number; name: string } | null;
};

export type DonorImportCandidates = { groups: DonorImportGroup[]; totalGroups: number };

export type DonorImportFilter = { from?: string; to?: string; fund?: string; search?: string; minCount?: number };

export type DonorImportEntry = {
  id: number;
  entryDate: string;
  amount: number;
  fund: string | null;
  category: string | null;
  receiptNo: string | null;
  description: string | null;
  paymentMethod: string | null;
};

export type DonorImportCreate = {
  name: string;
  phone?: string;
  address?: string;
  typeId?: number;
  areaId?: number;
  collectorId?: number;
  pledge?: DonorPledgeBody;
};

export type DonorImportItem = { accountIds: number[]; memberNo?: number; create?: DonorImportCreate };

export type DonorImportResult = { created: number; linked: number; payments: number; skipped: number };
