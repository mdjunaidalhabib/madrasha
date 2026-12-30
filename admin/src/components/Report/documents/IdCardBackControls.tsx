import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { IdCard, X } from "lucide-react";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import {
  DEFAULT_ID_CARD_BACK_ID,
  getDefaultBuiltinBackDesign,
  listBuiltinBackDesigns,
} from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/registry";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { useBrandingStore } from "../../../store/brandingStore";
import { useIdCardBackStore } from "../../../store/idCardBackStore";
import { useAuthStore } from "../../../store/authStore";
import { hasPermission } from "../../../utils/permissions";
import { EMPTY_ID_CARD_BACK, saveIdCardBack, type IdCardBackSettings } from "../../../services/idCardBackApi";
import { defaultExpiryDate, defaultIssueDate } from "./engine/idCardDates";
import { CardNameScaleControl } from "./CardNameScaleControl";
import { idCardBackPanelText } from "./idCardBackPanel.text";
import { usePrintText } from "@madrasha/shared-ui/src/i18n";
import { reportText } from "../report.text";

const inputClass =
  "h-9 w-full rounded-lg border border-gray-200 bg-white px-2.5 text-sm text-gray-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-50 disabled:text-gray-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-blue-900/40";

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block">
    <span className="text-[13px] font-semibold text-gray-800 dark:text-slate-200">{label}</span>
    {hint && <span className="mt-0.5 block text-xs text-gray-500 dark:text-slate-400">{hint}</span>}
    <div className="mt-1">{children}</div>
  </label>
);

const sameSettings = (a: IdCardBackSettings, b: IdCardBackSettings) => JSON.stringify(a) === JSON.stringify(b);

/**
 * আইডি কার্ডের পিছনের পাতার তথ্য (ইস্যু/মেয়াদ, অধ্যক্ষের পদবি ও স্বাক্ষর, ফেরতের ঠিকানা, ডিফল্ট
 * পিছনের ডিজাইন) - রিপোর্টের পাশে ডক করা প্যানেলে। ড্রাফট সরাসরি idCardBackStore-এ বসে, তাই
 * রিপোর্ট প্রিভিউ সাথে সাথে বদলায়; সেভ না করে বন্ধ করলে স্টোর আগের সেভ করা মানে ফিরে যায়।
 */
