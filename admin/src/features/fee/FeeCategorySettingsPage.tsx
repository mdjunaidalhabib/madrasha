import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, Lock, Pencil, Plus, Trash2, X } from "lucide-react";
import { feeCategoryApi, type FeeCategoryItem } from "../../services/phase2Api";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { SkeletonList } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import PageHeader from "@madrasha/shared-ui/src/components/ui/PageHeader";
import Button from "@madrasha/shared-ui/src/components/ui/Button";
import Input from "@madrasha/shared-ui/src/components/ui/Input";
import SectionCard from "../../components/settings/SectionCard";
import { ToggleSwitch } from "../../components/settings/ToggleSwitch";
import { commonText, getText, useText } from "@madrasha/shared-ui/src/i18n";
import { feeCategoryText } from "./fee.text";
import { EXAM_FEE_TYPE_NAME } from "./feeStructure.types";

/* সিস্টেম ফি ধরণ = যেগুলোর বিলের নিয়ম সফটওয়্যার নিজে চালায় (backend
 * applyBillingRules / পরীক্ষার ফি sync)। ডিলিট করা যায় না, শুধু চালু/বন্ধ।
 * নাম বদলানো যায় (পরীক্ষার ফি ছাড়া) - backend সব ফি কাঠামো ও অপরিশোধিত
 * ইনভয়েসেও নতুন নাম বসায়, তাই নিয়ম ভাঙে না।
 * বাকি সব "আপনার ফি ধরণ" - প্রতি সেশনে সবার কাছে নেওয়া হয়। */
type SystemRule = "admission" | "form" | "promotion" | "exam";

const systemRuleOf = (cat: FeeCategoryItem): SystemRule | null => {
  if (cat.name === EXAM_FEE_TYPE_NAME) return "exam";
  // ভর্তি ফরম: new AND পুনঃভর্তি students pay it (backend applyBillingRules).
  if (cat.systemKey === "ADMISSION_FORM") return "form";
  if (cat.isAdmissionType) return "admission";
  if (cat.isSessionCharge) return "promotion";
  return null;
};

const isSystemCategory = (cat: FeeCategoryItem) => cat.isSystem ?? systemRuleOf(cat) !== null;
const canRenameCategory = (cat: FeeCategoryItem) => cat.canRename ?? cat.name !== EXAM_FEE_TYPE_NAME;

const RULE_STYLE: Record<SystemRule, string> = {
  admission: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300",
  form: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
  promotion: "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300",
  exam: "bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300",
};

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
      await feeCategoryApi.create({ name });
      useToastStore.getState().show(getText(feeCategoryText).added, "success");
      setNewName("");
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
    if (name === category.name) {
      cancelEdit();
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

  const ruleLabel = (rule: SystemRule) =>
    rule === "admission" ? t.ruleAdmission : rule === "form" ? t.ruleForm : rule === "promotion" ? t.rulePromotion : t.ruleExam;
  const ruleHint = (rule: SystemRule) =>
    rule === "admission" ? t.ruleAdmissionHint : rule === "form" ? t.ruleFormHint : rule === "promotion" ? t.rulePromotionHint : t.ruleExamHint;

  const rowClass =
    "group flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-100 px-3 py-2 text-sm transition hover:border-gray-200 hover:bg-gray-50/60 dark:border-slate-800 dark:hover:border-slate-700 dark:hover:bg-slate-800/60";

  const nameWithStatus = (category: FeeCategoryItem) => (
    <div className="flex min-w-0 items-center gap-1.5">
      <span className="truncate font-medium text-gray-800 dark:text-slate-200">{category.name}</span>
      {!category.isActive && (
        <span className="shrink-0 rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-medium text-gray-600 dark:bg-slate-700 dark:text-slate-300">
          {c.inactive}
        </span>
      )}
    </div>
  );

  const activeToggle = (category: FeeCategoryItem) => (
    <ToggleSwitch
      checked={category.isActive}
      onChange={() => handleToggleActive(category)}
      size="sm"
      title={t.toggleHint}
    />
  );

  const editRow = (category: FeeCategoryItem) => (
    <div
      key={category.id}
      className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/40 p-1.5 dark:border-blue-900/50 dark:bg-blue-950/20"
    >
      <Input
        value={editName}
        onChange={(e) => setEditName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") saveEdit(category);
          if (e.key === "Escape") cancelEdit();
        }}
        className="h-8 min-w-0 flex-1 text-sm"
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

  const renderSystemRow = (category: FeeCategoryItem) => {
    if (editingId === category.id) return editRow(category);
    const rule = systemRuleOf(category);
    return (
      <div key={category.id} className={rowClass}>
        {nameWithStatus(category)}
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          {rule && (
            <span title={ruleHint(rule)} className={`rounded-md px-2.5 py-1 text-xs font-medium ${RULE_STYLE[rule]}`}>
              {ruleLabel(rule)}
            </span>
          )}
          {activeToggle(category)}
          {canRenameCategory(category) ? (
            <button
              type="button"
              onClick={() => startEdit(category)}
              className="rounded-lg p-1.5 text-gray-400 transition hover:bg-blue-50 hover:text-blue-600 dark:text-slate-500 dark:hover:bg-blue-950/40 dark:hover:text-blue-400"
              title={t.renameHint}
              aria-label={t.renameHint}
            >
              <Pencil size={14} />
            </button>
          ) : (
            <span title={t.lockedHint} className="p-1.5 text-gray-300 dark:text-slate-600">
              <Lock size={14} />
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderCustomRow = (category: FeeCategoryItem) => {
    if (editingId === category.id) return editRow(category);

    return (
      <div key={category.id} className={rowClass}>
        {nameWithStatus(category)}
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          {activeToggle(category)}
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
  const systemCategories = sortedCategories.filter(isSystemCategory);
  const customCategories = sortedCategories.filter((cat) => !isSystemCategory(cat));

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

      {loading ? (
        <SectionCard title={t.systemTitle} hint={t.systemHint}>
          <SkeletonList items={4} />
        </SectionCard>
      ) : (
        systemCategories.length > 0 && (
          <SectionCard title={t.systemTitle} hint={t.systemHint}>
            <div className="space-y-2">{systemCategories.map(renderSystemRow)}</div>
          </SectionCard>
        )
      )}

      <SectionCard title={t.customTitle} hint={t.customHint}>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreate();
            }}
            placeholder={t.newPlaceholder}
            className="h-9 min-w-[200px] flex-1 text-sm"
          />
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
          {loading ? (
            <SkeletonList items={3} />
          ) : customCategories.length === 0 ? (
            <p className="py-2 text-center text-sm text-gray-400 dark:text-slate-500">{t.customEmpty}</p>
          ) : (
            <div className="space-y-2">{customCategories.map(renderCustomRow)}</div>
          )}
        </div>
      </SectionCard>
    </div>
  );
};

export default FeeCategorySettingsPage;
