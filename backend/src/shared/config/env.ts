import dotenv from "dotenv";

dotenv.config();

function required(name: string, fallback?: string) {
  const value = process.env[name] || fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function positiveNumber(name: string) {
  const value = Number(required(name));
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Environment variable ${name} must be a positive number`);
  }
  return value;
}

/**
 * Flat, backward-compatible env object - kept so nothing else in the
 * codebase breaks. New code should prefer the grouped `config` export
 * below (from `./index`) which organizes these same values by domain
 * (app / database / jwt / cors / rateLimit / upload).
 */
export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT || 5000),
  dbHost: required("DB_HOST", "localhost"),
  dbUser: required("DB_USER", "postgres"),
  dbPass: process.env.DB_PASS || "",
  dbName: required("DB_NAME"),
  // Prisma reads DATABASE_URL directly from process.env (see prisma/schema.prisma),
  // but we also build/export it here so a single .env with the old DB_* vars
  // still works without duplicating credentials.
  databaseUrl:
    process.env.DATABASE_URL ||
    `postgresql://${encodeURIComponent(process.env.DB_USER || "postgres")}:${encodeURIComponent(
      process.env.DB_PASS || "",
    )}@${process.env.DB_HOST || "localhost"}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME || ""}`,
  jwtSecret: required("JWT_SECRET"),
  // Short-lived on purpose - this is now just the access token (see
  // RefreshToken model / auth.service.ts#refreshAccessToken). A leaked
  // access token is only usable for this long; long-lived sessions live in
  // the DB-backed refresh token instead, which can be revoked server-side.
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "15m",
  refreshTokenExpiresInDays: Number(process.env.REFRESH_TOKEN_EXPIRES_IN_DAYS || 30),
  // A session unused this many days is over (refresh refused, hidden from the
  // device list) - abandoned logins (cleared cookies, incognito, old browser)
  // no longer pile up in "লগইন করা ডিভাইস" for the full refresh lifetime.
  // Set only via SESSION_IDLE_DAYS (no code default) - missing/invalid stops startup.
  sessionIdleDays: positiveNumber("SESSION_IDLE_DAYS"),
  rootDomain: process.env.ROOT_DOMAIN || "localhost",
  // PUBLIC URL of the ADMIN panel (e.g. "https://admin.example.com") - used
  // for links that end up in front of a real user's browser (password reset
  // emails, etc.), so it must always be the real public admin URL.
  // Falls back to building one from rootDomain when unset.
  // (Formerly named FRONTEND_BASE_URL - still read as a legacy fallback so
  // existing deployments keep working, but new setups should use ADMIN_BASE_URL.)
  adminBaseUrl: process.env.ADMIN_BASE_URL || process.env.FRONTEND_BASE_URL || "",
  // Where the server-side PDF export's headless browser navigates instead
  // (see report-export.service.ts) - separate from adminBaseUrl because
  // when backend and admin run as sibling containers on the same Docker
  // network (e.g. Coolify), the backend calling its own PUBLIC domain has to
  // go out to the internet and back in through the reverse proxy to reach a
  // container on the very same host/network - a "hairpin NAT" round trip
  // that can hang or time out entirely depending on the network setup. Set
  // this to the ADMIN app's internal Docker hostname (e.g.
  // "http://<admin-internal-hostname>") to route straight there instead.
  // IMPORTANT: the /:slug/print/reports/* routes exist only in the ADMIN app
  // (admin/src/app/router.tsx), NOT in the public "frontend" app - so this must
  // point at the admin container/domain. Pointing it at the public frontend
  // loads a page that never sets data-report-ready (PDF times out at
  // "render-wait").
  // Falls back to ADMIN_BASE_URL when unset (fine for local dev, or any
  // deployment where the two aren't on a shared internal network).
  internalAdminUrl: process.env.INTERNAL_ADMIN_URL || process.env.ADMIN_BASE_URL || process.env.FRONTEND_BASE_URL || "",
  corsOrigins: (process.env.CORS_ORIGIN || process.env.CORS_ORIGINS || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  // This is the GLOBAL limiter's ceiling (see app.ts) - an abuse backstop
  // covering every /api/* route, not a per-endpoint budget. It's now keyed
  // per signed-in user/tenant rather than raw IP (see rate-limit.config.ts),
  // so 1500 is per actor, not shared across an entire office's NAT'd IP - a
  // normal dashboard session (sidebar + widgets + polling, possibly several
  // staff at once) comfortably fits within this in a 15-minute window.
  // Previously 300, which one moderately active session could exhaust on
  // its own well before the window reset. Sensitive pre-auth endpoints
  // (login, password reset, refresh) have their own much tighter,
  // purpose-built limiters in their route files that are unaffected by this.
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 1500),
  jsonBodyLimit: process.env.JSON_BODY_LIMIT || "15mb",
  // ~3MB base64 safety limit per inline image (branding logo/banner/watermark, student photo, ...)
  maxInlineImageLength: Number(process.env.MAX_INLINE_IMAGE_LENGTH || 3_000_000),

  /* ================= EMAIL (nodemailer / SMTP) ================= */
  // All optional: when smtpHost is unset, EmailService logs "would have
  // sent" to the console instead of actually connecting anywhere, so the
  // app still runs (and is testable) before real SMTP credentials exist.
  smtpHost: process.env.SMTP_HOST || "",
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: process.env.SMTP_SECURE === "true", // true for port 465, false for 587/25
  smtpUser: process.env.SMTP_USER || "",
  smtpPass: process.env.SMTP_PASS || "",
  smtpFromName: process.env.SMTP_FROM_NAME || "Madrasa Management",
  smtpFromEmail: process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || "",

  /* ================= SMS (generic HTTP gateway) ================= */
  // Written generically (configurable URL/param names) since Bangladeshi
  // SMS gateways (SSLWireless, Alpha SMS, BulkSMSBD, ...) all differ
  // slightly in their request shape but are all a simple HTTP GET/POST
  // with an api key, sender id, number, and message. Point this at
  // whichever gateway you already have an account with.
  smsApiUrl: process.env.SMS_API_URL || "",
  smsApiKey: process.env.SMS_API_KEY || "",
  smsSenderId: process.env.SMS_SENDER_ID || "",
  // "GET" or "POST" - which HTTP method the gateway expects.
  smsHttpMethod: (process.env.SMS_HTTP_METHOD || "GET").toUpperCase(),
  // Query/body param names, since every gateway names these differently.
  smsParamApiKey: process.env.SMS_PARAM_API_KEY || "api_key",
  smsParamSenderId: process.env.SMS_PARAM_SENDER_ID || "senderid",
  smsParamNumber: process.env.SMS_PARAM_NUMBER || "number",
  smsParamMessage: process.env.SMS_PARAM_MESSAGE || "message",

  /* ================= FILE STORAGE (Cloudflare R2) ================= */
  // One platform-wide bucket for every upload; each madrasa writes under
  // madrasas/<slug>/ (see shared/storage/r2.service.ts). Uploads are
  // disabled (frontend shows "cloud storage not configured") until all five
  // are set.
  r2AccountId: process.env.R2_ACCOUNT_ID || "",
  r2AccessKeyId: process.env.R2_ACCESS_KEY_ID || "",
  r2SecretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "",
  r2Bucket: process.env.R2_BUCKET || "",
  // Public base URL of the bucket (custom domain or https://pub-xxxx.r2.dev).
  r2PublicUrl: (process.env.R2_PUBLIC_URL || "").replace(/\/+$/, ""),

  // 32-byte (64 hex char) key used to encrypt platform secrets (SMS API
  // key, SMTP password) before they're stored in the database.
  // Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  secretsEncryptionKey: process.env.SECRETS_ENCRYPTION_KEY || "",

  /* ================= ATTENDANCE DEVICES (ZKTeco K40 connector) ================= */
  // 32-byte (64 hex char) key used to AES-256-GCM encrypt the K40 comm
  // password stored on AttendanceDevice. Separate from SECRETS_ENCRYPTION_KEY
  // so the two can be rotated independently.
  deviceSecretEncKey: process.env.DEVICE_SECRET_ENC_KEY || "",
  // IANA timezone used to decide which calendar day a punch belongs to.
  attendanceTimezone: process.env.ATTENDANCE_TIMEZONE || "Asia/Dhaka",
  // Blocks every authenticated tenant API call once a madrasa's plan has
  // expired / is missing. Set SUBSCRIPTION_ENFORCEMENT=false only as an
  // emergency kill switch.
  subscriptionEnforcement: (process.env.SUBSCRIPTION_ENFORCEMENT || "true") !== "false",
  // In-process worker that sends queued attendance SMS (sms_queue table).
  smsWorkerEnabled: (process.env.SMS_WORKER_ENABLED || "true") !== "false",
  smsWorkerIntervalMs: Number(process.env.SMS_WORKER_INTERVAL_MS || 15_000),
  smsWorkerBatchSize: Number(process.env.SMS_WORKER_BATCH_SIZE || 20),
  smsMaxAttempts: Number(process.env.SMS_MAX_ATTEMPTS || 5),
  smsBackoffBaseSeconds: Number(process.env.SMS_BACKOFF_BASE_SECONDS || 60),
  smsBackoffMaxSeconds: Number(process.env.SMS_BACKOFF_MAX_SECONDS || 3600),
  smsStaleProcessingSeconds: Number(process.env.SMS_STALE_PROCESSING_SECONDS || 300),
  // A queued attendance SMS older than this is failed as "expired" instead of sent.
  smsMaxAgeHours: Number(process.env.SMS_MAX_AGE_HOURS || 12),
};
