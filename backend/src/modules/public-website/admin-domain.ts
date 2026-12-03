import type { Request, Response, NextFunction } from "express";
import { prisma } from "../../shared/database/prisma";
import { adminRequestHost } from "../../shared/utils/admin-domain.util";

// Independent of public-website status: staff must be able to log in even
// when their public website is disabled or their subscription needs renewal.
//
// `data: null` => the platform's own admin host (EMS branding, login asks for
// the institution code). An object => the institution's own admin domain:
// the admin panel shows a login page branded with this institution and never
// asks for a code.
export async function resolveAdminDomain(req: Request, res: Response, next: NextFunction) {
  try {
    const host = adminRequestHost(req);
    const institution = host
      ? await prisma.madrasa.findFirst({
          where: { adminDomain: host, deletedAt: null },
          select: {
            slug: true,
            name: true,
            reportLogo: true,
            address: true,
            institutionType: true,
            customDomain: true,
            websiteStatus: true,
          },
        })
      : null;
    res.setHeader("Cache-Control", "no-store");
    res.json({
      data: institution
        ? {
            slug: institution.slug,
            name: institution.name,
            logo: institution.reportLogo,
            // Extra details for the institution's branded login page.
            address: institution.address || null,
            institution_type: institution.institutionType,
            website:
              institution.customDomain && institution.websiteStatus !== "disabled"
                ? `https://${institution.customDomain}`
                : null,
          }
        : null,
    });
  } catch (error) {
    next(error);
  }
}
