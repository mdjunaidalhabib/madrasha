import { Request, Response, NextFunction } from "express";
import { logActivity } from "../utils/activity.util";
import { logger } from "../logger/logger";
import { prisma } from "../database/prisma";
import {
  ActivitySnapshot,
  SnapshotResult,
  buildSnapshotDetails,
  findSnapshotLoader,
} from "../utils/activityDetails";
import { findBulkDescriber } from "../utils/activityBulkDetails";
import {
  activityContext,
  sameActivityModule,
  type ActivityRequestContext,
} from "../utils/activityContext";
import { describeActivityRequest, responseEntityId } from "../utils/activityRequestDetails";
import { preparePlatformAudit } from "../../modules/super-admin/platform-activity.audit";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const ACTION_BY_METHOD: Record<string, string> = {
  POST: "CREATE",
  PUT: "UPDATE",
  PATCH: "UPDATE",
  DELETE: "DELETE",
};

// Background refresh, activity queries and read-only POSTs (previews, a
// password re-check) change nothing, so they would only bury real actions.
const IGNORED_PATHS = new Set([
  "auth/refresh",
  "activity",
  "auth/verify-password",
  "promotion/preview",
  "promotion/target-preview",
  "billing/sms/preview",
  // Only computes the QR codes printed on ID cards.
  "attendance-qr/tokens",
  "super/platform-settings/logo/preview",
  "super/tutorial-videos/lookup",
  "settings/branding/icon-preview",
  // অনলাইন ক্লাস: preview only computes dates/conflicts; a guardian's join
  // click is attendance, not an institution action.
  "online-classes/preview",
  // দাতা সদস্য: reminder preview only renders the SMS list.
  "donor-members/reminders/preview",
  "guardian/students/online-classes/join",
  // Reading a teacher message is not an institution action worth a log row.
  "guardian/messages/read",
]);

