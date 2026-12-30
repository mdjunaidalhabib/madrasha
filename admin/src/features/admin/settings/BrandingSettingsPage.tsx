import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useBlocker } from "react-router-dom";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Droplets,
  FileText,
  Image as ImageIcon,
  LayoutTemplate,
  Loader2,
  MapPin,
  Move,
  RotateCcw,
  Save,
  Type,
} from "lucide-react";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import SectionCard from "../../../components/settings/SectionCard";
import SettingsPageSkeleton from "../../../components/settings/SettingsPageSkeleton";
import InlineTextField from "../../../components/settings/InlineTextField";
import InlineListField from "../../../components/settings/InlineListField";
import InlineImageField from "../../../components/settings/InlineImageField";
import { ToggleSwitch } from "../../../components/settings/ToggleSwitch";
import {
  deleteBrandingImage,
  getBrandIconPreview,
  saveBranding,
  BRAND_LAYOUT_DEFAULTS,
  type BrandingPayload,
  type BrandLayout,
  type BrandLayoutPatch,
  type BrandLogoPosition,
  type ReportPrintMode,
  type SocialLinkItem,
} from "../../../services/brandingApi";
import { useBrandingStore } from "../../../store/brandingStore";
import BrandIconPreview, { type BrandIconPreviewItem } from "@madrasha/shared-ui/src/components/brand/BrandIconPreview";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { getText, useText } from "@madrasha/shared-ui/src/i18n";
import { brandingText } from "./branding.text";
import WebsiteContactSettings from "./WebsiteContactSettings";
import ReportDesignPreview from "./ReportDesignPreview";
import AdmissionFormDesignPicker from "./AdmissionFormDesignPicker";
import ReportSignatureSettings from "./ReportSignatureSettings";
import NumberStepper from "../../../components/settings/NumberStepper";


// Small shared row: label + stepper, with the allowed range shown below.
function LayoutStepperRow({
  icon,
  label,
  value,
  unit,
  min,
  max,
  step = 1,
  onDraft,
}: {
  icon?: ReactNode;
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step?: number;
  onDraft: (v: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 p-4 dark:border-slate-800">
      <div>
        <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-slate-300">
          {icon}
          {label}
        </label>
        <p className="mt-0.5 text-xs text-gray-400 dark:text-slate-500">
          {min}–{max}
          {unit}
        </p>
      </div>
      <NumberStepper
        label={label}
        value={value}
        unit={unit}
        min={min}
        max={max}
        step={step}
        onDraft={onDraft}
      />
    </div>
  );
}

// Pixels nudged per arrow-button click on the logo's fine-position pad -
// matches backend/src/modules/settings/settings.constants.ts's
// BRAND_LAYOUT_LIMITS.logo_offset_x/y clamp range.
const LOGO_NUDGE_STEP = 4;
// Watermark opacity used when none is saved (matches ReportWatermark).
const DEFAULT_WATERMARK_OPACITY = 0.08;
const LOGO_OFFSET_X_LIMIT = 80;
const LOGO_OFFSET_Y_LIMIT = 40;

// "ডিফল্টে ফিরিয়ে আনুন" - greyed out and unclickable while nothing differs
// from the default, becomes an active button as soon as something changes.
const RESET_BTN =
  "flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition border-blue-200 bg-blue-50 text-blue-700 hover:border-blue-300 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70 disabled:cursor-not-allowed disabled:border-gray-200 disabled:bg-transparent disabled:text-gray-400 disabled:hover:bg-transparent dark:disabled:border-slate-800 dark:disabled:bg-transparent dark:disabled:text-slate-600";

// Comparable form of a layout value: colors case-insensitive, "" = null.
const normLayoutValue = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() || null : v ?? null);

// Set elsewhere (own section, or the ID/admit card report panels) - not part of the header-footer reset.
const OWN_SECTION_LAYOUT_KEYS: (keyof BrandLayout)[] = [
  "signature_text",
  "admission_form_design",
  "id_card_name_scale",
  "admit_card_name_scale",
];

// The report-design values as last saved on the server (the draft's baseline).
function savedOf(branding: BrandingPayload | null | undefined) {
  return {
    layout: { ...BRAND_LAYOUT_DEFAULTS, ...(branding?.report_brand_layout ?? {}) } as BrandLayout,
    opacity:
      branding?.report_watermark_opacity !== undefined && branding?.report_watermark_opacity !== null
        ? Number(branding.report_watermark_opacity)
        : DEFAULT_WATERMARK_OPACITY,
  };
}

