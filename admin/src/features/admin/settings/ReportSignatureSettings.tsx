import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import SectionCard from "../../../components/settings/SectionCard";
import InlineImageField from "../../../components/settings/InlineImageField";
import InlineTextField from "../../../components/settings/InlineTextField";
import NumberStepper from "../../../components/settings/NumberStepper";
import {
  REPORT_SIGNATURE_ROLES,
  REPORT_SIGNATURE_SIZE_LIMITS,
  saveReportSignatures,
  type ReportSignatureLabelKey,
  type ReportSignatureRole,
  type ReportSignatureSizeKey,
  type ReportSignatures,
  type ReportSignaturesPatch,
} from "../../../services/brandingApi";
import { loadAllClasses, type ClassOption } from "../../../services/attendanceV3Api";
import { useBrandingStore } from "../../../store/brandingStore";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { getText, usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import { reportText } from "../../../components/Report/report.text";
import { admissionFormSheetText } from "../../../components/Report/documents/admissionFormSheet.text";
import { invoicePrintText } from "../../fee/fee.text";
import { brandingText } from "./branding.text";

const EMPTY: ReportSignatures = {
  head: null,
  exam_controller: null,
  education_secretary: null,
  authority: null,
  class_teachers: {},
  labels: {},
  sizes: {},
};

/** স্টোরে সাথে সাথে মাপ বসায় - লাইভ প্রিভিউ ও খোলা রিপোর্ট তৎক্ষণাৎ বদলায়। */
function setStoredSize(key: ReportSignatureSizeKey, percent: number) {
  const branding = useBrandingStore.getState().branding;
  const current = branding?.report_signatures ?? EMPTY;
  const sizes = { ...current.sizes };
  if (percent === 100) delete sizes[key];
  else sizes[key] = percent;
  useBrandingStore.getState().setBranding({ ...branding, report_signatures: { ...current, sizes } });
}

/** "ছাপার মাপ" সারি: −/+ চাপলে প্রিভিউ সাথে সাথে, সেভ একটু থামলে। */
function SignatureSizeRow({
  label,
  hint,
  value,
  onCommit,
  sizeKey,
}: {
  label: string;
  hint: string;
  value: number;
  sizeKey: ReportSignatureSizeKey;
  onCommit: (v: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 px-4 py-3 dark:border-slate-800">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-gray-500 dark:text-slate-400">{label}</p>
        <p className="mt-0.5 text-xs text-gray-400 dark:text-slate-500">{hint}</p>
      </div>
      <NumberStepper
        label={label}
        value={value}
        unit="%"
        min={REPORT_SIGNATURE_SIZE_LIMITS.min}
        max={REPORT_SIGNATURE_SIZE_LIMITS.max}
        step={REPORT_SIGNATURE_SIZE_LIMITS.step}
        onDraft={(v) => setStoredSize(sizeKey, v)}
        onCommit={onCommit}
      />
    </div>
  );
}

/** একটি স্বাক্ষরের নিজস্ব ঘর: শিরোনাম, নিচের লেখা (এডিটযোগ্য) ও ছবি। */
function SignatureGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2 rounded-xl border border-gray-100 p-3 dark:border-slate-800">
      <p className="px-1 text-sm font-semibold text-gray-800 dark:text-slate-100">{title}</p>
      {children}
    </div>
  );
}

/**
 * রিপোর্ট ডিজাইন → "স্বাক্ষরের ছবি": প্রতিটি স্বাক্ষরের জায়গার জন্য একবার আপলোড, তারপর
 * সব রিপোর্ট/ডকুমেন্টে দাগের উপরে নিজে থেকে বসে। শ্রেণি শিক্ষকের স্বাক্ষর শ্রেণি অনুযায়ী।
 */