const IdCardBackForm = () => {
  const t = useText(idCardBackPanelText);
  const settings = useIdCardBackStore((s) => s.settings);
  const loaded = useIdCardBackStore((s) => s.loaded);
  const fetchSettings = useIdCardBackStore((s) => s.fetchSettings);
  const setSettings = useIdCardBackStore((s) => s.setSettings);
  const branding = useBrandingStore((s) => s.branding);
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const canEdit = hasPermission(user, permissions, "settings.manage");
  const headTitle = usePrintText(reportText).headTitle;

  // সর্বশেষ সার্ভারে সেভ হওয়া মান - বাতিল/বন্ধ করলে এটাতেই ফিরে যায়।
  const savedRef = useRef<IdCardBackSettings | null>(null);
  const [savedVersion, setSavedVersion] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  if (loaded && savedRef.current === null) savedRef.current = settings ?? EMPTY_ID_CARD_BACK;

  // প্যানেল বন্ধ হলে সেভ না করা ড্রাফট মুছে আগের মান ফেরত।
  useEffect(
    () => () => {
      const saved = savedRef.current;
      const current = useIdCardBackStore.getState().settings ?? EMPTY_ID_CARD_BACK;
      if (saved && !sameSettings(saved, current)) useIdCardBackStore.getState().setSettings(saved);
    },
    [],
  );

  const draft = settings ?? EMPTY_ID_CARD_BACK;
  const dirty = useMemo(
    () => !!savedRef.current && !sameSettings(savedRef.current, draft),
    // savedVersion: সেভের পর savedRef বদলায়, তাই আবার হিসাব।
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, savedVersion],
  );

  const patch = (next: Partial<IdCardBackSettings>) => setSettings({ ...draft, ...next });

  const handleSave = async () => {
    if (draft.issue_date && draft.expiry_date && draft.expiry_date < draft.issue_date) {
      useToastStore.getState().show(t.expiryBeforeIssue, "error");
      return;
    }
    setSaving(true);
    try {
      await saveIdCardBack(draft);
      savedRef.current = draft;
      setSavedVersion((v) => v + 1);
      useToastStore.getState().show(t.saved, "success");
    } catch {
      // error toast already shown by the api layer
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    if (savedRef.current) setSettings(savedRef.current);
  };

  if (!loaded) {
    return <div className="h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" aria-busy="true" />;
  }

  const defaultDesignId = draft.default_design_id ?? DEFAULT_ID_CARD_BACK_ID;
  const headSignature = branding?.report_signatures?.head || null;
  const headCaption = branding?.report_brand_layout?.signature_text?.trim() || headTitle;
  const fallbackReturn = branding?.phones?.filter(Boolean).join(", ") || "";

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-slate-400">{t.intro}</p>
      {!canEdit && (
        <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          {t.noPermission}
        </p>
      )}

      <fieldset disabled={!canEdit} className="space-y-4 disabled:opacity-70">
        <Field label={t.defaultDesign} hint={t.defaultDesignHint}>
          <select
            className={inputClass}
            value={defaultDesignId}
            onChange={(e) => {
              const id = Number(e.target.value);
              patch({ default_design_id: id === DEFAULT_ID_CARD_BACK_ID ? null : id });
            }}
          >
            <option value={DEFAULT_ID_CARD_BACK_ID}>{getDefaultBuiltinBackDesign().name}</option>
            <optgroup label={t.readyDesigns}>
              {listBuiltinBackDesigns().map((design) => (
                <option key={design.id} value={design.id}>
                  {design.name}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>

        <div className="grid grid-cols-2 gap-2.5">
          <Field label={t.issueDate} hint={draft.issue_date ? t.dateClearHint : t.issueDefaultHint}>
            <input
              type="date"
              className={inputClass}
              value={draft.issue_date || defaultIssueDate()}
              onChange={(e) => patch({ issue_date: e.target.value || null })}
            />
          </Field>
          <Field label={t.expiryDate} hint={draft.expiry_date ? t.dateClearHint : t.expiryDefaultHint}>
            <input
              type="date"
              className={inputClass}
              value={draft.expiry_date || defaultExpiryDate(draft.sessions) || ""}
              min={draft.issue_date || undefined}
              onChange={(e) => patch({ expiry_date: e.target.value || null })}
            />
          </Field>
        </div>

        {/* স্বাক্ষর: এখানে শুধু চালু/বন্ধ - ছবি ও পদবি ব্র্যান্ডিং সেটিং-এর "প্রতিষ্ঠান প্রধান" থেকে। */}
        <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-700">
          <button
            type="button"
            role="switch"
            aria-checked={draft.show_signature}
            onClick={() => patch({ show_signature: !draft.show_signature })}
            className="flex w-full items-center justify-between gap-3 text-start"
          >
            <span>
              <span className="block text-[13px] font-semibold text-gray-800 dark:text-slate-200">{t.showSignature}</span>
              <span className="mt-0.5 block text-xs text-gray-500 dark:text-slate-400">{t.showSignatureHint}</span>
            </span>
            <span
              aria-hidden="true"
              className={`relative inline-block h-5 w-9 shrink-0 rounded-full transition-colors ${
                draft.show_signature ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-600"
              }`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
                  draft.show_signature ? "start-[18px]" : "start-0.5"
                }`}
              />
            </span>
          </button>

          {draft.show_signature && (
            <div className="mt-2.5 flex items-center gap-2.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <div className="flex h-10 w-20 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                {headSignature ? (
                  <img src={headSignature} alt="" className="max-h-9 max-w-[76px] object-contain" />
                ) : (
                  <span className="text-[10px] text-slate-400">{t.noSignature}</span>
                )}
              </div>
              <div className="min-w-0 text-xs">
                <p className="truncate font-semibold text-gray-700 dark:text-slate-200">{headCaption}</p>
                <Link to="/settings/report-design" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                  {headSignature ? t.changeInBranding : t.addInBranding}
                </Link>
              </div>
            </div>
          )}
        </div>

        <Field label={t.returnAddress} hint={t.returnAddressHint}>
          <textarea
            className={`${inputClass} h-24 resize-none py-2 leading-relaxed`}
            value={draft.lost_return_text || ""}
            maxLength={400}
            placeholder={fallbackReturn}
            onChange={(e) => patch({ lost_return_text: e.target.value })}
          />
        </Field>
      </fieldset>

      <p className="text-xs text-gray-500 dark:text-slate-400">{t.institutionNameNote}</p>

      {canEdit && (
        <div className="sticky bottom-0 -mx-3 border-t border-slate-200 bg-white px-3 pt-3 dark:border-slate-700 dark:bg-slate-900">
          {dirty && <p className="mb-2 text-xs font-medium text-amber-700 dark:text-amber-400">{t.unsaved}</p>}
          <div className="flex gap-2">
            <Button onClick={handleSave} disabled={saving || !dirty} className="flex-1">
              {saving ? t.saving : t.save}
            </Button>
            {dirty && (
              <Button variant="ghost" onClick={handleDiscard} disabled={saving}>
                {t.discard}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/** টুলবারের বাটন - আইডি কার্ড সেটিং প্যানেল খোলে/বন্ধ করে। */
export const IdCardSettingsToggleButton = ({ open, onToggle }: { open: boolean; onToggle: () => void }) => {
  const t = useText(idCardBackPanelText);
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={`flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-md border px-2 text-[13px] font-semibold transition ${
        open
          ? "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-400"
          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      }`}
    >
      <IdCard className="h-3 w-3" />
      {t.toggle}
    </button>
  );
};

/** আইডি কার্ড সেটিং প্যানেল - প্রবেশপত্র/মার্কশিট প্যানেলের মতোই ডক করা (মোবাইলে ড্রয়ার)। */
export const IdCardSettingsPanel = ({ onClose, backVisible }: { onClose: () => void; backVisible: boolean }) => {
  const t = useText(idCardBackPanelText);
  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="no-print fixed inset-0 z-30 bg-slate-900/40 lg:hidden" />
      <aside
        role="dialog"
        aria-label={t.title}
        className="no-print animate-sideDrawer fixed inset-y-0 end-0 z-40 flex w-[min(88vw,340px)] flex-col overflow-hidden border-s border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 lg:sticky lg:inset-y-auto lg:end-auto lg:top-3 lg:z-auto lg:m-3 lg:ms-0 lg:max-h-[calc(100vh-1.5rem)] lg:w-[320px] lg:shrink-0 lg:animate-none lg:rounded-xl lg:border lg:shadow-sm"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-slate-700">
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">{t.title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X size={15} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <CardNameScaleControl field="id_card_name_scale" />
          {!backVisible && (
            <p className="mb-3 rounded-lg bg-blue-50 px-2.5 py-2 text-xs text-blue-800 dark:bg-blue-950/40 dark:text-blue-300">
              {t.backHiddenHint}
            </p>
          )}
          <IdCardBackForm />
        </div>
      </aside>
    </>
  );
};