// Small shared row: label + native color swatch input (draft only - saved
// together with everything else from the bottom save bar).
function ColorPickerRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-gray-100 px-4 py-3 dark:border-slate-800">
      <span className="text-sm font-medium text-gray-700 dark:text-slate-300">{label}</span>
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-500 dark:text-slate-400">{value}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 w-10 cursor-pointer rounded border border-gray-200 dark:border-slate-700"
        />
      </div>
    </div>
  );
}

// One page, two settings-menu entries: "branding" keeps the institution's
// identity (name/contact/social/logo); "report" holds everything that only
// affects printed reports (background, header/footer, watermark).
export default function BrandingSettingsPage({ section = "branding" }: { section?: "branding" | "report" }) {
  const t = useText(brandingText);
  const isReport = section === "report";
  const pageTitle = isReport ? t.reportTitle : t.title;
  const pageSubtitle = isReport ? t.reportSubtitle : t.subtitle;
  const branding = useBrandingStore((s) => s.branding);
  const fetchBranding = useBrandingStore((s) => s.fetchBranding);
  const setBranding = useBrandingStore((s) => s.setBranding);

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phones, setPhones] = useState<string[]>([]);
  const [emails, setEmails] = useState<string[]>([]);
  const [socialLinks, setSocialLinks] = useState<SocialLinkItem[]>([]);
  const [logo, setLogo] = useState<string | null>(null);
  // Every favicon / PWA icon the saved logo produces (rendered by the server).
  const [logoIcons, setLogoIcons] = useState<BrandIconPreviewItem[]>([]);
  const [logoIconsLoading, setLogoIconsLoading] = useState(false);
  const [logoIconsFailed, setLogoIconsFailed] = useState(false);
  const [background, setBackground] = useState<string | null>(null);
  const [watermark, setWatermark] = useState<string | null>(null);
  const [opacity, setOpacity] = useState(0.08);
  const [headerFooterEnabled, setHeaderFooterEnabled] = useState(false);
  const [headerImage, setHeaderImage] = useState<string | null>(null);
  const [footerImage, setFooterImage] = useState<string | null>(null);
  const [printMode, setPrintMode] = useState<ReportPrintMode>("normal");
  const [brandLayout, setBrandLayout] = useState<BrandLayout>(BRAND_LAYOUT_DEFAULTS);

  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await fetchBranding(true);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!branding) return;
    setName(branding.name ?? "");
    setAddress(branding.address ?? "");
    setPhones(branding.phones ?? []);
    setEmails(branding.emails ?? []);
    setSocialLinks(branding.social_links ?? []);
    setLogo(branding.report_logo ?? null);
    setBackground(branding.report_banner ?? null);
    setWatermark(branding.report_watermark ?? null);
    setHeaderImage(branding.report_header_image ?? null);
    setFooterImage(branding.report_footer_image ?? null);
    setHeaderFooterEnabled(!!branding.report_header_footer_enabled);
    setPrintMode(branding.report_print_mode ?? "normal");
    const saved = savedOf(branding);
    // Design knobs are a draft until "সংরক্ষণ করুন": an image upload or a
    // signature-caption save refreshes the store, but must not wipe edits
    // the user hasn't saved yet (only the caption, saved on its own, syncs).
    if (dirtyRef.current) {
      setBrandLayout((prev) => ({ ...prev, signature_text: saved.layout.signature_text }));
      return;
    }
    setOpacity(saved.opacity);
    setBrandLayout(saved.layout);
  }, [branding]);

  // ---- Draft vs saved (রিপোর্ট ডিজাইন = explicit save, no auto-save) ----
  const saved = useMemo(() => savedOf(branding), [branding]);

  const layoutChanges = useMemo(() => {
    const patch: BrandLayoutPatch = {};
    (Object.keys(BRAND_LAYOUT_DEFAULTS) as (keyof BrandLayout)[])
      .filter((k) => k !== "signature_text")
      .forEach((k) => {
        if (normLayoutValue(brandLayout[k]) !== normLayoutValue(saved.layout[k])) {
          (patch as Record<string, unknown>)[k] =
            k === "footer_text" ? (brandLayout.footer_text || "").trim() || null : brandLayout[k];
        }
      });
    return patch;
  }, [brandLayout, saved]);

  const opacityChanged = Math.round(opacity * 100) !== Math.round(saved.opacity * 100);
  // Logo X+Y nudges count as one change, like the user thinks of it.
  const layoutKeys = Object.keys(layoutChanges);
  const changeCount =
    layoutKeys.filter((k) => k !== "logo_offset_y" || !("logo_offset_x" in layoutChanges)).length +
    (opacityChanged ? 1 : 0);
  const isDirty = isReport && changeCount > 0;
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;

  const [savingDraft, setSavingDraft] = useState(false);

  const discardDraft = useCallback(() => {
    setBrandLayout(saved.layout);
    setOpacity(saved.opacity);
  }, [saved]);

  // True while every knob of "ডিফল্ট হেডার-ফুটার ডিজাইন" still equals its
  // shipped default - the reset button stays disabled until something changes.
  const isLayoutDefault = useMemo(
    () =>
      (Object.keys(BRAND_LAYOUT_DEFAULTS) as (keyof BrandLayout)[])
        .filter((k) => !OWN_SECTION_LAYOUT_KEYS.includes(k))
        .every((k) => normLayoutValue(brandLayout[k]) === normLayoutValue(BRAND_LAYOUT_DEFAULTS[k])),
    [brandLayout],
  );

  // Unsaved draft values fed to the live preview, so it reacts on every click.
  const previewBranding = useMemo<BrandingPayload>(
    () => ({
      ...(branding ?? {}),
      name,
      address,
      report_logo: logo,
      report_banner: background,
      report_watermark: watermark,
      report_watermark_opacity: opacity,
      report_header_footer_enabled: headerFooterEnabled,
      report_header_image: headerImage,
      report_footer_image: footerImage,
      report_print_mode: printMode,
      report_brand_layout: brandLayout,
    }) as BrandingPayload,
    [branding, name, address, logo, background, watermark, opacity, headerFooterEnabled, headerImage, footerImage, printMode, brandLayout],
  );

  // The backend only touches fields actually present in the PUT body (real
  // partial update), so each inline field can save independently without
  // clobbering the others.
  const patchBranding = async (patch: BrandingPayload) => {
    try {
      await saveBranding(patch);
      if (patch.social_links !== undefined) setSocialLinks(patch.social_links);
      if (patch.name !== undefined) setName(patch.name || "");
      if (patch.address !== undefined) setAddress(patch.address || "");
      if (patch.phones !== undefined) setPhones(patch.phones);
      if (patch.emails !== undefined) setEmails(patch.emails);
      if (patch.report_logo !== undefined) setLogo(patch.report_logo);
      if (patch.report_banner !== undefined) setBackground(patch.report_banner);
      if (patch.report_watermark !== undefined) setWatermark(patch.report_watermark);
      if (patch.report_watermark_opacity !== undefined) setOpacity(patch.report_watermark_opacity);
      if (patch.report_header_footer_enabled !== undefined) setHeaderFooterEnabled(patch.report_header_footer_enabled);
      if (patch.report_header_image !== undefined) setHeaderImage(patch.report_header_image);
      if (patch.report_footer_image !== undefined) setFooterImage(patch.report_footer_image);
      if (patch.report_print_mode !== undefined) setPrintMode(patch.report_print_mode);
      // The store holds SAVED values only: unsaved design-draft knobs
      // (layout/opacity) are never written here.
      const current = useBrandingStore.getState().branding;
      const savedLayout = savedOf(current).layout;
      if (patch.report_brand_layout !== undefined) {
        const layoutPatch = patch.report_brand_layout;
        setBrandLayout((prev) => ({ ...prev, ...layoutPatch }));
      }
      setBranding({
        // Keep fields this page doesn't manage (marksheet/admit-card field
        // lists) - replacing the store wholesale dropped them until reload.
        ...current,
        name,
        address,
        phones,
        emails,
        social_links: socialLinks,
        report_logo: logo,
        report_banner: background,
        report_watermark: watermark,
        report_header_image: headerImage,
        report_footer_image: footerImage,
        ...patch,
        report_brand_layout: { ...savedLayout, ...(patch.report_brand_layout ?? {}) },
      });
      useToastStore.getState().show(getText(brandingText).saved, "success");
    } catch {
      useToastStore.getState().show(getText(brandingText).saveFailed, "error");
      throw new Error("save failed");
    }
  };

  useEffect(() => {
    if (!logo) {
      setLogoIcons([]);
      setLogoIconsFailed(false);
      return;
    }
    let cancelled = false;
    setLogoIconsLoading(true);
    setLogoIconsFailed(false);
    getBrandIconPreview()
      .then((icons) => !cancelled && setLogoIcons(icons))
      .catch(() => {
        if (!cancelled) {
          setLogoIcons([]);
          setLogoIconsFailed(true);
        }
      })
      .finally(() => !cancelled && setLogoIconsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [logo]);

  const saveImageField = async (
    field: "report_logo" | "report_banner" | "report_watermark" | "report_header_image" | "report_footer_image",
    value: string,
  ) => {
    if (!value) {
      await deleteBrandingImage(field);
      if (field === "report_logo") setLogo(null);
      if (field === "report_banner") setBackground(null);
      if (field === "report_watermark") setWatermark(null);
      if (field === "report_header_image") setHeaderImage(null);
      if (field === "report_footer_image") setFooterImage(null);
      await fetchBranding(true);
      useToastStore.getState().show(getText(brandingText).imageDeleted, "success");
      return;
    }
    await patchBranding({ [field]: value });
  };

  // Custom header-footer section: the switch and print mode save at once, like
  // the image uploads beside them. As drafts they were lost on refresh, since
  // the upload's own "saved" toast looked like it covered the switch too.
  const [savingHeaderFooter, setSavingHeaderFooter] = useState(false);
  const saveHeaderFooter = async (
    patch: Pick<BrandingPayload, "report_header_footer_enabled" | "report_print_mode">,
  ) => {
    if (savingHeaderFooter) return;
    setSavingHeaderFooter(true);
    try {
      await patchBranding(patch);
    } catch {
      /* toast already shown; the control still shows the saved value */
    } finally {
      setSavingHeaderFooter(false);
    }
  };
  const toggleHeaderFooterEnabled = (checked: boolean) => saveHeaderFooter({ report_header_footer_enabled: checked });
  const changePrintMode = (mode: ReportPrintMode) => {
    if (mode !== printMode) void saveHeaderFooter({ report_print_mode: mode });
  };

  // ---- Every design control below only edits the draft. Nothing reaches
  // the server until "সংরক্ষণ করুন" in the bottom bar (or Ctrl+S). ----

  const setLayoutDraft = <K extends keyof BrandLayout>(key: K, value: BrandLayout[K]) => {
    setBrandLayout((prev) => ({ ...prev, [key]: value }));
  };
  const patchLayoutDraft = (patch: BrandLayoutPatch) => {
    setBrandLayout((prev) => ({ ...prev, ...patch }));
  };

  // Fine logo nudge: each arrow click adds a few px on top of whatever
  // left/center/right base position is already picked, clamped to the same
  // range the backend enforces.
  const nudgeLogo = (dx: number, dy: number) => {
    setBrandLayout((prev) => ({
      ...prev,
      logo_offset_x: Math.max(-LOGO_OFFSET_X_LIMIT, Math.min(LOGO_OFFSET_X_LIMIT, prev.logo_offset_x + dx)),
      logo_offset_y: Math.max(-LOGO_OFFSET_Y_LIMIT, Math.min(LOGO_OFFSET_Y_LIMIT, prev.logo_offset_y + dy)),
    }));
  };

  const resetLogoOffset = () => patchLayoutDraft({ logo_offset_x: 0, logo_offset_y: 0 });

  // Resets every knob in "ডিফল্ট হেডার-ফুটার ডিজাইন" back to the defaults -
  // in the draft only, so no confirm needed: "বাতিল" undoes it.
  // OWN_SECTION_LAYOUT_KEYS live in their own sections/report panels,
  // so this reset never touches them.
  const resetBrandLayoutToDefault = () => {
    if (isLayoutDefault) return;
    const defaults: BrandLayoutPatch = { ...BRAND_LAYOUT_DEFAULTS };
    OWN_SECTION_LAYOUT_KEYS.forEach((k) => delete defaults[k]);
    patchLayoutDraft(defaults);
  };

  const isOpacityDefault = Math.round(opacity * 100) === Math.round(DEFAULT_WATERMARK_OPACITY * 100);
  const resetOpacityToDefault = () => {
    if (!isOpacityDefault) setOpacity(DEFAULT_WATERMARK_OPACITY);
  };

  // One PUT with only what changed; the toast shows once.
  const saveDraft = useCallback(async () => {
    if (!dirtyRef.current || savingDraft) return;
    const patch: BrandingPayload = {};
    if (Object.keys(layoutChanges).length) patch.report_brand_layout = layoutChanges;
    if (opacityChanged) patch.report_watermark_opacity = Math.round(opacity * 100) / 100;
    setSavingDraft(true);
    try {
      await patchBranding(patch);
    } catch {
      /* toast already shown; draft kept so nothing is lost */
    } finally {
      setSavingDraft(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savingDraft, layoutChanges, opacityChanged, opacity]);

  // Ctrl+S / ⌘S saves the draft instead of the browser's "save page".
  useEffect(() => {
    if (!isDirty) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveDraft();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDirty, saveDraft]);

  // Unsaved-changes guards: tab close/reload + in-app navigation.
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirtyRef.current && currentLocation.pathname !== nextLocation.pathname,
  );
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    useConfirmStore.getState().show({
      title: getText(brandingText).leaveTitle,
      message: getText(brandingText).leaveMessage,
      confirmText: getText(brandingText).leaveConfirm,
      danger: true,
      onConfirm: () => blockerRef.current.proceed?.(),
      onCancel: () => blockerRef.current.reset?.(),
    });
  }, [blocker.state]);

  if (loading) {
    return (
      <SettingsPageSkeleton variant={isReport ? "report-design" : "branding"} title={pageTitle} subtitle={pageSubtitle} />
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title={pageTitle}
        subtitle={pageSubtitle}
      />

      {!isReport && (
        <>

      <SectionCard
        title={t.basicInfo}
        hint={t.basicInfoHint}
      >
        <div className="space-y-2">
          <InlineTextField
            label={t.institutionName}
            value={name}
            placeholder={t.namePlaceholder}
            required
            onSave={(v) => patchBranding({ name: v })}
          />
          <InlineTextField
            label={t.address}
            value={address}
            placeholder={t.addressPlaceholder}
            onSave={(v) => patchBranding({ address: v })}
          />
          <InlineListField
            label={t.mobileNumber}
            values={phones}
            type="tel"
            placeholder={t.mobilePlaceholder}
            onSave={(v) => patchBranding({ phones: v })}
          />
          <InlineListField
            label={t.email}
            values={emails}
            type="email"
            placeholder={t.emailPlaceholder}
            onSave={(v) => patchBranding({ emails: v })}
          />
        </div>
      </SectionCard>

      <WebsiteContactSettings>
      <SectionCard title={t.logo}>
        <InlineImageField
          label={t.logo}
          hint={t.logoHint}
          value={logo}
          folder="branding"
          onSave={(v) => saveImageField("report_logo", v)}
        />
        <BrandIconPreview
          icons={logoIcons}
          loading={logoIconsLoading}
          error={logoIconsFailed}
          tabTitle={name || undefined}
          note={getText(brandingText).iconPreviewNote}
        />
      </SectionCard>
      </WebsiteContactSettings>
        </>
      )}

      {isReport && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <aside className="mx-auto w-full max-w-sm lg:sticky lg:top-20 lg:order-2 lg:max-w-none">
            <ReportDesignPreview branding={previewBranding} />
          </aside>
          <div className="min-w-0 space-y-6 lg:order-1">
      <SectionCard title={t.background}>
        <InlineImageField
          label={t.background}
          hint={t.backgroundHint}
          value={background}
          folder="branding"
          shape="wide"
          onSave={(v) => saveImageField("report_banner", v)}
        />
      </SectionCard>

      <SectionCard
        title={t.defaultHeaderFooter}
        hint={t.defaultHeaderFooterHint}
        actions={
          <button
            type="button"
            onClick={resetBrandLayoutToDefault}
            disabled={isLayoutDefault}
            title={isLayoutDefault ? t.alreadyDefault : undefined}
            className={RESET_BTN}
          >
            <RotateCcw size={13} />
            {t.resetDefault}
          </button>
        }
      >
        <div className="space-y-4">
          {/* নাম */}
          <div className="rounded-xl border border-gray-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5 border-b border-gray-100 px-4 py-2.5 dark:border-slate-800">
              <Type size={14} className="text-gray-400 dark:text-slate-500" />
              <p className="text-sm font-semibold text-gray-800 dark:text-slate-200">{t.institutionName}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
              <LayoutStepperRow
                label={t.nameSize}
                value={brandLayout.name_font_size}
                unit="px"
                min={12}
                max={48}
                onDraft={(v) => setLayoutDraft("name_font_size", v)}
              />
              <ColorPickerRow
                label={t.nameColor}
                value={brandLayout.name_color}
                onChange={(v) => {
                  setLayoutDraft("name_color", v);
                }}
              />
            </div>
          </div>

          {/* ঠিকানা */}
          <div className="rounded-xl border border-gray-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5 border-b border-gray-100 px-4 py-2.5 dark:border-slate-800">
              <MapPin size={14} className="text-gray-400 dark:text-slate-500" />
              <p className="text-sm font-semibold text-gray-800 dark:text-slate-200">{t.address}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
              <LayoutStepperRow
                label={t.addressSize}
                value={brandLayout.address_font_size}
                unit="px"
                min={10}
                max={28}
                onDraft={(v) => setLayoutDraft("address_font_size", v)}
              />
              <ColorPickerRow
                label={t.addressColor}
                value={brandLayout.address_color}
                onChange={(v) => {
                  setLayoutDraft("address_color", v);
                }}
              />
            </div>
          </div>

          {/* লোগো */}
          <div className="rounded-xl border border-gray-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5 border-b border-gray-100 px-4 py-2.5 dark:border-slate-800">
              <ImageIcon size={14} className="text-gray-400 dark:text-slate-500" />
              <p className="text-sm font-semibold text-gray-800 dark:text-slate-200">{t.logo}</p>
            </div>
            <div className="space-y-3 p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <LayoutStepperRow
                  label={t.logoSize}
                  value={brandLayout.logo_size}
                  unit="px"
                  min={40}
                  max={160}
                  onDraft={(v) => setLayoutDraft("logo_size", v)}
                />
                <div className="rounded-xl border border-gray-100 p-4 dark:border-slate-800">
                  <p className="mb-2 text-sm font-medium text-gray-700 dark:text-slate-300">{t.basePosition}</p>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { key: "left", label: t.posLeft },
                        { key: "center", label: t.posCenter },
                        { key: "right", label: t.posRight },
                      ] as { key: BrandLogoPosition; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setLayoutDraft("logo_position", opt.key);
                        }}
                        className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                          brandLayout.logo_position === opt.key
                            ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-400"
                            : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800/60"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-gray-100 p-4 dark:border-slate-800">
                <div className="mb-3 flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-slate-300">
                    <Move size={14} className="text-gray-400 dark:text-slate-500" />
                    {t.fineMove}
                  </p>
                  {(brandLayout.logo_offset_x !== 0 || brandLayout.logo_offset_y !== 0) && (
                    <button
                      type="button"
                      onClick={resetLogoOffset}
                      className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <RotateCcw size={12} />
                      {t.backToBase}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="grid grid-cols-3 grid-rows-3 gap-1">
                    <span />
                    <button
                      type="button"
                      onClick={() => nudgeLogo(0, -LOGO_NUDGE_STEP)}
                      aria-label={t.moveLogoUp}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800/60"
                    >
                      <ArrowUp size={15} />
                    </button>
                    <span />
                    <button
                      type="button"
                      onClick={() => nudgeLogo(-LOGO_NUDGE_STEP, 0)}
                      aria-label={t.moveLogoLeft}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800/60"
                    >
                      <ArrowLeft size={15} />
                    </button>
                    <span className="flex items-center justify-center rounded-lg bg-gray-50 dark:bg-slate-800">
                      <span className="h-1.5 w-1.5 rounded-full bg-gray-300 dark:bg-slate-600" />
                    </span>
                    <button
                      type="button"
                      onClick={() => nudgeLogo(LOGO_NUDGE_STEP, 0)}
                      aria-label={t.moveLogoRight}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800/60"
                    >
                      <ArrowRight size={15} />
                    </button>
                    <span />
                    <button
                      type="button"
                      onClick={() => nudgeLogo(0, LOGO_NUDGE_STEP)}
                      aria-label={t.moveLogoDown}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800/60"
                    >
                      <ArrowDown size={15} />
                    </button>
                    <span />
                  </div>
                  <p className="text-xs leading-5 text-gray-500 dark:text-slate-400">
                    {t.offsetX(String(brandLayout.logo_offset_x))}
                    <br />
                    {t.offsetY(String(brandLayout.logo_offset_y))}
                  </p>
                </div>
                <p className="mt-2 text-xs text-gray-500 dark:text-slate-400">
                  {t.fineMoveHint}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-gray-100 p-4 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-slate-300">
              <LayoutTemplate size={14} className="text-gray-400 dark:text-slate-500" />
              {t.headerTotalSpace}
            </label>
            <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700 dark:bg-slate-800 dark:text-slate-300">
              {brandLayout.header_height === null ? t.auto : `${brandLayout.header_height}mm`}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                brandLayout.header_height === null
                  ? patchLayoutDraft({ header_height: 40 })
                  : patchLayoutDraft({ header_height: null })
              }
              className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                brandLayout.header_height === null
                  ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-400"
                  : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800/60"
              }`}
            >
              {brandLayout.header_height === null ? t.autoByContent : t.backToAuto}
            </button>
            {brandLayout.header_height !== null && (
              <NumberStepper
                label={t.headerTotalSpace}
                value={brandLayout.header_height}
                unit="mm"
                min={20}
                max={80}
                onDraft={(v) => setLayoutDraft("header_height", v)}
              />
            )}
          </div>
          <p className="mt-2 text-xs text-gray-500 dark:text-slate-400">
            {t.headerHeightHint}
          </p>
        </div>

        <div className="mt-4 rounded-xl border border-gray-100 p-4 dark:border-slate-800">
          <p className="mb-2 text-sm font-medium text-gray-700 dark:text-slate-300">{t.defaultFooter}</p>
          <textarea
            rows={2}
            value={brandLayout.footer_text ?? ""}
            placeholder={t.footerPlaceholder}
            onChange={(e) => setLayoutDraft("footer_text", e.target.value)}
            className="w-full rounded-lg border border-gray-200 p-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          />
          <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
            {t.footerEmptyHint}
          </p>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <LayoutStepperRow
              label={t.footerTextSize}
              value={brandLayout.footer_font_size}
              unit="px"
              min={8}
              max={20}
              onDraft={(v) => setLayoutDraft("footer_font_size", v)}
            />
            <LayoutStepperRow
              label={t.footerSpace}
              value={brandLayout.footer_height}
              unit="mm"
              min={8}
              max={40}
              onDraft={(v) => setLayoutDraft("footer_height", v)}
            />
            <ColorPickerRow
              label={t.footerTextColor}
              value={brandLayout.footer_color}
              onChange={(v) => {
                setLayoutDraft("footer_color", v);
              }}
            />
          </div>
        </div>
      </SectionCard>

      <AdmissionFormDesignPicker
        value={brandLayout.admission_form_design}
        onChange={(id) => setLayoutDraft("admission_form_design", id)}
      />

      <ReportSignatureSettings
        headCaption={brandLayout.signature_text}
        onSaveHeadCaption={(value) => patchBranding({ report_brand_layout: { signature_text: value } })}
      />

      <SectionCard
        title={t.watermark}
        hint={t.watermarkHint}
        actions={
          <button
            type="button"
            onClick={resetOpacityToDefault}
            disabled={isOpacityDefault}
            title={isOpacityDefault ? t.alreadyDefault : undefined}
            className={RESET_BTN}
          >
            <RotateCcw size={13} />
            {t.resetDefault}
          </button>
        }
      >
        {/* ওয়াটারমার্ক = রিপোর্ট লোগো (আলাদা ছবির ঘর নেই) — স্পষ্টভাবে জানানো হয়। */}
        {logo ? (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <img
              src={logo}
              alt=""
              className="h-12 w-12 shrink-0 rounded-lg border border-emerald-100 bg-white object-contain p-1 dark:border-emerald-900/50"
              style={{ opacity: Math.max(opacity * 4, 0.35) }}
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">{t.watermarkUsesLogo}</p>
              <p className="mt-0.5 text-xs text-emerald-700/80 dark:text-emerald-400/80">{t.watermarkUsesLogoHint}</p>
              <Link
                to="/settings/branding"
                className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
              >
                {t.watermarkChangeLogo}
                <ArrowRight size={12} />
              </Link>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300">
            {t.watermarkNoLogo}
            <Link
              to="/settings/branding"
              className="ml-1 inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline"
            >
              {t.watermarkAddLogo}
              <ArrowRight size={13} />
            </Link>
          </div>
        )}

        <div className="mt-3">
          <LayoutStepperRow
            icon={<Droplets size={14} className="text-gray-400 dark:text-slate-500" />}
            label={t.opacity}
            value={Math.round(opacity * 100)}
            unit="%"
            min={2}
            max={40}
            onDraft={(v) => setOpacity(v / 100)}
          />
        </div>
      </SectionCard>

      <SectionCard
        title={t.reportHeaderFooter}
        hint={t.reportHeaderFooterHint}
      >
        <div className="mb-4 flex items-center justify-between rounded-xl border border-gray-100 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <FileText size={14} className="text-gray-400 dark:text-slate-500" />
            <span className="text-sm font-medium text-gray-700 dark:text-slate-300">
              {t.enableCustomHeaderFooter}
            </span>
          </div>
          <ToggleSwitch
            checked={headerFooterEnabled}
            onChange={toggleHeaderFooterEnabled}
            disabled={savingHeaderFooter}
            title={t.enableCustomHeaderFooter}
          />
        </div>

        {headerFooterEnabled && (
          <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-400">
            {t.customEnabledWarning}
          </p>
        )}

        <div
          className={
            headerFooterEnabled ? "space-y-3" : "space-y-3 pointer-events-none opacity-40"
          }
        >
          <div className="rounded-xl border border-gray-100 p-4 dark:border-slate-800">
            <p className="mb-2 text-xs font-medium text-gray-500 dark:text-slate-400">{t.printMode}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => changePrintMode("normal")}
                className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                  printMode === "normal"
                    ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-400"
                    : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800/60"
                }`}
              >
                {t.normalPage}
              </button>
              <button
                type="button"
                onClick={() => changePrintMode("letterhead")}
                className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                  printMode === "letterhead"
                    ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-400"
                    : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800/60"
                }`}
              >
                {t.pressPaper}
              </button>
            </div>
            <p className="mt-2 text-xs text-gray-500 dark:text-slate-400">
              {t.pressPaperHint}
            </p>
          </div>

          {printMode === "normal" ? (
            <>
              <InlineImageField
                label={t.headerImage}
                hint={t.headerImageHint}
                value={headerImage}
                folder="branding"
                shape="wide"
                ratioLabel={t.headerRatio}
                cropMode="header"
                onSave={(v) => saveImageField("report_header_image", v)}
              />
              <InlineImageField
                label={t.footerImage}
                hint={t.footerImageHint}
                value={footerImage}
                folder="branding"
                shape="wide"
                ratioLabel={t.footerRatio}
                cropMode="footer"
                onSave={(v) => saveImageField("report_footer_image", v)}
              />
            </>
          ) : (
            <p className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3 text-xs text-gray-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
              {t.pressPaperNoUpload}
            </p>
          )}
        </div>
      </SectionCard>
          </div>
        </div>
      )}

      {/* Save bar: slides up only while the design draft has unsaved changes. */}
      {isReport && (
        <div
          aria-hidden={!isDirty}
          className={`sticky bottom-4 z-30 transition-all duration-200 ${
            isDirty ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"
          }`}
        >
          <div
            role="status"
            className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white/95 px-4 py-3 shadow-xl shadow-gray-900/10 backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 dark:shadow-black/40"
          >
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
              </span>
              <div>
                <p className="text-sm font-semibold text-gray-800 dark:text-slate-100">{t.unsavedChanges(changeCount)}</p>
                <p className="hidden text-xs text-gray-500 sm:block dark:text-slate-400">{t.unsavedHint}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={discardDraft}
                disabled={savingDraft}
                tabIndex={isDirty ? 0 : -1}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {t.discardChanges}
              </button>
              <button
                type="button"
                onClick={() => void saveDraft()}
                disabled={savingDraft}
                tabIndex={isDirty ? 0 : -1}
                className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-70"
              >
                {savingDraft ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                {savingDraft ? t.savingChanges : t.saveChanges}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
