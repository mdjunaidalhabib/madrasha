import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, GraduationCap, Pencil, Plus, Trash2, UserPlus, X } from "lucide-react";
import { feeCategoryApi, type FeeCategoryItem } from "../../services/phase2Api";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import EmptyState from "@madrasha/shared-ui/src/components/ui/EmptyState";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import SectionCard from "../../components/settings/SectionCard";
import { ToggleSwitch } from "../../components/settings/ToggleSwitch";
import { commonText, getText, useText } from "@madrasha/shared-ui/src/i18n";
import { feeCategoryText } from "./fee.text";
import { EXAM_FEE_TYPE_NAME } from "./feeStructure.types";

/* "কাদের কাছ থেকে নেওয়া হবে" - FeeCategory-র দুটো ফ্ল্যাগের সহজ রূপ:
 *  all       = দুটোই false   → নতুন ভর্তি ও প্রমোশন, সবার কাছে
 *  admission = isAdmissionType → শুধু নতুন ভর্তিতে (backend applyBillingRules)
 *  promotion = isSessionCharge → শুধু প্রমোশনে
 * backend নিজেই নিশ্চিত করে দুটো একসাথে true হয় না। */
type Who = "all" | "admission" | "promotion";
const WHO_ORDER: Who[] = ["all", "admission", "promotion"];
const whoOf = (cat: Pick<FeeCategoryItem, "isAdmissionType" | "isSessionCharge">): Who =>
  cat.isAdmissionType ? "admission" : cat.isSessionCharge ? "promotion" : "all";
const whoPayload = (who: Who) => ({
  is_admission_type: who === "admission",
  is_session_charge: who === "promotion",
});

const getErrorMessage = (err: any, fallback: string) => err?.response?.data?.message || fallback;

const normalizeArray = (payload: any): FeeCategoryItem[] => {
  const data = payload?.data?.data || payload?.data || [];
  return Array.isArray(data) ? data : [];
};

