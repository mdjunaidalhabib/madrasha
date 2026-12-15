import { Request, Response } from "express";
import { verifyWebsiteResetPassword } from "./website-reset-password";
import { websiteDonationService } from "./website-donation.service";
import { ApiError, BadRequestError } from "../../shared/errors";
import { HttpStatus } from "../../shared/constants";
import { websiteService, resolveTenantId } from "./website.service";
import { normalizeHost } from "../../shared/utils/host.util";
import { t } from "../../shared/i18n";
import { brandIconService } from "./brand-icon.service";
import { getWebsiteTemplate, saveWebsiteTemplate, uploadWebsiteTemplateImage, resetWebsiteToTemplate } from "./website-template.service";

export const getDonationAccess = async (req: Request, res: Response) => {
  try { res.json({ data: await websiteDonationService.get(Number(req.params.id)) }); }
  catch (error) { respondError(res, error); }
};
export const updateDonationAccess = async (req: Request, res: Response) => {
  try { res.json({ data: await websiteDonationService.setAccess(Number(req.params.id), req.body) }); }
  catch (error) { respondError(res, error); }
};
export const getOwnDonationSettings = async (req: Request, res: Response) => {
  try {
    const id = req.tenant?.madrasa_id;
    if (!id) throw new BadRequestError("Invalid institution ID");
    res.json({ data: await websiteDonationService.get(id) });
  } catch (error) { respondError(res, error); }
};
export const getOwnDonationDemo = async (req: Request, res: Response) => {
  try {
    const id = req.tenant?.madrasa_id;
    if (!id) throw new BadRequestError("Invalid institution ID");
    res.json({ data: await websiteDonationService.demo(id) });
  } catch (error) { respondError(res, error); }
};
export const saveOwnDonationSettings = async (req: Request, res: Response) => {
  try {
    const id = req.tenant?.madrasa_id;
    if (!id) throw new BadRequestError("Invalid institution ID");
    res.json({ data: await websiteDonationService.save(id, req.body) });
  } catch (error) { respondError(res, error); }
};
export const resetInstitutionWebsite = async (req: Request, res: Response) => {
  try {
    await verifyWebsiteResetPassword(req.user?.id, req.body?.password);
    await resetWebsiteToTemplate(Number(req.params.id));
    res.json({ message: t({ bn: "ওয়েবসাইট মূল ডেমোতে রিসেট হয়েছে", en: "Website reset to the main demo" }) });
  } catch (error) { respondError(res, error); }
};

export const resetOwnInstitutionWebsite = async (req: Request, res: Response) => {
  try {
    // The authenticated tenant is authoritative; body/query IDs cannot redirect a reset.
    const madrasaId = req.tenant?.madrasa_id;
    if (!madrasaId) throw new BadRequestError("Invalid institution ID");
    await verifyWebsiteResetPassword(req.user?.id, req.body?.password, madrasaId);
    await resetWebsiteToTemplate(madrasaId);
    res.json({ message: t({ bn: "ওয়েবসাইট মূল ডেমোতে রিসেট হয়েছে", en: "Website reset to the main demo" }) });
  } catch (error) { respondError(res, error); }
};

export const uploadDefaultWebsiteImage = async (req: Request, res: Response) => {
  try { res.json({ data: await uploadWebsiteTemplateImage(req.body.image) }); }
  catch (error) { respondError(res, error); }
};

export const getDefaultWebsiteTemplate = async (_req: Request, res: Response) => {
  try { res.json({ data: await getWebsiteTemplate() }); }
  catch (error) { respondError(res, error); }
};

export const updateDefaultWebsiteTemplate = async (req: Request, res: Response) => {
  try { res.json({ data: await saveWebsiteTemplate(req.body) }); }
  catch (error) { respondError(res, error); }
};

const respondError = (res: Response, error: unknown) => {
  if (error instanceof ApiError) {
    // The "site unavailable" block carries a code + the institution's public
    // contact for the maintenance page; other errors stay message-only.
    const details = error.details as { code?: unknown } | undefined;
    const extra = details && typeof details === "object" && details.code === "WEBSITE_UNAVAILABLE" ? details : {};
    return res.status(error.statusCode).json({ message: error.message, ...extra });
  }
  return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ message: (error as Error)?.message });
};

