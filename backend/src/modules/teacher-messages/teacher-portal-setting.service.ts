import { prisma } from "../../shared/database/prisma";
import { logActivity } from "../../shared/utils/activity.util";

/** শিক্ষক পোর্টাল switches (one row per madrasa; defaults when absent). */
export interface TeacherPortalSettings {
  guardianMessaging: boolean;
  teacherSms: boolean;
  /** Max SMS one teacher may send per day (0 = no limit). */
  smsDailyLimit: number;
  onlineClassCreate: boolean;
}

export const DEFAULT_TEACHER_PORTAL_SETTINGS: TeacherPortalSettings = {
  guardianMessaging: true,
  teacherSms: false,
  smsDailyLimit: 100,
  onlineClassCreate: true,
};

export const TEACHER_PORTAL_SETTINGS_ACTIVITY = "teacher-portal-settings";

export interface TeacherPortalSettingStore {
  find(madrasaId: number): Promise<TeacherPortalSettings | null>;
  upsert(madrasaId: number, data: TeacherPortalSettings): Promise<TeacherPortalSettings>;
}

const pick = (row: TeacherPortalSettings): TeacherPortalSettings => ({
  guardianMessaging: row.guardianMessaging,
  teacherSms: row.teacherSms,
  smsDailyLimit: row.smsDailyLimit,
  onlineClassCreate: row.onlineClassCreate,
});

const prismaStore: TeacherPortalSettingStore = {
  async find(madrasaId) {
    const row = await prisma.teacherPortalSetting.findUnique({ where: { madrasaId } });
    return row ? pick(row) : null;
  },
  async upsert(madrasaId, data) {
    const row = await prisma.teacherPortalSetting.upsert({ where: { madrasaId }, create: { madrasaId, ...data }, update: data });
    return pick(row);
  },
};

const KEYS = ["guardianMessaging", "teacherSms", "smsDailyLimit", "onlineClassCreate"] as const;
const LABELS: Record<keyof TeacherPortalSettings, string> = {
  guardianMessaging: "অভিভাবককে বার্তা",
  teacherSms: "শিক্ষকের SMS",
  smsDailyLimit: "দৈনিক SMS সীমা",
  onlineClassCreate: "শিক্ষকের অনলাইন ক্লাস তৈরি",
};

const show = (v: boolean | number) => (typeof v === "boolean" ? (v ? "চালু" : "বন্ধ") : String(v));

export class TeacherPortalSettingService {
  constructor(private readonly store: TeacherPortalSettingStore = prismaStore) {}

  async get(madrasaId: number): Promise<TeacherPortalSettings> {
    return (await this.store.find(madrasaId)) ?? { ...DEFAULT_TEACHER_PORTAL_SETTINGS };
  }

  async update(madrasaId: number, userId: number | null, patch: Partial<TeacherPortalSettings>): Promise<TeacherPortalSettings> {
    const before = await this.get(madrasaId);
    const next = { ...before } as Record<string, unknown>;
    for (const key of KEYS) if (patch[key] !== undefined) next[key] = patch[key];
    const saved = await this.store.upsert(madrasaId, next as unknown as TeacherPortalSettings);
    const changes = KEYS.filter((k) => before[k] !== saved[k]).map((k) => `${LABELS[k]}: ${show(before[k])} → ${show(saved[k])}`);
    await logActivity({
      madrasa_id: madrasaId,
      user_id: userId,
      action: "UPDATE",
      entity: TEACHER_PORTAL_SETTINGS_ACTIVITY,
      entity_id: null,
      details: ["শিক্ষক পোর্টাল সেটিংস", ...(changes.length ? changes : ["কোনো পরিবর্তন নেই"])].join("\n"),
    });
    return saved;
  }
}

export const teacherPortalSettingService = new TeacherPortalSettingService();