const FeeCategorySettingsPage = () => {
  const t = useText(feeCategoryText);
  const c = useText(commonText);
  const [categories, setCategories] = useState<FeeCategoryItem[]>([]);
  const [loading, setLoading] = useState(false);

  const [newName, setNewName] = useState("");
  const [newWho, setNewWho] = useState<Who>("all");
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const loadCategories = useCallback(async () => {
    try {
      setLoading(true);
      const res = await feeCategoryApi.list();
      setCategories(normalizeArray(res));
    } catch (err) {
      logger.error("LOAD FEE CATEGORIES ERROR:", err);
      setCategories([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) {
      useToastStore.getState().show(getText(feeCategoryText).enterName, "error");
      return;
    }
    try {
      setCreating(true);
      await feeCategoryApi.create({ name, ...whoPayload(newWho) });
      useToastStore.getState().show(getText(feeCategoryText).added, "success");
      setNewName("");
      setNewWho("all");
      await loadCategories();
    } catch (err: any) {
      useToastStore.getState().show(getErrorMessage(err, getText(feeCategoryText).saveFailed), "error");
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (category: FeeCategoryItem) => {
    setEditingId(category.id);
    setEditName(category.name);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName("");
  };

  const saveEdit = async (category: FeeCategoryItem) => {
    const name = editName.trim();
    if (!name) {
      useToastStore.getState().show(getText(feeCategoryText).enterName, "error");
      return;
    }
    try {
      setSavingEdit(true);
      await feeCategoryApi.update(category.id, { name });
      useToastStore.getState().show(getText(commonText).saved, "success");
      cancelEdit();
      await loadCategories();
    } catch (err: any) {
      useToastStore.getState().show(getErrorMessage(err, getText(feeCategoryText).saveFailed), "error");
    } finally {
      setSavingEdit(false);
    }
  };

  const whoLabel = (who: Who) => (who === "admission" ? t.whoAdmission : who === "promotion" ? t.whoPromotion : t.whoAll);
  const whoHint = (who: Who) =>
    who === "admission" ? t.whoAdmissionHint : who === "promotion" ? t.whoPromotionHint : t.whoAllHint;

  const handleWhoChange = async (category: FeeCategoryItem, who: Who) => {
    if (whoOf(category) === who) return;
    const flags = { isAdmissionType: who === "admission", isSessionCharge: who === "promotion" };
    setCategories((prev) => prev.map((c) => (c.id === category.id ? { ...c, ...flags } : c)));
    try {
      await feeCategoryApi.update(category.id, whoPayload(who));
      useToastStore.getState().show(getText(feeCategoryText).whoSaved(category.name, whoLabel(who)), "success");
    } catch (err: any) {
      useToastStore.getState().show(getErrorMessage(err, getText(feeCategoryText).updateFailed), "error");
      await loadCategories();
    }
  };

  const whoPicker = (value: Who, onChange: (who: Who) => void, ariaLabel: string) => (
    <div role="radiogroup" aria-label={ariaLabel} className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
      {WHO_ORDER.map((who) => (
        <button
          key={who}
          type="button"
          role="radio"
          aria-checked={value === who}
          title={whoHint(who)}
          onClick={() => onChange(who)}
          className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
            value === who
              ? who === "all"
                ? "bg-white text-gray-900 shadow-sm dark:bg-slate-900 dark:text-slate-100"
                : who === "admission"
                  ? "bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-300"
                  : "bg-white text-violet-700 shadow-sm dark:bg-slate-900 dark:text-violet-300"
              : "text-gray-500 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          {whoLabel(who)}
        </button>
      ))}
    </div>
  );

  const applyToggleActive = async (category: FeeCategoryItem) => {
    try {
      await feeCategoryApi.update(category.id, { is_active: !category.isActive });
      setCategories((prev) =>
        prev.map((c) => (c.id === category.id ? { ...c, isActive: !c.isActive } : c)),
      );
    } catch (err: any) {
      useToastStore.getState().show(getErrorMessage(err, getText(feeCategoryText).updateFailed), "error");
    }
  };

  // বন্ধ/চালু করলে শুধু ড্রপডাউন থেকে লুকায় না - এই নামের সব বিদ্যমান ফি কাঠামোও
  // একসাথে বন্ধ/চালু হয়ে যায় (দেখুন backend FeeService.updateCategory), তাই
  // একাধিক কাঠামো প্রভাবিত হওয়ার আগে নিশ্চিত করে নেওয়া হচ্ছে।
  const handleToggleActive = (category: FeeCategoryItem) => {
    if (category.isActive) {
      useConfirmStore.getState().show({
        title: t.disableTitle,
        message: t.disableMessage(category.name),
        confirmText: t.disableConfirm,
        danger: true,
        onConfirm: () => applyToggleActive(category),
      });
      return;
    }
    applyToggleActive(category);
  };

  const handleDelete = (category: FeeCategoryItem) => {
    useConfirmStore.getState().show({
      title: t.deleteTitle,
      message: t.deleteMessage(category.name),
      confirmText: t.deleteConfirm,
      danger: true,
      onConfirm: async () => {
        try {
          await feeCategoryApi.remove(category.id);
          useToastStore.getState().show(getText(commonText).deleted, "success");
          setCategories((prev) => prev.filter((c) => c.id !== category.id));
          if (editingId === category.id) cancelEdit();
        } catch (err: any) {
          useToastStore.getState().show(getErrorMessage(err, getText(feeCategoryText).deleteFailed), "error");
        }
      },
    });
  };

  const renderCategoryRow = (category: FeeCategoryItem) => {
    if (editingId === category.id) {
      return (
        <div
          key={category.id}
          className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/40 p-1.5 dark:border-blue-900/50 dark:bg-blue-950/20"
        >
          <Input
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            className="h-8 flex-1 text-sm"
            autoFocus
          />
          <button
            type="button"
            disabled={savingEdit}
            onClick={() => saveEdit(category)}
            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 disabled:opacity-60 dark:hover:bg-emerald-950/40"
            title={c.save}
          >
            <Check size={16} />
          </button>
          <button
            type="button"
            disabled={savingEdit}
            onClick={cancelEdit}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 disabled:opacity-60 dark:hover:bg-slate-800"
            title={c.cancel}
          >
            <X size={16} />
          </button>
        </div>
      );
    }

    return (
      <div
        key={category.id}
        className="group flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-100 px-3 py-2 text-sm transition hover:border-gray-200 hover:bg-gray-50/60 dark:border-slate-800 dark:hover:border-slate-700 dark:hover:bg-slate-800/60"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-medium text-gray-800 dark:text-slate-200">{category.name}</span>
          {!category.isActive && (
            <span className="shrink-0 rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-medium text-gray-600 dark:bg-slate-700 dark:text-slate-300">
              {c.inactive}
            </span>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          {category.name === EXAM_FEE_TYPE_NAME ? (
            <span
              title={t.examFeeWhoHint}
              className="rounded-md bg-purple-50 px-2.5 py-1 text-xs font-medium text-purple-700 dark:bg-purple-950/40 dark:text-purple-300"
            >
              {t.examFeeWho}
            </span>
          ) : (
            whoPicker(whoOf(category), (who) => handleWhoChange(category, who), `${t.whoLabel}: ${category.name}`)
          )}
          <ToggleSwitch
            checked={category.isActive}
            onChange={() => handleToggleActive(category)}
            size="sm"
            title={t.toggleHint}
          />
          <button
            type="button"
            onClick={() => startEdit(category)}
            className="rounded-lg p-1.5 text-gray-400 opacity-100 transition hover:bg-blue-50 hover:text-blue-600 dark:text-slate-500 dark:hover:bg-blue-950/40 dark:hover:text-blue-400 sm:opacity-0 sm:group-hover:opacity-100"
            title={c.edit}
          >
            <Pencil size={14} />
          </button>
          <button
            type="button"
            onClick={() => handleDelete(category)}
            className="rounded-lg p-1.5 text-gray-400 opacity-100 transition hover:bg-red-50 hover:text-red-600 dark:text-slate-500 dark:hover:bg-red-950/40 dark:hover:text-red-400 sm:opacity-0 sm:group-hover:opacity-100"
            title={c.delete}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    );
  };

  const sortedCategories = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);

  const backLink = (
    <Link
      to="/fee-management"
      className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
    >
      <ArrowLeft size={15} className="rtl:rotate-180" />
      {t.backToSetup}
    </Link>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title={t.title}
        actions={backLink}
      />

      <SectionCard title={t.sectionTitle} hint={t.sectionHint}>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t.newPlaceholder}
            className="h-9 min-w-[200px] flex-1 text-sm"
          />
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-500 dark:text-slate-400">{t.newWhoLabel}</span>
            {whoPicker(newWho, setNewWho, t.newWhoLabel)}
          </div>
          <Button
            type="button"
            disabled={creating}
            onClick={handleCreate}
            className="h-9 shrink-0 gap-1 px-3 text-sm"
          >
            <Plus size={14} />
            {creating ? c.saving : c.add}
          </Button>
        </div>

        <div className="mt-4 border-t border-gray-100 pt-4 dark:border-slate-800">
          {/* "কখন নেওয়া হবে" - তিনটা অপশনের মানে সবসময় চোখের সামনে (hover লাগে না)। */}
          <dl className="mb-4 grid gap-2 rounded-lg bg-gray-50 p-3 text-xs dark:bg-slate-800/50 sm:grid-cols-3">
            {WHO_ORDER.map((who) => (
              <div key={who}>
                <dt
                  className={`font-semibold ${
                    who === "admission"
                      ? "text-blue-700 dark:text-blue-300"
                      : who === "promotion"
                        ? "text-violet-700 dark:text-violet-300"
                        : "text-gray-800 dark:text-slate-200"
                  }`}
                >
                  {whoLabel(who)}
                </dt>
                <dd className="mt-0.5 leading-5 text-gray-500 dark:text-slate-400">{whoHint(who)}</dd>
              </div>
            ))}
          </dl>
          {loading ? (
            <SkeletonList items={4} />
          ) : sortedCategories.length === 0 ? (
            <EmptyState
              title={t.emptyTitle}
              hint={t.emptyHint}
            />
          ) : (
            <div className="space-y-2">{sortedCategories.map((category) => renderCategoryRow(category))}</div>
          )}
        </div>
      </SectionCard>

      {!loading && sortedCategories.length > 0 && (
        <SectionCard title={t.billingTitle} hint={t.billingHint}>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["admission", UserPlus, t.onAdmission, t.onAdmissionHint, "border-blue-200 bg-blue-50/50 dark:border-blue-900/50 dark:bg-blue-950/20", "text-blue-700 dark:text-blue-300"],
                ["promotion", GraduationCap, t.onPromotion, t.onPromotionHint, "border-violet-200 bg-violet-50/50 dark:border-violet-900/50 dark:bg-violet-950/20", "text-violet-700 dark:text-violet-300"],
              ] as const
            ).map(([moment, Icon, title, hint, box, accent]) => {
              const names = sortedCategories.filter((cat) => {
                if (!cat.isActive) return false;
                const who = whoOf(cat);
                return who === "all" || who === moment;
              });
              return (
                <div key={moment} className={`rounded-xl border p-3 ${box}`}>
                  <div className={`flex items-center gap-2 text-sm font-semibold ${accent}`}>
                    <Icon size={16} />
                    {title}
                  </div>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">{hint}</p>
                  <ul className="mt-2.5 space-y-1">
                    {names.length === 0 ? (
                      <li className="text-sm text-gray-400">{t.noneInList}</li>
                    ) : (
                      names.map((cat) => (
                        <li key={cat.id} className="flex items-center gap-2 text-sm text-gray-800 dark:text-slate-200">
                          <Check size={14} className={`shrink-0 ${accent}`} />
                          <span>
                            {cat.name}
                            {cat.name === EXAM_FEE_TYPE_NAME && (
                              <span className="ms-1 text-xs text-gray-400">{t.examFeeNote}</span>
                            )}
                          </span>
                          {whoOf(cat) !== "all" && (
                            <span className="ms-auto rounded bg-white/80 px-1.5 text-[10px] font-medium text-gray-500 dark:bg-slate-900/60 dark:text-slate-400">
                              {whoLabel(whoOf(cat))}
                            </span>
                          )}
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              );
            })}
          </div>
          <ul className="mt-3 list-disc space-y-1 ps-5 text-xs text-gray-500 dark:text-slate-400">
            {t.billingFootnotes.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </SectionCard>
      )}
    </div>
  );
};

export default FeeCategorySettingsPage;