export const getPublicWebsite = async (req: Request, res: Response) => {
  try {
    const slug = String(req.params.slug || "").trim();
    const data = await websiteService.getPublicWebsite(slug);
    res.json({ data });
  } catch (error) {
    respondError(res, error);
  }
};

/**
 * Public, unauthenticated: the madrasa's favicon / PWA icon, rendered from the
 * logo in Branding Settings. 404 when the madrasa has no logo (no default icon).
 * `?v=<hash of the logo>` is added by the clients purely as a cache-buster, so a
 * versioned URL can be cached forever while an unversioned one revalidates.
 */
export const getPublicBrandIcon = async (req: Request, res: Response) => {
  try {
    const png = await brandIconService.getIcon(String(req.params.slug || ""), String(req.params.file || ""));
    // The global /api middleware marks everything no-store; icons are the one
    // thing that must be cacheable, and (via helmet's default CORP) must also
    // be loadable from the admin/frontend origins, which differ from the API's.
    res.removeHeader("Pragma");
    res.removeHeader("Expires");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Cache-Control", req.query.v ? "public, max-age=31536000, immutable" : "no-cache");
    res.type("image/png").send(png);
  } catch (error) {
    respondError(res, error);
  }
};

export const resolveDomain = async (req: Request, res: Response) => {
  try {
    const host = normalizeHost(req.headers.host);
    if (!host) throw new BadRequestError(t({ bn: "Host হেডার আবশ্যক", en: "Host header required" }));

    const data = await websiteService.resolveDomainToSlug(host);
    res.json({ data });
  } catch (error) {
    respondError(res, error);
  }
};

export const getWebsiteSettings = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    if (!madrasaId) throw new BadRequestError(t({ bn: "madrasa_id আবশ্যক", en: "madrasa_id required" }));

    const data = await websiteService.getWebsiteSettings(madrasaId);
    res.json({ data });
  } catch (error) {
    respondError(res, error);
  }
};

