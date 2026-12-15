import { Request, Response, NextFunction } from "express";
import { prisma } from "../database/prisma";
import { logger } from "../logger/logger";
import { t } from "../i18n";
import { env } from "../config/env";
import { getSubscriptionState, subscriptionSuspendedBody } from "../subscription/subscription-state";
import { adminRequestHost } from "../utils/admin-domain.util";
import { PUBLIC_CONTACT_SELECT, publicInstitutionContact } from "../subscription/suspension";

function normalizeSlug(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");
}

async function getSlugFromRequest(req: Request) {
  // A connected admin domain pins ALL tenant requests, including login,
  // refresh and password recovery. Explicit headers cannot select another tenant.
  const adminHost = adminRequestHost(req);
  if (adminHost) {
    const institution = await prisma.madrasa.findFirst({
      where: { adminDomain: adminHost, deletedAt: null }, select: { slug: true },
    });
    if (institution) return institution.slug;
  }
  // Path-based tenant mode: frontend sends this header from /:madrasaSlug/admin/*
  const headerSlug = normalizeSlug(req.headers["x-madrasa-slug"]);
  if (headerSlug) return headerSlug;

  // Optional API path support: /api/:madrasaSlug/...
  const paramSlug = normalizeSlug((req.params as any).madrasaSlug || (req.params as any).slug);
  if (paramSlug) return paramSlug;

  const querySlug = normalizeSlug(req.query.madrasaSlug || req.query.slug);
  if (querySlug) return querySlug;

  // Future-ready subdomain fallback: jamia.yourdomain.com
  const host = (req.headers.host || "").split(":")[0].toLowerCase();
  // NOTE: intentionally reads process.env directly (not the defaulted
  // appConfig.rootDomain) - this fallback must stay inert unless an
  // operator has explicitly set ROOT_DOMAIN.
  const rootDomain = process.env.ROOT_DOMAIN;
  if (rootDomain && host.endsWith(`.${rootDomain}`)) {
    const subdomain = host.replace(`.${rootDomain}`, "");
    if (subdomain && !subdomain.includes(".")) return normalizeSlug(subdomain);
  }

  // Defense-in-depth: a request landing directly on a tenant's own custom
  // domain without an X-Madrasa-Slug header (e.g. a staff bookmark hitting
  // an API route straight from that domain). The frontend's normal flow
  // resolves this client-side first (see resolve-domain) and always sends
  // the header afterwards - this DB lookup only covers requests that skip
  // that step entirely.
  if (host) {
    const madrasa = await prisma.madrasa.findFirst({ where: { customDomain: host }, select: { slug: true } });
    if (madrasa) return madrasa.slug;
  }

  return "";
}

const resolveTenant = (allowExpired: boolean) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    const slug = await getSlugFromRequest(req);

    if (!slug) {
      return res.status(400).json({
        message: t({ bn: "প্রতিষ্ঠানের slug আবশ্যক। উদাহরণ: /jamia/admin/login", en: "Institution slug required. Example: /jamia/admin/login" }),
      });
    }

    const madrasa = await prisma.madrasa.findUnique({
      where: { slug },
      select: { id: true, slug: true, isActive: true, deletedAt: true, websiteStatus: true, ...PUBLIC_CONTACT_SELECT },
    });

    // `code` lets clients tell a mistyped institution code (show a normal
    // form error) apart from a closed account (show the block screen).
    if (!madrasa) {
      return res.status(410).json({
        code: "TENANT_NOT_FOUND",
        message: t({
          bn: "এই কোডে কোনো প্রতিষ্ঠান পাওয়া যায়নি। কোডটি যাচাই করে আবার চেষ্টা করুন।",
          en: "No institution matches this code. Please check the code and try again.",
        }),
      });
    }

    if (madrasa.deletedAt) {
      return res.status(410).json({
        code: "TENANT_CLOSED",
        message: t({ bn: "এই প্রতিষ্ঠানের অ্যাকাউন্টটি বর্তমানে বন্ধ আছে", en: "This institution's account is currently closed" }),
      });
    }

    if (!madrasa.isActive && !allowExpired) {
      // Manual suspension by the super admin. Its own code (not a
      // subscription code) so clients never offer "renew" as the fix, and a
      // neutral message - staff/guardians see this, the reason is owner-only.
      return res.status(423).json({
        ...await subscriptionSuspendedBody(madrasa.id),
        code: "TENANT_SUSPENDED",
        message: t({ bn: "এই প্রতিষ্ঠানের সেবা সাময়িকভাবে বন্ধ আছে", en: "This institution's service is temporarily paused" }),
        institution: publicInstitutionContact(madrasa),
      });
    }

    // Auto-suspend: once the plan has expired (or none exists) the madrasa is
    // blocked on ordinary tenant routes. Login/session renewal and the
    // authenticated plan view use tenantPlanAccessMiddleware explicitly.
    // Renewing lifts expiry immediately. Kill switch: SUBSCRIPTION_ENFORCEMENT=false.
    if (env.subscriptionEnforcement && !allowExpired) {
      const state = await getSubscriptionState(madrasa.id);
      if (state !== "ACTIVE") {
        return res.status(423).json({
          ...await subscriptionSuspendedBody(madrasa.id),
          institution: publicInstitutionContact(madrasa),
        });
      }
    }

    req.tenant = {
      madrasa_id: madrasa.id,
      slug: madrasa.slug,
    };

    next();
  } catch (err: any) {
    logger.error("Tenant middleware error", err);
    return res.status(500).json({ message: t({ bn: "প্রতিষ্ঠান শনাক্ত করা যায়নি", en: "Tenant resolution failed" }) });
  }
};

export const tenantMiddleware = resolveTenant(false);
// DECISION: only login/session renewal and the authenticated plan view bypass expiry.
// Tenant existence, deletion and token ownership remain enforced.
export const tenantPlanAccessMiddleware = resolveTenant(true);