export default function ReportSignatureSettings({
  headCaption,
  onSaveHeadCaption,
}: {
  /** প্রধানের কাস্টম লেখা (report_brand_layout.signature_text) - পেজের নিজস্ব state থেকে। */
  headCaption: string | null | undefined;
  onSaveHeadCaption: (value: string | null) => Promise<void>;
}) {
  const t = useText(brandingText);
  // ডিফল্ট লেখা প্রিন্টের ভাষায় - রিপোর্টে যা ছাপা হয় ঠিক সেটাই দেখায়।
  const sign = usePrintText(reportText).sign;
  const admissionT = usePrintText(admissionFormSheetText);
  const invoiceT = usePrintText(invoicePrintText);
  const stored = useBrandingStore((s) => s.branding?.report_signatures);
  const signatures = stored ?? EMPTY;
  const [classes, setClasses] = useState<ClassOption[] | null>(null);
  const [classesOpen, setClassesOpen] = useState(false);

  useEffect(() => {
    if (!classesOpen || classes) return;
    loadAllClasses()
      .then(setClasses)
      .catch(() => setClasses([]));
  }, [classesOpen, classes]);

  const roleInfo: Record<ReportSignatureRole, { title: string; hint: string; defaultCaption: string }> = {
    head: { title: t.sigHeadTitle, hint: t.sigHeadHint, defaultCaption: sign.head },
    exam_controller: { title: t.sigExamControllerTitle, hint: t.sigExamControllerHint, defaultCaption: sign.examController },
    education_secretary: {
      title: t.sigEducationSecretaryTitle,
      hint: t.sigEducationSecretaryHint,
      defaultCaption: admissionT.educationSecretarySign,
    },
    authority: { title: t.sigAuthorityTitle, hint: t.sigAuthorityHint, defaultCaption: invoiceT.authoritySignature },
  };

  const captionOf = (key: ReportSignatureRole | "class_teacher") =>
    key === "head" ? headCaption?.trim() || "" : signatures.labels?.[key as ReportSignatureLabelKey] || "";

  const saveCaption = (key: ReportSignatureRole | "class_teacher", value: string) => {
    const clean = value.trim() || null;
    if (key === "head") return onSaveHeadCaption(clean);
    return save({ labels: { [key]: clean } });
  };

  const captionField = (key: ReportSignatureRole | "class_teacher", defaultCaption: string) => (
    <InlineTextField
      label={t.sigCaption}
      value={captionOf(key) || defaultCaption}
      placeholder={defaultCaption}
      hint={t.sigCaptionHint}
      onSave={(v) => saveCaption(key, v === defaultCaption ? "" : v)}
    />
  );

  const save = async (patch: ReportSignaturesPatch) => {
    try {
      await saveReportSignatures(patch);
      const current = useBrandingStore.getState().branding?.report_signatures ?? EMPTY;
      const next: ReportSignatures = {
        ...current,
        class_teachers: { ...current.class_teachers },
        labels: { ...current.labels },
        sizes: { ...current.sizes },
      };
      for (const [key, value] of Object.entries(patch.sizes ?? {})) {
        if (value && value !== 100) next.sizes![key as ReportSignatureSizeKey] = value;
        else delete next.sizes![key as ReportSignatureSizeKey];
      }
      for (const [key, value] of Object.entries(patch.labels ?? {})) {
        if (value) next.labels[key as ReportSignatureLabelKey] = value;
        else delete next.labels[key as ReportSignatureLabelKey];
      }
      for (const role of REPORT_SIGNATURE_ROLES) if (patch[role] !== undefined) next[role] = patch[role] || null;
      for (const [id, url] of Object.entries(patch.class_teachers ?? {})) {
        if (url) next.class_teachers[id] = url;
        else delete next.class_teachers[id];
      }
      const branding = useBrandingStore.getState().branding;
      useBrandingStore.getState().setBranding({ ...branding, report_signatures: next });
      const removed =
        !patch.labels && !patch.sizes && Object.values({ ...patch, ...patch.class_teachers }).some((v) => v === null);
      useToastStore.getState().show(getText(brandingText)[removed ? "imageDeleted" : "saved"], "success");
    } catch {
      useToastStore.getState().show(getText(brandingText).saveFailed, "error");
      throw new Error("save failed");
    }
  };

  const groupedClasses = useMemo(() => {
    const groups = new Map<string, ClassOption[]>();
    for (const c of classes ?? []) {
      const key = c.division_name || "";
      groups.set(key, [...(groups.get(key) ?? []), c]);
    }
    return [...groups.entries()];
  }, [classes]);

  const classTeacherCount = Object.keys(signatures.class_teachers).length;
  const sizeOf = (key: ReportSignatureSizeKey) => signatures.sizes?.[key] ?? 100;
  const sizeRow = (key: ReportSignatureSizeKey, hint: string) => (
    <SignatureSizeRow
      label={t.sigSize}
      hint={hint}
      sizeKey={key}
      value={sizeOf(key)}
      onCommit={(v) => {
        save({ sizes: { [key]: v === 100 ? null : v } }).catch(() => {
          // সেভ না হলে সার্ভারের মান ফিরিয়ে আনি।
          void useBrandingStore.getState().fetchBranding(true);
        });
      }}
    />
  );
  return (
    <SectionCard title={t.sigImagesTitle} hint={t.sigImagesHint}>
      <div className="space-y-2">
        {REPORT_SIGNATURE_ROLES.map((role) => (
          <SignatureGroup key={role} title={roleInfo[role].title}>
            {captionField(role, roleInfo[role].defaultCaption)}
            <InlineImageField
              label={t.sigImage}
              hint={`${roleInfo[role].hint} · ${t.sigUploadHint}`}
              value={signatures[role]}
              folder="branding"
              shape="wide"
              cropMode="signature"
              onSave={(v) => save({ [role]: v || null })}
            />
            {signatures[role] && sizeRow(role, t.sigSizeHint)}
          </SignatureGroup>
        ))}

        <SignatureGroup title={t.sigClassTeacherTitle}>
        {captionField("class_teacher", sign.classTeacher)}
        {classTeacherCount > 0 && sizeRow("class_teacher", `${t.sigClassTeacherSizeHint} ${t.sigSizeHint}`)}
        <div className="rounded-xl border border-gray-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setClassesOpen((o) => !o)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start"
            aria-expanded={classesOpen}
          >
            <span>
              <span className="block text-sm font-medium text-gray-700 dark:text-slate-200">{t.sigClassTeacher}</span>
              <span className="block text-xs text-gray-500 dark:text-slate-400">
                {t.sigClassTeacherHint(classTeacherCount)}
              </span>
            </span>
            <ChevronDown
              size={16}
              className={`shrink-0 text-gray-400 transition-transform ${classesOpen ? "rotate-180" : ""}`}
            />
          </button>

          {classesOpen && (
            <div className="space-y-4 border-t border-gray-100 p-3 dark:border-slate-800">
              {classes === null ? (
                <p className="px-1 text-xs text-gray-500 dark:text-slate-400">{t.sigClassesLoading}</p>
              ) : classes.length === 0 ? (
                <p className="px-1 text-xs text-gray-500 dark:text-slate-400">{t.sigNoClasses}</p>
              ) : (
                groupedClasses.map(([division, list]) => (
                  <div key={division || "-"} className="space-y-2">
                    {division && (
                      <p className="px-1 text-xs font-semibold text-gray-500 dark:text-slate-400">{division}</p>
                    )}
                    {list.map((c) => (
                      <InlineImageField
                        key={c.class_id}
                        label={c.class_name}
                        value={signatures.class_teachers[String(c.class_id)] ?? null}
                        folder="branding"
                        shape="wide"
                        cropMode="signature"
                        onSave={(v) => save({ class_teachers: { [String(c.class_id)]: v || null } })}
                      />
                    ))}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
        </SignatureGroup>
      </div>
    </SectionCard>
  );
}
