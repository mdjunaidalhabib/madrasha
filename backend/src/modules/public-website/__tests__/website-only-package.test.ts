import { describe, expect, it, vi } from "vitest";

vi.mock("../../../shared/subscription/subscription-state", () => ({ getSubscriptionState: vi.fn(async () => "ACTIVE") }));
const { listDivisions } = vi.hoisted(() => ({ listDivisions: vi.fn(async () => []) }));
vi.mock("../../classPanal/class-panel.service", () => ({ classPanelService: { listDivisions, listClasses: vi.fn(async () => []) } }));
import { publicWebsiteFeatures, WebsiteService } from "../website.service";
import { isWebsiteOnlyPathAllowed, modulesForPackage } from "../../../shared/subscription/service-package";

function repository(servicePackage: string) {
  return {
    findPublicMadrasaBySlug: vi.fn(async () => ({
      id: 42, slug: "site", name: "Site", isActive: 1, websiteStatus: "active", institutionType: "SCHOOL", servicePackage,
    })),
    findSettings: vi.fn(async () => ({ isPublished: 1, showAdmission: 1 })),
    findPublishedPages: vi.fn(async () => []),
    findPublishedNotices: vi.fn(async () => []),
    findTeachersOptional: vi.fn(async () => [{ id: 1, name: "HR teacher", designation: null, subject: null }]),
    findPublishedManualTeachers: vi.fn(async () => [
      { id: 7, name: "Manual", designation: "Head", subject: "Math", qualification: "MSc", bio: "Bio", photoUrl: "/p.png", phone: "017", email: "a@b.c" },
    ]),
    findPublishedGallery: vi.fn(async () => []),
    findPublishedSlides: vi.fn(async () => []),
    findPublishedCommittee: vi.fn(async () => []),
    findPublishedMessages: vi.fn(async () => []),
    findPublishedVideos: vi.fn(async () => []),
    findPublicAdmissionSessions: vi.fn(async () => [{ id: 1 }]),
    nextManualTeacherSortOrder: vi.fn(async () => 4),
    createManualTeacher: vi.fn(async (data: any) => ({ id: 9, ...data })),
    findManualTeacherById: vi.fn(async () => ({ id: 9, name: "New", sortOrder: 4, isPublished: 1 })),
    reorderManualTeachers: vi.fn(async () => []),
  };
}

describe("website-only service package", () => {
  it("derives public features from the package", () => {
    expect(publicWebsiteFeatures("WEBSITE_ONLY", { showAdmission: 1 })).toEqual({ online_admission: false, guardian_portal: false, results: false });
    expect(publicWebsiteFeatures("FULL", { showAdmission: 0 })).toEqual({ online_admission: false, guardian_portal: true, results: true });
    expect(publicWebsiteFeatures("FULL", null)).toEqual({ online_admission: true, guardian_portal: true, results: true });
  });

  it("serves manual teachers and no academic data for WEBSITE_ONLY", async () => {
    listDivisions.mockClear();
    const repo = repository("WEBSITE_ONLY");
    const data: any = await new WebsiteService(repo as any).getPublicWebsite("site");
    expect(data.madrasa.service_package).toBe("WEBSITE_ONLY");
    expect(data.features.online_admission).toBe(false);
    expect(data.settings.show_admission).toBe(0);
    expect(data.divisions).toEqual([]);
    expect(data.classes).toEqual([]);
    expect(data.sessions).toEqual([]);
    expect(data.teachers).toEqual([
      { id: 7, name: "Manual", designation: "Head", subject: "Math", qualification: "MSc", bio: "Bio", photo_url: "/p.png", is_demo: false },
    ]);
    expect(repo.findTeachersOptional).not.toHaveBeenCalled();
    expect(repo.findPublicAdmissionSessions).not.toHaveBeenCalled();
    expect(listDivisions).not.toHaveBeenCalled();
  });

  it("keeps the FULL payload unchanged apart from the new fields", async () => {
    const data: any = await new WebsiteService(repository("FULL") as any).getPublicWebsite("site");
    expect(data.madrasa.service_package).toBe("FULL");
    expect(data.features).toEqual({ online_admission: true, guardian_portal: true, results: true });
    expect(data.teachers[0].name).toBe("HR teacher");
    expect(data.sessions).toEqual([{ id: 1 }]);
  });

  it("refuses online admission for WEBSITE_ONLY", async () => {
    const service = new WebsiteService(repository("WEBSITE_ONLY") as any);
    await expect(service.submitAdmissionApplication("site", { student_name: "A", guardian_phone: "1" })).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.submitFullAdmissionApplication("site", {})).rejects.toMatchObject({ statusCode: 403 });
  });

  it("creates a manual teacher at the end of the list and validates input", async () => {
    const repo = repository("WEBSITE_ONLY");
    const service = new WebsiteService(repo as any);
    await expect(service.saveWebsiteTeacher(42, { name: "  " } as any)).rejects.toThrow();
    const saved = await service.saveWebsiteTeacher(42, { name: " New ", is_published: 1 } as any);
    expect(repo.createManualTeacher).toHaveBeenCalledWith(expect.objectContaining({ madrasaId: 42, name: "New", sortOrder: 4, designation: null }));
    expect(saved).toMatchObject({ id: 9, name: "New", sort_order: 4, is_published: 1 });
  });

  it("validates the reorder id list", async () => {
    const repo = repository("WEBSITE_ONLY");
    const service = new WebsiteService(repo as any);
    await expect(service.reorderWebsiteTeachers(42, "x")).rejects.toThrow();
    await expect(service.reorderWebsiteTeachers(42, [1, 1])).rejects.toThrow();
    await service.reorderWebsiteTeachers(42, [3, "2"]);
    expect(repo.reorderManualTeachers).toHaveBeenCalledWith(42, [3, 2]);
  });

  it("allowlists only website-relevant tenant API paths", () => {
    for (const path of ["/api/auth/me", "/api/website/admin/teachers", "/api/uploads/image", "/api/settings/branding/logo", "/api/sidebar/labels", "/api/roles", "/api/users/5", "/api/activity?page=2", "/api/dashboard"]) {
      expect(isWebsiteOnlyPathAllowed(path, "POST")).toBe(true);
    }
    for (const path of ["/api/students", "/api/settings/id-card-design", "/api/exams", "/api/notifications/send", "/api/websites", "/api/reports/x"]) {
      expect(isWebsiteOnlyPathAllowed(path, "GET")).toBe(false);
    }
    expect(isWebsiteOnlyPathAllowed("/api/sessions", "GET")).toBe(true);
    expect(isWebsiteOnlyPathAllowed("/api/sessions", "POST")).toBe(false);
  });

  it("never exposes modules outside the package", () => {
    expect(modulesForPackage(["dashboard", "students", "settings", "website"], "WEBSITE_ONLY")).toEqual(["dashboard", "settings", "website"]);
    expect(modulesForPackage(["students"], "FULL")).toEqual(["students"]);
  });
});
