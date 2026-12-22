import { Request, Response } from "express";
import { ApiError } from "../../shared/errors";
import { t } from "../../shared/i18n";
import { logger } from "../../shared/logger/logger";
import { positiveIntParam } from "../donor-member/donor-member.dto";
import { donorSessionOf } from "./donor-portal.auth";
import { DONOR_PORTAL_CODES } from "./donor-portal.constants";
import { changePasswordSchema, claimBodySchema, loginSchema, parseDto } from "./donor-portal.dto";
import { donorPortalService } from "./donor-portal.service";

/** Envelope {success, message?, data}; error `code`s (and other details) are
 * spread at the top level like the guardian portal, so the portal can react
 * to PORTAL_DISABLED / DONOR_LOGIN_LOCKED / DUPLICATE_TRX ... directly. */
const handle =
  (tag: string, fn: (req: Request, res: Response) => Promise<unknown>) =>
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof ApiError) {
        const details = err.details && typeof err.details === "object" && !Array.isArray(err.details) ? (err.details as Record<string, unknown>) : {};
        const isValidation = "fieldErrors" in details || "formErrors" in details;
        if ((details as { code?: string }).code === DONOR_PORTAL_CODES.LOGIN_LOCKED && typeof details.lockedUntil === "string") {
          const retryAfterSeconds = Math.max(0, Math.ceil((Date.parse(details.lockedUntil) - Date.now()) / 1000));
          res.setHeader("Retry-After", String(retryAfterSeconds));
          return res.status(err.statusCode).json({ success: false, message: err.message, ...details, retryAfterSeconds });
        }
        return res.status(err.statusCode).json({ success: false, message: err.message, ...(isValidation ? { errors: details } : details) });
      }
      logger.error(tag, err);
      return res.status(500).json({ success: false, message: t({ bn: "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।", en: "Something went wrong. Please try again." }) });
    }
  };

const madrasaIdOf = (req: Request) => Number(req.tenant!.madrasa_id);
const memberNoParam = (req: Request) => positiveIntParam(req.params.memberNo, t({ bn: "সদস্য নং", en: "Member no" }));

export const getConfig = handle("DONOR PORTAL CONFIG ERROR", async (req, res) => {
  res.json({ success: true, data: await donorPortalService.config(madrasaIdOf(req)) });
});

export const login = handle("DONOR PORTAL LOGIN ERROR", async (req, res) => {
  const body = parseDto(loginSchema, req.body);
  const data = await donorPortalService.login(madrasaIdOf(req), body.phone, body.password);
  res.json({ success: true, data });
});

export const changePassword = handle("DONOR PORTAL CHANGE PASSWORD ERROR", async (req, res) => {
  const body = parseDto(changePasswordSchema, req.body);
  const data = await donorPortalService.changePassword(donorSessionOf(res), body.currentPassword, body.newPassword);
  res.json({ success: true, message: t({ bn: "পাসওয়ার্ড আপডেট হয়েছে", en: "Password updated" }), data });
});

/** Stateless JWT: the portal drops its token; nothing to revoke server-side
 * short of changing the password (credentialVersion). */
export const logout = handle("DONOR PORTAL LOGOUT ERROR", async (_req, res) => {
  res.json({ success: true, data: { loggedOut: true } });
});

export const me = handle("DONOR PORTAL ME ERROR", async (_req, res) => {
  res.json({ success: true, data: await donorPortalService.me(donorSessionOf(res)) });
});

export const statement = handle("DONOR PORTAL STATEMENT ERROR", async (req, res) => {
  res.json({ success: true, data: await donorPortalService.statement(donorSessionOf(res), memberNoParam(req)) });
});

export const receipt = handle("DONOR PORTAL RECEIPT ERROR", async (req, res) => {
  res.json({ success: true, data: await donorPortalService.receipt(donorSessionOf(res), positiveIntParam(req.params.id)) });
});

export const listClaims = handle("DONOR PORTAL CLAIMS ERROR", async (_req, res) => {
  res.json({ success: true, data: await donorPortalService.listClaims(donorSessionOf(res)) });
});

export const submitClaim = handle("DONOR PORTAL CLAIM SUBMIT ERROR", async (req, res) => {
  const body = parseDto(claimBodySchema, req.body);
  const data = await donorPortalService.submitClaim(donorSessionOf(res), memberNoParam(req), body);
  res.status(201).json({
    success: true,
    message: t({ bn: "আবেদন জমা হয়েছে — যাচাইয়ের পর রসিদ পাবেন", en: "Claim submitted — you will get a receipt after verification" }),
    data,
  });
});