function deriveEntity(originalUrl: string): { entity: string; entityId: number | null } {
  const pathOnly = originalUrl.split("?")[0].replace(/^\/api\//, "");
  const segments = pathOnly.split("/").filter(Boolean);

  const nameSegments: string[] = [];
  let entityId: number | null = null;
  for (const segment of segments) {
    if (/^\d+$/.test(segment)) {
      if (entityId === null) entityId = Number(segment);
    } else {
      nameSegments.push(segment);
    }
  }

  return { entity: nameSegments.join("/") || segments[0] || "unknown", entityId };
}

// DELETE on these only soft-deletes (moves to ট্র্যাশ) - see each repository.
const SOFT_DELETE_ENTITIES = new Set([
  "students",
  "teachers",
  "staff",
  "exams",
  "results",
  "madrasa-divisions",
  "madrasa-classes",
  "madrasa-books",
]);

/** A plain "what was done" line for delete/trash actions, so the details say
 * whether the record went to trash, was wiped for good, or came back -
 * the record summary alone doesn't tell them apart. */
function actionNote(method: string, entity: string): string | null {
  if (entity.startsWith("trash/") && entity.endsWith("/restore"))
    return "কাজ: ট্র্যাশ থেকে পুনরুদ্ধার করা হয়েছে";
  if (method !== "DELETE") return null;
  if (SOFT_DELETE_ENTITIES.has(entity))
    return "কাজ: ট্র্যাশে সরানো হয়েছে — চাইলে ট্র্যাশ থেকে পুনরুদ্ধার করা যাবে";
  if (entity.startsWith("trash/"))
    return "কাজ: ট্র্যাশ থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে — আর ফেরত আনা যাবে না";
  if (entity === "students/rejected-application")
    return "কাজ: বাতিল হওয়া ভর্তি আবেদন স্থায়ীভাবে মুছে ফেলা হয়েছে";
  return null;
}

/** "অভিভাবক: নাম (মোবাইল)" - who acted, for guardian-portal rows. */
async function guardianHeadline(guardianId: number): Promise<string> {
  const guardian = await prisma.guardian
    .findUnique({ where: { id: guardianId }, select: { name: true, phone: true } })
    .catch(() => null);
  if (!guardian) return `অভিভাবক অ্যাকাউন্ট #${guardianId}`;
  return `অভিভাবক: ${guardian.name || "নাম নেই"} (${guardian.phone})`;
}

/** Puts the note right under the headline (first line) of the details. */
function withActionNote(details: string | null, note: string | null): string | null {
  if (!note) return details;
  if (!details) return note;
  const [headline, ...rest] = details.split("\n");
  return [headline, note, ...rest].join("\n");
}

// Snapshot of the record (see utils/activityDetails.ts) so the log can say
// "field: old → new" instead of a bare id. Taken before the handler runs, when
// the request isn't tenant-resolved yet - so the lookup is by id alone and the
// snapshot's own madrasaId is checked against the tenant on "finish".
async function loadSnapshot(
  entity: string,
  entityId: number | null,
): Promise<SnapshotResult> {
  if (entityId === null) return null;
  const loader = findSnapshotLoader(entity);
  if (!loader) return null;
  try {
    return await loader(entityId);
  } catch (error) {
    logger.error("Activity log snapshot failed", error);
    return null;
  }
}

/**
 * Auto-records every successful create/update/delete request as an activity
 * log row, so the audit trail covers the whole app instead of only the
 * handful of places that call logActivity() by hand. Registered early in
 * app.ts (like requestLogger) so this listener is attached before any route
 * handler runs; by the time res "finish" fires, req.user/req.tenant are
 * already populated if the matched route set them.
 */
export const activityLoggerMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const context: ActivityRequestContext = { logged: [] };
  return activityContext.run(context, () => {
    const platformTest = req.method === "GET" && /^\/api\/super\/platform-settings\/(email\/test|sms\/balance)(?:\?|$)/.test(req.originalUrl);
    if (!MUTATING_METHODS.has(req.method) && !platformTest) return next();

    const { entity, entityId } = deriveEntity(req.originalUrl);
    if (IGNORED_PATHS.has(entity)) return next();

    if (entity.startsWith("super/") || entity.startsWith("website/super/")) {
      const audit = preparePlatformAudit(req, context);
      let reply: unknown = null;
      const originalJson = res.json.bind(res);
      res.json = (payload: unknown) => { reply = payload; return originalJson(payload); };
      res.on("finish", () => {
        // Polled checks (domain verify) flag res.locals when they changed nothing.
        if (res.statusCode >= 200 && res.statusCode < 300 && !res.locals.skipActivityLog)
          void audit.finish(reply).catch((error) => logger.error("Platform activity log failed", error));
      });
      void audit.ready.finally(() => next());
      return;
    }

    const bulk = findBulkDescriber(entity);
    const beforePromise = loadSnapshot(entity, entityId);
    const bulkBeforePromise: Promise<unknown> = bulk?.before
      ? bulk.before(req.body).catch((error) => {
          logger.error("Activity log bulk snapshot failed", error);
          return null;
        })
      : Promise.resolve(null);

    // Bulk describers read the handler's reply (counts, per-row preview).
    let responseBody: unknown = null;
    {
      const originalJson = res.json.bind(res);
      res.json = (payload: unknown) => {
        responseBody = payload;
        return originalJson(payload);
      };
    }

    res.on("finish", () => {
      if (res.locals.websiteActivityHandled || res.locals.skipActivityLog) return;
      if (res.statusCode < 200 || res.statusCode >= 300) return;

      const madrasaId = req.tenant?.madrasa_id;
      const userId = req.user?.id ?? null;
      // Guardian-portal actions (ছুটির আবেদন, পাসওয়ার্ড) have no admin user but
      // the institution still needs them in its log.
      const guardian = req.guardian;
      const guardianId =
        !userId && entity.startsWith("guardian/") && guardian && guardian.madrasaId === madrasaId
          ? guardian.guardianId
          : null;
      if (!madrasaId || (!userId && !guardianId)) return;
      // Detailed service events take precedence. New routes still get a fallback.
      if (
        context.logged.some(
          (entry) =>
            entry.madrasaId === madrasaId &&
            entry.userId === userId &&
            sameActivityModule(entity, entry.entity),
        )
      )
        return;

      (async () => {
        const resolvedId =
          entityId ?? (req.method === "POST" ? responseEntityId(responseBody) : null);
        const own = (s: SnapshotResult): ActivitySnapshot | null =>
          (Array.isArray(s) ? s.find((one) => one.madrasaId === madrasaId) : s?.madrasaId === madrasaId ? s : null) ??
          null;
        const before = own(await beforePromise);
        // Restore only flips deletedAt, so a before/after diff would read "no
        // change" - log the restored record's summary instead, like a delete.
        const after =
          req.method === "DELETE" || entity.endsWith("/restore")
            ? null
            : own(await loadSnapshot(entity, resolvedId));
        // An edit whose record can no longer be found by the same id (e.g. a
        // shared কিতাব copied to this madrasa's own row on rename): name the
        // old record, then what was sent, instead of a bare summary.
        const editedAway =
          before && !after && (req.method === "PUT" || req.method === "PATCH")
            ? [before.title, describeActivityRequest(req.body, responseBody, null)].join("\n")
            : null;
        const bulkDetails = bulk
          ? await bulk
              .describe({
                madrasaId,
                body: req.body,
                response: responseBody,
                before: await bulkBeforePromise,
              })
              .catch((error) => {
                logger.error("Activity log bulk details failed", error);
                return null;
              })
          : null;
        let details = withActionNote(
          bulkDetails ??
            editedAway ??
            buildSnapshotDetails(before, after) ??
            describeActivityRequest(req.body, responseBody, resolvedId),
          actionNote(req.method, entity),
        );
        if (guardianId) details = [await guardianHeadline(guardianId), details].filter(Boolean).join("\n");

        await logActivity({
          madrasa_id: madrasaId,
          user_id: userId,
          action: ACTION_BY_METHOD[req.method] ?? req.method,
          entity,
          entity_id: resolvedId,
          details,
        });
      })().catch((error) => logger.error("Auto activity log failed", error));
    });

    // Hold the handler until the "before" snapshots are read - otherwise the
    // update could land first and the diff would show no change.
    Promise.allSettled([beforePromise, bulkBeforePromise]).finally(() => next());
  });
};