export const upsertWebsiteSettings = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    if (!madrasaId) throw new BadRequestError(t({ bn: "madrasa_id আবশ্যক", en: "madrasa_id required" }));

    await websiteService.upsertWebsiteSettings(madrasaId, req.body);
    res.json({ message: t({ bn: "ওয়েবসাইট সেটিংস সংরক্ষণ হয়েছে", en: "Website settings saved" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const upsertWebsitePage = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    if (!madrasaId) throw new BadRequestError(t({ bn: "madrasa_id আবশ্যক", en: "madrasa_id required" }));

    await websiteService.upsertWebsitePage(madrasaId, req.body);
    res.json({ message: t({ bn: "ওয়েবসাইট পেজ সংরক্ষণ হয়েছে", en: "Website page saved" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const deleteWebsitePage = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    const pageKey = String(req.params.pageKey || "").trim();
    if (!madrasaId || !pageKey) throw new BadRequestError(t({ bn: "অনুরোধটি সঠিক নয়", en: "Invalid request" }));

    await websiteService.deleteWebsitePage(madrasaId, pageKey);
    res.json({ message: t({ bn: "পেজ মুছে ফেলা হয়েছে", en: "Page deleted" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const saveWebsiteNotice = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    if (!madrasaId) throw new BadRequestError(t({ bn: "madrasa_id আবশ্যক", en: "madrasa_id required" }));

    const latest = await websiteService.saveWebsiteNotice(madrasaId, req.body);
    res.json({ message: t({ bn: "নোটিশ সংরক্ষণ হয়েছে", en: "Notice saved" }), data: latest });
  } catch (error) {
    respondError(res, error);
  }
};

export const deleteWebsiteNotice = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    const id = Number(req.params.id);
    if (!madrasaId || !id) throw new BadRequestError(t({ bn: "অনুরোধটি সঠিক নয়", en: "Invalid request" }));

    await websiteService.deleteWebsiteNotice(madrasaId, id);
    res.json({ message: t({ bn: "নোটিশ মুছে ফেলা হয়েছে", en: "Notice deleted" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const saveWebsiteGalleryItem = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    if (!madrasaId) throw new BadRequestError(t({ bn: "madrasa_id আবশ্যক", en: "madrasa_id required" }));

    const latest = await websiteService.saveWebsiteGalleryItem(madrasaId, req.body);
    res.json({ message: t({ bn: "গ্যালারি আইটেম সংরক্ষণ হয়েছে", en: "Gallery item saved" }), data: latest });
  } catch (error) {
    respondError(res, error);
  }
};

export const deleteWebsiteGalleryItem = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    const id = Number(req.params.id);
    if (!madrasaId || !id) throw new BadRequestError(t({ bn: "অনুরোধটি সঠিক নয়", en: "Invalid request" }));

    await websiteService.deleteWebsiteGalleryItem(madrasaId, id);
    res.json({ message: t({ bn: "গ্যালারি আইটেম মুছে ফেলা হয়েছে", en: "Gallery item deleted" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const saveWebsiteVideo = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    if (!madrasaId) throw new BadRequestError(t({ bn: "madrasa_id আবশ্যক", en: "madrasa_id required" }));

    const latest = await websiteService.saveWebsiteVideo(madrasaId, req.body);
    res.json({ message: t({ bn: "ভিডিও সংরক্ষণ হয়েছে", en: "Video saved" }), data: latest });
  } catch (error) {
    respondError(res, error);
  }
};

export const deleteWebsiteVideo = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    const id = Number(req.params.id);
    if (!madrasaId || !id) throw new BadRequestError(t({ bn: "অনুরোধটি সঠিক নয়", en: "Invalid request" }));

    await websiteService.deleteWebsiteVideo(madrasaId, id);
    res.json({ message: t({ bn: "ভিডিও মুছে ফেলা হয়েছে", en: "Video deleted" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const saveWebsiteSlide = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    if (!madrasaId) throw new BadRequestError(t({ bn: "madrasa_id আবশ্যক", en: "madrasa_id required" }));

    const latest = await websiteService.saveWebsiteSlide(madrasaId, req.body);
    res.json({ message: t({ bn: "স্লাইড সংরক্ষণ হয়েছে", en: "Slide saved" }), data: latest });
  } catch (error) {
    respondError(res, error);
  }
};

export const deleteWebsiteSlide = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    const id = Number(req.params.id);
    if (!madrasaId || !id) throw new BadRequestError(t({ bn: "অনুরোধটি সঠিক নয়", en: "Invalid request" }));

    await websiteService.deleteWebsiteSlide(madrasaId, id);
    res.json({ message: t({ bn: "স্লাইড মুছে ফেলা হয়েছে", en: "Slide deleted" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const saveWebsiteCommitteeMember = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    if (!madrasaId) throw new BadRequestError(t({ bn: "madrasa_id আবশ্যক", en: "madrasa_id required" }));

    const latest = await websiteService.saveWebsiteCommitteeMember(madrasaId, req.body);
    res.json({ message: t({ bn: "কমিটি সদস্য সংরক্ষণ হয়েছে", en: "Committee member saved" }), data: latest });
  } catch (error) {
    respondError(res, error);
  }
};

export const saveWebsiteMessage = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    if (!madrasaId) throw new BadRequestError(t({ bn: "madrasa_id আবশ্যক", en: "madrasa_id required" }));

    const latest = await websiteService.saveWebsiteMessage(madrasaId, req.body);
    res.json({ message: t({ bn: "বাণী সংরক্ষণ হয়েছে", en: "Message saved" }), data: latest });
  } catch (error) {
    respondError(res, error);
  }
};

export const deleteWebsiteMessage = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    const id = Number(req.params.id);
    if (!madrasaId || !id) throw new BadRequestError(t({ bn: "অনুরোধটি সঠিক নয়", en: "Invalid request" }));

    await websiteService.deleteWebsiteMessage(madrasaId, id);
    res.json({ message: t({ bn: "বাণী মুছে ফেলা হয়েছে", en: "Message deleted" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const deleteWebsiteCommitteeMember = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    const id = Number(req.params.id);
    if (!madrasaId || !id) throw new BadRequestError(t({ bn: "অনুরোধটি সঠিক নয়", en: "Invalid request" }));

    await websiteService.deleteWebsiteCommitteeMember(madrasaId, id);
    res.json({ message: t({ bn: "কমিটি সদস্য মুছে ফেলা হয়েছে", en: "Committee member deleted" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const submitAdmissionApplication = async (req: Request, res: Response) => {
  try {
    const slug = String(req.params.slug || "").trim();
    const data = await websiteService.submitAdmissionApplication(slug, req.body);
    res.status(HttpStatus.CREATED).json({ message: t({ bn: "আবেদন জমা হয়েছে", en: "Application submitted" }), data });
  } catch (error) {
    respondError(res, error);
  }
};

export const submitFullAdmissionApplication = async (req: Request, res: Response) => {
  try {
    const slug = String(req.params.slug || "").trim();
    const result = await websiteService.submitFullAdmissionApplication(slug, req.body);
    res.status(HttpStatus.CREATED).json({ message: t({ bn: "আবেদন জমা হয়েছে", en: "Application submitted" }), data: result });
  } catch (error) {
    respondError(res, error);
  }
};

export const updateAdmissionApplicationStatus = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    const id = Number(req.params.id);
    if (!madrasaId || !id) throw new BadRequestError(t({ bn: "অনুরোধটি সঠিক নয়", en: "Invalid request" }));

    const status = await websiteService.updateAdmissionApplicationStatus(madrasaId, id, String(req.body.status || ""));
    res.json({ message: t({ bn: "আবেদনের অবস্থা আপডেট হয়েছে", en: "Application status updated" }), status });
  } catch (error) {
    respondError(res, error);
  }
};

export const deleteAdmissionApplication = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    const id = Number(req.params.id);
    if (!madrasaId || !id) throw new BadRequestError(t({ bn: "অনুরোধটি সঠিক নয়", en: "Invalid request" }));

    await websiteService.deleteAdmissionApplication(madrasaId, id);
    res.json({ message: t({ bn: "আবেদন মুছে ফেলা হয়েছে", en: "Application deleted" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const updateWebsiteStatusBySuperAdmin = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const status = String(req.body.status || "");

    const savedStatus = await websiteService.updateWebsiteStatusBySuperAdmin(id, status);
    res.json({ message: t({ bn: "ওয়েবসাইটের অবস্থা আপডেট হয়েছে", en: "Website status updated" }), status: savedStatus });
  } catch (error) {
    respondError(res, error);
  }
};

export const getWebsiteThemeBySuperAdmin = async (req: Request, res: Response) => {
  try {
    const theme_key = await websiteService.getWebsiteThemeBySuperAdmin(Number(req.params.id));
    res.json({ theme_key });
  } catch (error) { respondError(res, error); }
};

export const updateWebsiteThemeBySuperAdmin = async (req: Request, res: Response) => {
  try {
    const theme_key = await websiteService.updateWebsiteThemeBySuperAdmin(Number(req.params.id), req.body.theme_key);
    res.json({ message: t({ bn: "ওয়েবসাইট থিম আপডেট হয়েছে", en: "Website theme updated" }), theme_key });
  } catch (error) { respondError(res, error); }
};

export const saveWebsiteTeacher = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    if (!madrasaId) throw new BadRequestError(t({ bn: "madrasa_id আবশ্যক", en: "madrasa_id required" }));

    const data = await websiteService.saveWebsiteTeacher(madrasaId, req.body);
    res.json({ message: t({ bn: "শিক্ষকের তথ্য সংরক্ষণ হয়েছে", en: "Teacher saved" }), data });
  } catch (error) {
    respondError(res, error);
  }
};

export const deleteWebsiteTeacher = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    const id = Number(req.params.id);
    if (!madrasaId || !id) throw new BadRequestError(t({ bn: "অনুরোধটি সঠিক নয়", en: "Invalid request" }));

    await websiteService.deleteWebsiteTeacher(madrasaId, id);
    res.json({ message: t({ bn: "শিক্ষক মুছে ফেলা হয়েছে", en: "Teacher deleted" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const reorderWebsiteTeachers = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    if (!madrasaId) throw new BadRequestError(t({ bn: "madrasa_id আবশ্যক", en: "madrasa_id required" }));

    await websiteService.reorderWebsiteTeachers(madrasaId, req.body?.ids);
    res.json({ message: t({ bn: "শিক্ষকদের ক্রম সংরক্ষণ হয়েছে", en: "Teacher order saved" }) });
  } catch (error) {
    respondError(res, error);
  }
};

export const getWebsiteOverview = async (req: Request, res: Response) => {
  try {
    const madrasaId = resolveTenantId(req);
    if (!madrasaId) throw new BadRequestError(t({ bn: "madrasa_id আবশ্যক", en: "madrasa_id required" }));

    res.json({ data: await websiteService.getWebsiteOverview(madrasaId) });
  } catch (error) {
    respondError(res, error);
  }
};
