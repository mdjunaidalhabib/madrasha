import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Ban, ClipboardList, Copy, Info, Layers, List, Pencil, Plus, ScrollText, Tags, Trash2 } from "lucide-react";
import { cachedGet } from "../../services/api";
import {
  feeStructureApi,
  feeCategoryApi,
  invoiceApi,
  type FeeFrequency,
  type FeeType,
  type FeeCategoryItem,
} from "../../services/phase2Api";
import { type Session } from "../../services/sessionApi";
import { useToastStore } from "@madrasha/shared-ui/src/store/toastStore";
import { useConfirmStore } from "@madrasha/shared-ui/src/store/confirmStore";
import Modal from "@madrasha/shared-ui/src/components/ui/Modal";
import { logger } from "@madrasha/shared-ui/src/utils/logger";
import { ToggleSwitch } from "../../components/settings/ToggleSwitch";
import { Skeleton, SkeletonText } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import { normalizeBanglaDigits } from "@madrasha/shared-ui/src/utils/reportUtils";
import ExamFeeTable from "./ExamFeeTable";
import { commonText, formatNumber, getLang, getText, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { feeStructureText } from "./FeeStructurePage.text";

import {
  EXAM_FEE_TYPE_NAME,
  FIELD_INPUT,
  FIELD_LABEL,
  FREQUENCIES,
  normalizeFrequency,
  SECTION_TITLE,
  feeKey,
  normalizeArray,
  type ClassItem,
  type Division,
  type FeeStructureRow,
} from "./feeStructure.types";
import FeeSummaryView from "./FeeSummaryView";
import CopyClassFeesModal from "./CopyClassFeesModal";
import { useDivisionClasses } from "./useDivisionClasses";
import InvoiceSyncFields from "./InvoiceSyncFields";
import { useSyncableCount } from "./useSyncableCount";
import { defaultSyncValue, savedMessage, syncPayload, type InvoiceSyncValue } from "./feeSync";
import { feeSummaryText } from "./FeeSummary.text";
import { isSharedSession, pickSessionForDivision, sessionCoversDivision } from "@madrasha/shared-ui/src/utils/sessionScope";

// পেজের নিজস্ব সাইড মেনু - সেটিংস পেজের (SettingsLayout.tsx) মতো একই স্টাইল।
// "link" থাকা আইটেম অন্য পেজে যায়, বাকিগুলো ?tab= দিয়ে এই পেজেরই অংশ বদলায়।
type FeeSetupTab = "general" | "exam";
const FEE_SETUP_MENU: { key: "general" | "exam" | "categories"; icon: typeof Layers; link?: string }[] = [
  { key: "general", icon: Layers },
  { key: "exam", icon: ClipboardList },
  { key: "categories", icon: Tags, link: "/ihtemam/fee-categories" },
];

const num = (n: number | string) => formatNumber(n, getLang());

const emptyStructureForm = {
  amount: "",
  frequency: "MONTHLY" as FeeFrequency,
  fee_type: "" as FeeType,
  session_id: "",
};

const FeeStructurePage = () => {
  const t = useText(feeStructureText);
  const c = useText(commonText);
  const lang = useLang();
  const FREQUENCY_LABELS = t.frequency;
  const localizeCount = (n: number) => formatNumber(n, lang);
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: FeeSetupTab = searchParams.get("tab") === "exam" ? "exam" : "general";
  // তালিকা (ডিফল্ট) না শ্রেণিভিত্তিক সারাংশ - ?view=summary দিয়ে মনে থাকে।
  const view: "list" | "summary" = searchParams.get("view") === "summary" ? "summary" : "list";
  const selectView = (next: "list" | "summary") =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next === "list") params.delete("view");
        else params.set("view", "summary");
        return params;
      },
      { replace: true },
    );
  const tm = useText(feeSummaryText);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copySource, setCopySource] = useState<number | null>(null);
  const openCopy = (classId: number | null) => {
    setCopySource(classId);
    setCopyOpen(true);
  };
  const selectTab = (tab: FeeSetupTab) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (tab === "general") next.delete("tab");
        else next.set("tab", tab);
        return next;
      },
      { replace: true },
    );

  const [divisions, setDivisions] = useState<Division[]>([]);
  const { divisionClasses, loading: divisionClassesLoading } = useDivisionClasses(divisions);
  const [division, setDivision] = useState("");
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [classId, setClassId] = useState("");
  const [classLoading, setClassLoading] = useState(false);

  const [sessions, setSessions] = useState<Session[]>([]);
  const [categories, setCategories] = useState<FeeCategoryItem[]>([]);

  const [structures, setStructures] = useState<FeeStructureRow[]>([]);
  const [structuresLoading, setStructuresLoading] = useState(true);
  const [structureForm, setStructureForm] = useState(emptyStructureForm);
  const [saving, setSaving] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const [editTarget, setEditTarget] = useState<FeeStructureRow | null>(null);
  const [editForm, setEditForm] = useState(emptyStructureForm);
  const [editSaving, setEditSaving] = useState(false);
  // মাঝ-সেশনে পরিবর্তন: আগের অপরিশোধিত ইনভয়েসও নতুন পরিমাণে আনা হবে কি না।
  // "প্রযোজ্য নয়": এই শ্রেণিতে সাধারণ ফি নেওয়া হবে না (৳০ নিজস্ব সারি)।
  const [createExempt, setCreateExempt] = useState(false);
  const [editExempt, setEditExempt] = useState(false);
  const [createSync, setCreateSync] = useState<InvoiceSyncValue>({ apply: false, fromMonth: "" });
  const [editSync, setEditSync] = useState<InvoiceSyncValue>({ apply: false, fromMonth: "" });

  const loadDivisions = useCallback(async () => {
    try {
      const res = await cachedGet("/madrasa-divisions");
      setDivisions(normalizeArray(res));
    } catch (err) {
      logger.error("LOAD DIVISIONS ERROR:", err);
      setDivisions([]);
    }
  }, []);

  useEffect(() => {
    loadDivisions();
  }, [loadDivisions]);

  useEffect(() => {
    const loadSessions = async () => {
      try {
        const res = await cachedGet("/sessions?for_admission=true");
        const list = normalizeArray(res) as unknown as Session[];
        setSessions(list);
      } catch (err) {
        logger.error("LOAD SESSIONS ERROR:", err);
        setSessions([]);
      }
    };
    loadSessions();
  }, []);

  // নির্বাচিত বিভাগ অনুযায়ী ডিফল্ট সেশন — সেই বিভাগের নিজস্ব চলমান সেশন থাকলে
  // সেটা, নাহলে "সাধারণ" (সকল বিভাগ) চলমান সেশন। ফিল্ড আগে থেকে খালি
  // থাকলেই কেবল বসানো হয় (existing prev.session_id ? prev : ... ধরন), যাতে
  // ব্যবহারকারীর ম্যানুয়াল বাছাই মুছে না যায়।
  const defaultSessionId = useCallback(
    (divisionValue: string) => {
      const divisionIdNum = divisionValue ? Number(divisionValue) : null;
      const current = pickSessionForDivision(sessions, divisionIdNum, (s) => s.isActive);
      return current ? String(current.id) : "";
    },
    [sessions],
  );

  useEffect(() => {
    const id = defaultSessionId(division);
    if (!id) return;
    setStructureForm((prev) => (prev.session_id ? prev : { ...prev, session_id: id }));
  }, [division, defaultSessionId]);

  useEffect(() => {
    const loadCategories = async () => {
      try {
        const res = await feeCategoryApi.list();
        setCategories(normalizeArray(res));
      } catch (err) {
        logger.error("LOAD FEE CATEGORIES ERROR:", err);
        setCategories([]);
      }
    };
    loadCategories();
  }, []);

  const loadClasses = async (divisionId: string) => {
    setClassId("");
    if (!divisionId) {
      setClasses([]);
      return;
    }
    try {
      setClassLoading(true);
      const res = await cachedGet(`/madrasa-classes?division_id=${divisionId}`);
      setClasses(normalizeArray(res));
    } catch (err) {
      logger.error("CLASS LOAD ERROR:", err);
      setClasses([]);
    } finally {
      setClassLoading(false);
    }
  };

  // তালিকা সবসময় পুরো মাদরাসার সব ফি কাঠামো দেখায় (তৈরির ফর্মে বিভাগ/শ্রেণি
  // বাছাই করলে তালিকা ছোট হয়ে যায় না) - বিভাগ অনুযায়ী ফিল্টার নিচের ট্যাব দিয়ে।
  const loadStructures = useCallback(async () => {
    try {
      setStructuresLoading(true);
      const res = await feeStructureApi.list();
      // পরীক্ষার ফি (কোনো পরীক্ষার সাথে যুক্ত সারি) এখানে না - সেগুলো নিচের
      // "পরীক্ষার ফি" টেবিল থেকে পরীক্ষার বিভাগ অনুযায়ী নিজে থেকে চলে।
      setStructures(normalizeArray(res).filter((row: FeeStructureRow) => row.examId == null));
    } catch (err) {
      logger.error("LOAD FEE STRUCTURES ERROR:", err);
      setStructures([]);
    } finally {
      setStructuresLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStructures();
  }, [loadStructures]);

  const handleCreateStructure = async () => {
    if (!structureForm.fee_type || (!structureForm.amount && !(createExempt && createReplacesGeneral)) || !structureForm.session_id) {
      useToastStore.getState().show(getText(feeStructureText).requiredFields, "error");
      return;
    }
    const structureClassId = classId ? Number(classId) : undefined;
    const structureSessionId = Number(structureForm.session_id);
    try {
      setSaving(true);
      const created = await feeStructureApi.create({
        class_id: structureClassId,
        name: structureForm.fee_type,
        amount: createExempt && createReplacesGeneral ? 0 : Number(structureForm.amount),
        frequency: structureForm.frequency,
        fee_type: structureForm.fee_type,
        session_id: structureSessionId,
        ...syncPayload(createSync, structureForm.frequency === "MONTHLY"),
      });
      const createdSync = created.data?.data?.sync;
      setStructureForm(emptyStructureForm);
      setCreateOpen(false);
      loadStructures();

      // Immediately bill every already-enrolled student this structure
      // applies to, so nobody has to remember a separate manual step -
      // matches the auto-billing-at-admission behavior new students
      // already get. A billing hiccup here doesn't mean the structure
      // itself failed to save, so it's reported as its own toast. This is
      // also the ONLY moment a নির্দিষ্ট পরীক্ষার সাথে যুক্ত ফি gets billed at
      // all - future admission approvals skip it on purpose (see backend
      // FeeService.autoGenerateInvoicesForStudent) so a newly-admitted
      // student is never billed up front for an exam that hasn't happened
      // yet; editing this structure later (or toggling it back on) will
      // catch them up, since both re-run the same backfill below.
      try {
        const res = await invoiceApi.backfill({
          class_id: structureClassId,
          session_id: structureSessionId,
        });
        const data = (res.data as any)?.data;
        useToastStore
          .getState()
          .show(
            createdSync
              ? savedMessage(createdSync, Number(data?.invoicesCreated ?? 0))
              : getText(feeStructureText).createdWithInvoices(num(data?.invoicesCreated ?? 0), num(data?.studentsProcessed ?? 0)),
            "success",
          );
      } catch (err) {
        logger.error("AUTO BACKFILL ERROR:", err);
        useToastStore
          .getState()
          .show(getText(feeStructureText).createdBackfillFailed, "error");
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || getText(feeStructureText).createFailed;
      useToastStore.getState().show(msg, "error");
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (structure: FeeStructureRow) => {
    setEditTarget(structure);
    setEditForm({
      amount: String(structure.amount),
      frequency: normalizeFrequency(structure.frequency),
      fee_type: structure.feeType || "",
      session_id: structure.sessionId ? String(structure.sessionId) : "",
    });
    setEditSync(defaultSyncValue(sessions.find((s) => s.id === structure.sessionId)));
    const exempt = structure.classId != null && Number(structure.amount) === 0;
    setEditExempt(exempt);
    if (exempt) setEditForm((p) => ({ ...p, amount: "" }));
  };

  const handleUpdateStructure = async () => {
    if (!editTarget) return;
    if (!editForm.fee_type || (!editForm.amount && !editIsExempt) || !editForm.session_id) {
      useToastStore.getState().show(getText(feeStructureText).requiredFields, "error");
      return;
    }
    const targetClassId = editTarget.classId ?? undefined;
    const targetSessionId = Number(editForm.session_id);
    try {
      setEditSaving(true);
      const updated = await feeStructureApi.update(editTarget.id, {
        name: editForm.fee_type,
        amount: editIsExempt ? 0 : Number(editForm.amount),
        frequency: editForm.frequency,
        fee_type: editForm.fee_type,
        session_id: targetSessionId,
        ...syncPayload(editSync, editForm.frequency === "MONTHLY"),
      });
      const updatedSync = updated.data?.data?.sync;
      setEditTarget(null);
      loadStructures();

      // এডিট করার সাথে সাথেই যোগ্য বিদ্যমান ছাত্রদের বাকি থাকা ইনভয়েস তৈরি
      // হয়ে যায় - তৈরির সময়ের মতোই, যাতে কোনো ম্যানুয়াল "আবার সেট করুন" ধাপ
      // ছাড়াই পরিবর্তনটা সবার জন্য প্রযোজ্য হয়।
      try {
        const res = await invoiceApi.backfill({
          class_id: targetClassId,
          session_id: targetSessionId,
        });
        const data = (res.data as any)?.data;
        useToastStore
          .getState()
          .show(
            updatedSync
              ? savedMessage(updatedSync, Number(data?.invoicesCreated ?? 0))
              : getText(feeStructureText).updatedWithInvoices(num(data?.invoicesCreated ?? 0), num(data?.studentsProcessed ?? 0)),
            "success",
          );
      } catch (err) {
        logger.error("AUTO BACKFILL ON UPDATE ERROR:", err);
        useToastStore
          .getState()
          .show(getText(feeStructureText).updatedBackfillFailed, "error");
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || getText(feeStructureText).updateFailed;
      useToastStore.getState().show(msg, "error");
    } finally {
      setEditSaving(false);
    }
  };

  // মুছলে আগের ইনভয়েস থেকে যায় (feeStructureId → NULL), কিন্তু এই ফি-তে দেয়া
  // ছাত্রভিত্তিক ছাড় cascade-এ মুছে যায় - তাই সরাসরি না মুছে আগে নিশ্চিত করা হয়।
  const handleDeleteStructure = (row: FeeStructureRow) => {
    const tx = getText(feeStructureText);
    useConfirmStore.getState().show({
      title: tx.deleteTitle,
      message: tx.deleteMessage(row.name, formatNumber(row.amount, getLang())),
      confirmText: tx.deleteConfirm,
      danger: true,
      onConfirm: async () => {
        try {
          await feeStructureApi.remove(row.id);
          useToastStore.getState().show(getText(feeStructureText).deleted, "success");
          setStructures((prev) => prev.filter((s) => s.id !== row.id));
        } catch (err: any) {
          const msg = err?.response?.data?.message || getText(feeStructureText).deleteFailed;
          useToastStore.getState().show(msg, "error");
        }
      },
    });
  };

  // ফি কাঠামো নিজে বন্ধ থাকলে ভর্তি-অনুমোদন/মাসিক অটো-বিলিং কোনোটাতেই এটা বিল
  // হয় না (দেখুন backend FeeRepository.findActiveStructuresForBilling) - তাই
  // এই টগলটাই একটা নির্দিষ্ট ফি কাঠামো বিলিং থেকে বাদ দেয়ার আসল উপায়।
  const handleToggleStructureActive = async (row: FeeStructureRow) => {
    const nextActive = !row.isActive;
    try {
      await feeStructureApi.update(row.id, { is_active: nextActive });
      setStructures((prev) => prev.map((s) => (s.id === row.id ? { ...s, isActive: nextActive } : s)));

      // আবার চালু করলে এই ফি কাঠামো যে সময় বন্ধ ছিল তখনকার যোগ্য ছাত্ররাও বাকি
      // থাকা ইনভয়েস পেয়ে যায় - বন্ধ করার সময় কিছু মোছা হয় না, তাই এখানে শুধু
      // create/edit-এর মতোই backfill চালালেই যথেষ্ট।
      if (nextActive) {
        try {
          const res = await invoiceApi.backfill({
            class_id: row.classId ?? undefined,
            session_id: row.sessionId ?? undefined,
          });
          const data = (res.data as any)?.data;
          useToastStore
            .getState()
            .show(
              getText(feeStructureText).activatedWithInvoices(num(data?.invoicesCreated ?? 0), num(data?.studentsProcessed ?? 0)),
              "success",
            );
        } catch (err) {
          logger.error("AUTO BACKFILL ON REACTIVATE ERROR:", err);
        }
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || getText(feeStructureText).toggleFailed;
      useToastStore.getState().show(msg, "error");
    }
  };

  // বিভাগ → শ্রেণি অনুযায়ী সাজানো। মাদরাসার প্রতিটা চালু বিভাগ (ফি না থাকলেও)
  // নিজের সেকশন পায়, ক্রম /madrasa-divisions এর ক্রম মেনে - যাতে এক নজরে বোঝা
  // যায় কোন বিভাগে ফি সেট করা বাকি। "সাধারণ" (শ্রেণি ছাড়া, সবার জন্য প্রযোজ্য)
  // সবসময় প্রথমে। শ্রেণিগুলো sortOrder অনুযায়ী (বর্ণানুক্রমে না, কারণ
  // "প্রথম/দ্বিতীয়..." বর্ণক্রমে উল্টাপাল্টা হয়ে যায়)।
  type ClassGroup = {
    key: string;
    label: string;
    sortOrder: number;
    items: FeeStructureRow[];
    /** সাধারণ (সব শ্রেণি) ফি যা এই শ্রেণিতেও বিল হয় - নিজস্ব চালু সারি নেই */
    inherited: FeeStructureRow[];
  };
  type DivisionGroup = {
    key: string;
    label: string;
    divisionId: number | null;
    classGroups: ClassGroup[];
    count: number;
  };

  const groupedStructures = useMemo<DivisionGroup[]>(() => {
    const divisionMap = new Map<
      string,
      { label: string; divisionId: number | null; classMap: Map<string, ClassGroup> }
    >();
    for (const d of divisions) {
      divisionMap.set(String(d.division_id), {
        label: d.division_name_bn,
        divisionId: d.division_id,
        classMap: new Map(),
      });
    }

    // সাধারণ ফি কোন বিভাগে খাটে: সেশনটা ঐ বিভাগের নিজের হলে, অথবা শেয়ার্ড
    // (বিভাগ ছাড়া) সেশন হলে যদি ঐ বিভাগের একই নামের নিজস্ব সেশন না থাকে -
    // backend-এ ছাত্র যে সেশনে থাকে সেটাই (feeMatrix buildBuckets-এর নিয়ম)।
    const sessionById = new Map(sessions.map((s) => [s.id, s]));
    const generalAppliesTo = (row: FeeStructureRow, divisionId: number | null) => {
      const session = row.sessionId != null ? sessionById.get(row.sessionId) : undefined;
      if (!session) return true;
      if (!isSharedSession(session)) return sessionCoversDivision(session, divisionId);
      return !sessions.some((s) => s.name === session.name && sessionCoversDivision(s, divisionId));
    };
    const activeGeneral = structures.filter((row) => !row.classId && row.isActive);
    const inheritedFor = (classId: number, divisionId: number | null) =>
      activeGeneral.filter(
        (g) =>
          generalAppliesTo(g, divisionId) &&
          // একই সেশনে একই ফি-র চালু নিজস্ব সারি (৳0 = প্রযোজ্য নয়-সহ) থাকলে সাধারণটা বিল হয় না
          !structures.some(
            (own) =>
              own.classId === classId &&
              own.isActive &&
              own.sessionId === g.sessionId &&
              feeKey(own) === feeKey(g),
          ),
      );

    const genericItems: FeeStructureRow[] = [];
    for (const row of structures) {
      if (!row.classId) {
        genericItems.push(row);
        continue;
      }
      const divId = row.class?.division?.id ?? row.class?.divisionId ?? null;
      const divKey = divId != null ? String(divId) : "other";
      if (!divisionMap.has(divKey)) {
        divisionMap.set(divKey, {
          label: row.class?.division?.nameBn || t.other,
          divisionId: divId,
          classMap: new Map(),
        });
      }
      const division = divisionMap.get(divKey)!;
      const classKey = String(row.classId);
      if (!division.classMap.has(classKey)) {
        division.classMap.set(classKey, {
          key: classKey,
          label: row.class?.nameBn || t.classFallback(String(row.classId)),
          sortOrder: row.class?.sortOrder ?? 0,
          items: [],
          inherited: [],
        });
      }
      division.classMap.get(classKey)!.items.push(row);
    }

    // নিজস্ব ফি না থাকা শ্রেণিও কার্ড পায়, যদি সেখানে সাধারণ ফি বিল হয়।
    for (const d of divisionClasses) {
      const division = divisionMap.get(String(d.id));
      if (!division) continue;
      d.classes.forEach((cl, index) => {
        const classKey = String(cl.classId);
        const existing = division.classMap.get(classKey);
        if (existing) {
          existing.sortOrder = index;
          return;
        }
        division.classMap.set(classKey, { key: classKey, label: cl.name, sortOrder: index, items: [], inherited: [] });
      });
    }
    for (const [divKey, division] of divisionMap) {
      const divId = divKey === "other" ? null : Number(divKey);
      for (const [classKey, group] of division.classMap) {
        group.inherited = inheritedFor(Number(classKey), division.divisionId ?? divId);
        if (!group.items.length && !group.inherited.length) division.classMap.delete(classKey);
      }
    }

    const divisionGroups: DivisionGroup[] = Array.from(divisionMap.entries()).map(([key, v]) => {
      const classGroups = Array.from(v.classMap.values()).sort(
        (a, b) => a.sortOrder - b.sortOrder || Number(a.key) - Number(b.key),
      );
      return {
        key,
        label: v.label,
        divisionId: v.divisionId,
        classGroups,
        count: classGroups.reduce((sum, g) => sum + g.items.length, 0),
      };
    });

    return [
      {
        key: "generic",
        label: t.genericGroup,
        divisionId: null,
        classGroups: genericItems.length
          ? [{ key: "generic-items", label: t.allClasses, sortOrder: 0, items: genericItems, inherited: [] }]
          : [],
        count: genericItems.length,
      },
      ...divisionGroups,
    ];
  }, [structures, divisions, divisionClasses, sessions, t]);

  const [activeDivisionTab, setActiveDivisionTab] = useState("all");

  const visibleGroups =
    activeDivisionTab === "all" ? groupedStructures : groupedStructures.filter((g) => g.key === activeDivisionTab);

  // তৈরির ফর্ম মোডালে খোলে, প্রতিবার পরিষ্কার অবস্থায়। হেডারের বাটন থেকে খুললে
  // "সাধারণ" (সব বিভাগ), কোনো বিভাগের সেকশনের "ফি যোগ করুন" থেকে খুললে সেই
  // বিভাগ আগে থেকেই বাছাই করা থাকে - সেশনও সেই বিভাগের চলমান সেশনে বসে যায়।
  // শ্রেণির কার্ডের "+" থেকে খুললে সেই শ্রেণিও বাছাই করা থাকে (শ্রেণির তালিকা
  // লোড হওয়ার পরে বসে, কারণ loadClasses শুরুতেই শ্রেণি খালি করে)।
  const openCreateModal = (divisionId: number | null = null, presetClassId: number | null = null) => {
    const value = divisionId != null ? String(divisionId) : "";
    setDivision(value);
    loadClasses(value).then(() => {
      if (presetClassId != null) setClassId(String(presetClassId));
    });
    const sessionId = defaultSessionId(value);
    setStructureForm({ ...emptyStructureForm, session_id: sessionId });
    setCreateExempt(false);
    setCreateSync(defaultSyncValue(sessions.find((s) => String(s.id) === sessionId)));
    setCreateOpen(true);
  };

  // সাধারণ বনাম নির্দিষ্ট শ্রেণি - backend-এর pickMostSpecificStructures-এর
  // হুবহু নিয়ম: একই সেশনে একই ফি-র (নাম + ফি ধরণ) চালু নির্দিষ্ট-শ্রেণি ফি
  // থাকলে সেই শ্রেণিতে সাধারণ ফি বিল হয় না। এখান থেকে তালিকার ব্যাজ ও মোডালের সতর্কতা।
  const overrideKey = (row: { name: string; feeType?: string | null }, sessionId: number | null | undefined) =>
    `${feeKey(row)}|${sessionId ?? ""}`;
  const overrideInfo = useMemo(() => {
    const generalByKey = new Map<string, FeeStructureRow>();
    const specificByKey = new Map<string, FeeStructureRow[]>();
    for (const row of structures) {
      if (!row.isActive) continue;
      const key = overrideKey(row, row.sessionId);
      if (row.classId == null) generalByKey.set(key, row);
      else specificByKey.set(key, [...(specificByKey.get(key) ?? []), row]);
    }
    return { generalByKey, specificByKey };
  }, [structures]);
  const classNameOf = (row: FeeStructureRow) => row.class?.nameBn || t.classFallback(String(row.classId));

  const createKey = overrideKey(
    { name: structureForm.fee_type, feeType: structureForm.fee_type },
    structureForm.session_id ? Number(structureForm.session_id) : null,
  );
  const createClassIdNum = classId ? Number(classId) : null;
  // একই জায়গায় (একই শ্রেণি/সাধারণ, একই সেশন, একই ফি ধরণ) আগেই থাকলে নতুন
  // তৈরি করলে দুবার বিল হতো - তাই তৈরি বন্ধ, বিদ্যমানটা এডিট করতে বলা হয়।
  const duplicateOfCreate =
    structureForm.fee_type && structureForm.session_id
      ? structures.find(
          (row) =>
            (row.classId ?? null) === createClassIdNum &&
            overrideKey(row, row.sessionId) === createKey,
        )
      : undefined;
  const createReplacesGeneral = createClassIdNum != null ? overrideInfo.generalByKey.get(createKey) : undefined;
  const createKeepsSpecific = createClassIdNum == null ? (overrideInfo.specificByKey.get(createKey) ?? []) : [];

  // "অপরিশোধিত ইনভয়েসও আপডেট করুন" শুধু তখনই, যখন এমন ইনভয়েস সত্যিই আছে।
  const createSyncCount = useSyncableCount(
    createReplacesGeneral && !duplicateOfCreate && createClassIdNum != null
      ? {
          session_id: Number(structureForm.session_id),
          name: createReplacesGeneral.name,
          fee_type: createReplacesGeneral.feeType ?? "",
          exam_id: createReplacesGeneral.examId ?? null,
          class_id: createClassIdNum,
        }
      : null,
  );
  const editSyncCount = useSyncableCount(
    editTarget
      ? {
          session_id: editTarget.sessionId ?? 0,
          name: editTarget.name,
          fee_type: editTarget.feeType ?? "",
          exam_id: editTarget.examId ?? null,
          class_id: editTarget.classId ?? null,
        }
      : null,
  );

  const isCreateFormValid =
    structureForm.fee_type !== "" &&
    (structureForm.amount !== "" || (createExempt && !!createReplacesGeneral)) &&
    structureForm.session_id !== "" &&
    !duplicateOfCreate;

  const selectedDivisionName = divisions.find((d) => String(d.division_id) === division)?.division_name_bn;
  const selectedClassName = classes.find((cl) => String(cl.class_id) === classId)?.class_name_bn;
  const createScopeLabel = selectedClassName
    ? t.scopeClass(selectedClassName, selectedDivisionName || "")
    : selectedDivisionName
      ? t.scopeDivision(selectedDivisionName)
      : t.scopeAll;

  // এডিটে "প্রযোজ্য নয়" শুধু শ্রেণির সারিতে, আর একই ফি-র চালু সাধারণ সারি থাকলেই।
  const editGeneral =
    editTarget?.classId != null
      ? overrideInfo.generalByKey.get(
          overrideKey(
            { name: editForm.fee_type, feeType: editForm.fee_type },
            editForm.session_id ? Number(editForm.session_id) : null,
          ),
        )
      : undefined;
  const editIsExempt = editExempt && !!editGeneral;
  const isEditFormValid =
    editForm.fee_type !== "" && (editForm.amount !== "" || editIsExempt) && editForm.session_id !== "";

  return (
    <div>
      <div>
        {/* সেটিংস পেজের (SettingsLayout.tsx) মতো - মেনু সাইডবারের পাশেই বাম-উপরে,
            কোনো আলাদা প্যাডিং/মাঝে-সরানো কন্টেইনার ছাড়া; শিরোনাম কন্টেন্টের ভেতরে। */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6">
          <aside className="no-print self-start rounded-2xl border border-gray-200 bg-white p-2 shadow-sm dark:border-slate-700 dark:bg-slate-900 lg:sticky lg:top-4">
            <div className="mb-2 rounded-lg bg-blue-800 px-3 py-2 text-white">
              <h2 className="text-base font-bold">{t.feeMenu}</h2>
            </div>
            <nav className="space-y-1">
              {FEE_SETUP_MENU.map((item) => {
                const Icon = item.icon;
                const active = !item.link && item.key === activeTab;
                const itemClass = `flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-start text-sm transition ${
                  active
                    ? "border-blue-700 bg-blue-50 text-blue-900 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300"
                    : "border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                }`;
                const body = (
                  <>
                    <span className="flex min-w-0 items-start gap-2">
                      <Icon size={15} className="mt-0.5 shrink-0" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{t.menu[item.key].label}</span>
                        <span className="block truncate text-[11px] text-slate-400 dark:text-slate-500">
                          {t.menu[item.key].hint}
                        </span>
                      </span>
                    </span>
                    <span
                      className={`${active ? "text-blue-700 dark:text-blue-400" : "text-slate-300 dark:text-slate-600"} inline-block rtl:rotate-180`}
                    >
                      ›
                    </span>
                  </>
                );
                return item.link ? (
                  <Link key={item.key} to={item.link} className={itemClass}>
                    {body}
                  </Link>
                ) : (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectTab(item.key as FeeSetupTab)}
                    aria-current={active ? "page" : undefined}
                    className={itemClass}
                  >
                    {body}
                  </button>
                );
              })}
            </nav>
          </aside>

          <div className="min-w-0">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-xl font-bold text-gray-800 dark:text-slate-100 sm:text-2xl">{t.title}</h1>
                <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">{t.subtitle}</p>
              </div>
              {activeTab === "general" && (
                <div className="flex shrink-0 items-center gap-2">
                  <div
                    role="tablist"
                    aria-label={tm.viewSummary}
                    className="inline-flex h-10 items-center rounded-lg border border-gray-200 bg-gray-50 p-1 dark:border-slate-700 dark:bg-slate-800"
                  >
                    {(
                      [
                        ["list", List, tm.viewList],
                        ["summary", ScrollText, tm.viewSummary],
                      ] as const
                    ).map(([key, Icon, label]) => (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={view === key}
                        onClick={() => selectView(key)}
                        className={`inline-flex h-full items-center gap-1.5 rounded-md px-3 text-sm font-medium transition ${
                          view === key
                            ? "bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-300"
                            : "text-gray-500 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200"
                        }`}
                      >
                        <Icon size={15} />
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateModal()}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  >
                    <Plus size={16} />
                    {t.newFee}
                  </button>
                </div>
              )}
            </div>
            {activeTab === "exam" ? (
              <ExamFeeTable />
            ) : view === "summary" ? (
              <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:p-4">
                <FeeSummaryView
                  rows={structures}
                  loading={structuresLoading}
                  sessions={sessions}
                  divisionClasses={divisionClasses}
                  classesLoading={divisionClassesLoading}
                  categories={categories}
                />
              </div>
            ) : (
              <>
                <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900 sm:p-4">
                  <div className="mb-4">
                    <div className="flex items-center gap-2">
                      <Layers size={16} className="shrink-0 text-gray-400 dark:text-slate-500" />
                      <h2 className="text-sm font-semibold text-gray-700 dark:text-slate-300">
                        {t.byDivisionTitle}
                      </h2>
                      <button
                        type="button"
                        onClick={() => openCopy(null)}
                        className="ms-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 transition hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Copy size={13} />
                        {tm.copyFees}
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">{t.overrideRule}</p>
                  </div>
                  {!structuresLoading && (
                    <div className="-mx-3 mb-4 overflow-x-auto px-3 sm:mx-0 sm:px-0">
                      <div className="flex w-max gap-1.5 sm:w-auto sm:flex-wrap">
                        {[
                          { key: "all", label: t.allDivisions, count: structures.length },
                          ...groupedStructures.map((g) => ({
                            key: g.key,
                            label: g.key === "generic" ? t.general : g.label,
                            count: g.count,
                          })),
                        ].map((tab) => {
                          const active = activeDivisionTab === tab.key;
                          return (
                            <button
                              key={tab.key}
                              type="button"
                              onClick={() => setActiveDivisionTab(tab.key)}
                              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                                active
                                  ? "border-blue-600 bg-blue-600 text-white"
                                  : "border-gray-200 bg-white text-gray-700 hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-800 dark:hover:bg-blue-950/30"
                              }`}
                            >
                              {tab.label}
                              <span
                                className={`rounded-full px-1.5 text-[10px] ${
                                  active
                                    ? "bg-white/20 text-white"
                                    : tab.count === 0
                                      ? "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
                                      : "bg-gray-100 text-gray-500 dark:bg-slate-800 dark:text-slate-400"
                                }`}
                              >
                                {localizeCount(tab.count)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {structuresLoading ? (
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {Array.from({ length: 3 }).map((_, groupIdx) => (
                        <div key={groupIdx} className="rounded-xl border border-gray-200 p-3 dark:border-slate-700">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <SkeletonText width="w-24" />
                            <Skeleton className="h-4 w-8 rounded-full" />
                          </div>
                          <div className="flex flex-col gap-1.5">
                            {Array.from({ length: 3 }).map((_, itemIdx) => (
                              <div
                                key={itemIdx}
                                className="flex items-center gap-2 rounded-lg border border-gray-100 px-2.5 py-2 dark:border-slate-800"
                              >
                                <div className="min-w-0 flex-1 space-y-1.5">
                                  <SkeletonText width="w-2/3" />
                                  <div className="flex gap-1">
                                    <Skeleton className="h-3.5 w-14 rounded" />
                                    <Skeleton className="h-3.5 w-10 rounded" />
                                  </div>
                                </div>
                                <Skeleton className="h-5 w-8 rounded-full" />
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {visibleGroups.map((division) => (
                        <section
                          key={division.key}
                          className="overflow-hidden rounded-xl border border-gray-200 dark:border-slate-700"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-3 py-2.5 dark:border-slate-700 dark:bg-slate-800/60">
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className={`h-4 w-1 shrink-0 rounded-full ${
                                  division.key === "generic" ? "bg-emerald-500" : "bg-blue-500"
                                }`}
                              />
                              <h3 className="truncate text-sm font-bold text-gray-800 dark:text-slate-100">
                                {division.label}
                              </h3>
                              <span className="shrink-0 text-xs text-gray-500 dark:text-slate-400">
                                {t.feeCount(localizeCount(division.count))}
                                {division.key !== "generic" && division.classGroups.length > 0
                                  ? t.classCount(localizeCount(division.classGroups.length))
                                  : ""}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => openCreateModal(division.divisionId)}
                              className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-600 transition hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                            >
                              <Plus size={14} />
                              {t.addFee}
                            </button>
                          </div>
                          {division.classGroups.length === 0 ? (
                            <div className="px-3 py-5 text-center text-xs text-gray-400 dark:text-slate-500">
                              {division.key === "generic" ? t.emptyGeneric : t.emptyDivision}
                            </div>
                          ) : (
                            <div className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3">
                              {division.classGroups.map((group) => (
                                <div
                                  key={group.key}
                                  className="rounded-xl border border-gray-200 p-3 dark:border-slate-700"
                                >
                                  <div className="mb-2 flex items-center justify-between gap-2">
                                    <h4 className="truncate text-sm font-semibold text-gray-800 dark:text-slate-200">
                                      {group.label}
                                    </h4>
                                    <span className="flex shrink-0 items-center gap-1">
                                      {group.key !== "generic-items" && division.divisionId != null && (
                                        <button
                                          type="button"
                                          title={t.addFeeForClass(group.label)}
                                          aria-label={t.addFeeForClass(group.label)}
                                          onClick={() => openCreateModal(division.divisionId, Number(group.key))}
                                          className="rounded-md p-1 text-gray-400 transition hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950/40"
                                        >
                                          <Plus size={14} />
                                        </button>
                                      )}
                                      {group.key !== "generic-items" && group.items.length > 0 && (
                                        <button
                                          type="button"
                                          title={tm.copyClassFees(group.label)}
                                          aria-label={tm.copyClassFees(group.label)}
                                          onClick={() => openCopy(Number(group.key))}
                                          className="rounded-md p-1 text-gray-400 transition hover:bg-gray-100 hover:text-blue-600 dark:hover:bg-slate-800"
                                        >
                                          <Copy size={13} />
                                        </button>
                                      )}
                                      {group.items.length > 0 && (
                                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-500 dark:bg-slate-800 dark:text-slate-400">
                                          {t.count(localizeCount(group.items.length))}
                                        </span>
                                      )}
                                    </span>
                                  </div>
                                  <div className="flex flex-col gap-1.5">
                                    {group.items.map((row) => (
                                      <div
                                        key={row.id}
                                        className="flex items-center gap-1 rounded-lg border border-gray-100 px-2.5 py-2 text-sm transition hover:border-blue-200 dark:border-slate-800 dark:hover:border-blue-800"
                                      >
                                        <div className="min-w-0 flex-1">
                                          <div className="truncate font-medium text-gray-800 dark:text-slate-200">
                                            {row.name}{" "}
                                            {Number(row.amount) > 0 ? (
                                              <span className="font-normal text-gray-500 dark:text-slate-400">
                                                ৳{formatNumber(row.amount, lang)}
                                              </span>
                                            ) : (
                                              <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 align-middle text-[10px] font-normal text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                                <Ban size={10} />
                                                {tm.exempt}
                                              </span>
                                            )}
                                          </div>
                                          <div className="mt-1 flex flex-wrap gap-1">
                                            {row.feeType && (
                                              <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-400">
                                                {row.feeType}
                                              </span>
                                            )}
                                            {row.exam && (
                                              <span
                                                title={t.examLinkedHint}
                                                className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-medium text-purple-700 dark:bg-purple-950/40 dark:text-purple-400"
                                              >
                                                {row.exam.name} ({row.exam.year})
                                              </span>
                                            )}
                                            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-600 dark:bg-slate-800 dark:text-slate-400">
                                              {FREQUENCY_LABELS[row.frequency]}
                                            </span>
                                            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-500 dark:bg-slate-800 dark:text-slate-400">
                                              {row.academicYear}
                                            </span>
                                            {!row.isActive && (
                                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                                                {c.inactive}
                                              </span>
                                            )}
                                            {row.isActive &&
                                              (() => {
                                                const key = overrideKey(row, row.sessionId);
                                                if (row.classId != null) {
                                                  const general = overrideInfo.generalByKey.get(key);
                                                  return general ? (
                                                    <span
                                                      title={t.replacesGeneralHint(formatNumber(general.amount, lang))}
                                                      className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                                                    >
                                                      {t.replacesGeneral}
                                                    </span>
                                                  ) : null;
                                                }
                                                const specific = overrideInfo.specificByKey.get(key) ?? [];
                                                return specific.length ? (
                                                  <span
                                                    title={t.overriddenInHint(specific.map(classNameOf).join(", "))}
                                                    className="cursor-help rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                                                  >
                                                    {t.overriddenIn(localizeCount(specific.length))}
                                                  </span>
                                                ) : null;
                                              })()}
                                          </div>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-1">
                                          <ToggleSwitch
                                            checked={row.isActive}
                                            onChange={() => handleToggleStructureActive(row)}
                                            size="sm"
                                            title={
                                              row.isActive
                                                ? t.toggleOffHint
                                                : t.turnOn
                                            }
                                          />
                                          <button
                                            type="button"
                                            title={c.edit}
                                            onClick={() => openEditModal(row)}
                                            className="rounded-md p-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                                          >
                                            <Pencil size={14} />
                                          </button>
                                          <button
                                            type="button"
                                            title={c.delete}
                                            onClick={() => handleDeleteStructure(row)}
                                            className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                                          >
                                            <Trash2 size={14} />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                  {group.items.length === 0 && (
                                    <p className="text-xs text-gray-400 dark:text-slate-500">{t.onlyGeneral}</p>
                                  )}
                                  {group.inherited.length > 0 && (
                                    <div className={group.items.length > 0 ? "mt-2.5 border-t border-dashed border-gray-200 pt-2 dark:border-slate-700" : "mt-2"}>
                                      <div
                                        title={t.inheritedHint}
                                        className="mb-1.5 flex cursor-help items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
                                      >
                                        <Layers size={12} />
                                        {t.inheritedTitle(localizeCount(group.inherited.length))}
                                      </div>
                                      <div className="flex flex-col gap-1">
                                        {group.inherited.map((g) => (
                                          <div
                                            key={g.id}
                                            className="flex items-center gap-2 rounded-md border border-dashed border-emerald-200 bg-emerald-50/40 px-2.5 py-1.5 text-xs dark:border-emerald-900/50 dark:bg-emerald-950/10"
                                          >
                                            <span className="min-w-0 flex-1 truncate text-gray-700 dark:text-slate-300">
                                              <span className="font-medium">{g.name}</span>{" "}
                                              <span className="text-gray-500 dark:text-slate-400">৳{formatNumber(g.amount, lang)}</span>
                                              <span className="text-gray-400 dark:text-slate-500">
                                                {" "}· {FREQUENCY_LABELS[g.frequency]} · {g.academicYear}
                                              </span>
                                            </span>
                                            <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                                              {t.inheritedTag}
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </section>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Create fee structure modal */}
      <Modal
        open={createOpen}
        title={t.createTitle}
        onClose={() => !saving && setCreateOpen(false)}
        maxWidthClassName="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!saving && isCreateFormValid) handleCreateStructure();
          }}
        >
          <div className="space-y-5">
            <section>
              <h3 className={SECTION_TITLE}>{t.scopeSection}</h3>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3">
                <div>
                  <label className={FIELD_LABEL}>{t.division}</label>
                  <select
                    value={division}
                    onChange={(event) => {
                      const value = event.target.value;
                      setDivision(value);
                      loadClasses(value);
                    }}
                    className={FIELD_INPUT}
                  >
                    <option value="">{t.generalAllDivisions}</option>
                    {divisions.map((d) => (
                      <option key={d.division_id} value={d.division_id}>
                        {d.division_name_bn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={FIELD_LABEL}>{t.classLabel}</label>
                  <select
                    value={classId}
                    onChange={(event) => setClassId(event.target.value)}
                    disabled={!division || classLoading}
                    className={FIELD_INPUT}
                  >
                    <option value="">{classLoading ? c.loading : t.generalAllClasses}</option>
                    {classes.map((cl) => (
                      <option key={cl.class_id} value={cl.class_id}>
                        {cl.class_name_bn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={FIELD_LABEL}>
                    {t.session} <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={structureForm.session_id}
                    onChange={(e) => setStructureForm((p) => ({ ...p, session_id: e.target.value }))}
                    className={FIELD_INPUT}
                  >
                    <option value="">{t.selectSession}</option>
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {s.isActive ? t.activeSuffix : s.isAdmissionOpen ? t.admissionSuffix : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            <section>
              <h3 className={SECTION_TITLE}>{t.feeSection}</h3>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3">
                <div>
                  <label className={FIELD_LABEL}>
                    {t.feeType} <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={structureForm.fee_type}
                    onChange={(e) => setStructureForm((p) => ({ ...p, fee_type: e.target.value as FeeType }))}
                    className={FIELD_INPUT}
                  >
                    <option value="">{c.select}</option>
                    {categories
                      .filter((cat) => cat.isActive && cat.name !== EXAM_FEE_TYPE_NAME)
                      .map((cat) => (
                        <option key={cat.id} value={cat.name}>
                          {cat.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className={FIELD_LABEL}>{t.frequencyLabel}</label>
                  <select
                    value={structureForm.frequency}
                    onChange={(e) => setStructureForm((p) => ({ ...p, frequency: e.target.value as FeeFrequency }))}
                    className={FIELD_INPUT}
                  >
                    {FREQUENCIES.map((f) => (
                      <option key={f} value={f}>
                        {FREQUENCY_LABELS[f]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={FIELD_LABEL}>
                    {t.amountTaka} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={t.amount}
                    value={createExempt && createReplacesGeneral ? "" : structureForm.amount}
                    disabled={createExempt && !!createReplacesGeneral}
                    onChange={(e) => setStructureForm((p) => ({ ...p, amount: normalizeBanglaDigits(e.target.value) }))}
                    className={FIELD_INPUT}
                  />
                </div>
              </div>
              {createReplacesGeneral && !duplicateOfCreate && (
                <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-lg border border-gray-200 px-3 py-2.5 text-sm text-gray-800 dark:border-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={createExempt}
                    onChange={(e) => setCreateExempt(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 text-blue-600"
                  />
                  <span>
                    {tm.exemptOption}
                    <span className="block text-xs text-gray-500 dark:text-slate-400">
                      {tm.exemptOptionHint(formatNumber(createReplacesGeneral.amount, lang))}
                    </span>
                  </span>
                </label>
              )}
            </section>

            <div className="flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2.5 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200">
              <Info size={15} className="mt-px shrink-0" />
              <div className="space-y-0.5">
                <p>
                  <span className="font-semibold">{t.appliesTo}</span> {createScopeLabel}
                </p>
                {createReplacesGeneral && !duplicateOfCreate && (
                  <p>{t.willReplaceGeneral(formatNumber(createReplacesGeneral.amount, lang))}</p>
                )}
                {createKeepsSpecific.length > 0 && !duplicateOfCreate && (
                  <p>{t.willKeepSpecific(createKeepsSpecific.map(classNameOf).join(", "))}</p>
                )}
                <p className="text-blue-700/80 dark:text-blue-300/80">{t.autoInvoiceNote}</p>
              </div>
            </div>

            {createReplacesGeneral && !duplicateOfCreate && (
              <InvoiceSyncFields
                value={createSync}
                onChange={setCreateSync}
                session={sessions.find((s) => String(s.id) === structureForm.session_id)}
                monthly={structureForm.frequency === "MONTHLY"}
                removing={createExempt}
                count={createSyncCount}
              />
            )}

            {duplicateOfCreate && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                <span>
                  {t.duplicateExists(formatNumber(duplicateOfCreate.amount, lang))}
                  {!duplicateOfCreate.isActive && ` ${t.duplicateInactive}`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    openEditModal(duplicateOfCreate);
                  }}
                  className="shrink-0 rounded-md border border-amber-300 bg-white px-2.5 py-1 font-medium text-amber-800 transition hover:bg-amber-100 dark:border-amber-800 dark:bg-transparent dark:text-amber-200 dark:hover:bg-amber-900/40"
                >
                  {t.editExisting}
                </button>
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              disabled={saving}
              className="h-10 rounded-lg border border-gray-300 px-5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {c.cancel}
            </button>
            <button
              type="submit"
              disabled={saving || !isCreateFormValid}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:min-w-[140px]"
            >
              {!saving && <Plus size={16} />}
              {saving ? t.creating : c.create}
            </button>
          </div>
        </form>
      </Modal>

      <CopyClassFeesModal
        open={copyOpen}
        onClose={() => setCopyOpen(false)}
        onDone={loadStructures}
        sessions={sessions}
        divisionClasses={divisionClasses}
        rows={structures}
        initialSourceClassId={copySource}
      />

      {/* Edit fee structure modal */}
      <Modal
        open={!!editTarget}
        title={t.editTitle(editTarget?.name || "")}
        onClose={() => !editSaving && setEditTarget(null)}
      >
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
          <div>
            <label className={FIELD_LABEL}>
              {t.feeType} <span className="text-rose-500">*</span>
            </label>
            <select
              value={editForm.fee_type}
              onChange={(e) => setEditForm((p) => ({ ...p, fee_type: e.target.value as FeeType }))}
              className={FIELD_INPUT}
            >
              <option value="">{c.select}</option>
              {categories
                .filter((c) => (c.isActive || c.name === editForm.fee_type) && c.name !== EXAM_FEE_TYPE_NAME)
                .map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className={FIELD_LABEL}>{t.frequencyLabel}</label>
            <select
              value={editForm.frequency}
              onChange={(e) => setEditForm((p) => ({ ...p, frequency: e.target.value as FeeFrequency }))}
              className={FIELD_INPUT}
            >
              {FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {FREQUENCY_LABELS[f]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={FIELD_LABEL}>{t.amountTaka} <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={editIsExempt ? "" : editForm.amount}
              disabled={editIsExempt}
              onChange={(e) => setEditForm((p) => ({ ...p, amount: normalizeBanglaDigits(e.target.value) }))}
              className={FIELD_INPUT}
            />
          </div>
          <div>
            <label className={FIELD_LABEL}>{t.session} <span className="text-rose-500">*</span>
            </label>
            <select
              value={editForm.session_id}
              onChange={(e) => setEditForm((p) => ({ ...p, session_id: e.target.value }))}
              className={FIELD_INPUT}
            >
              <option value="">{t.selectSession}</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.isActive ? t.activeSuffix : s.isAdmissionOpen ? t.admissionSuffix : ""}
                </option>
              ))}
            </select>
          </div>
        </div>
        {editGeneral && (
          <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-lg border border-gray-200 px-3 py-2.5 text-sm text-gray-800 dark:border-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={editExempt}
              onChange={(e) => setEditExempt(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 text-blue-600"
            />
            <span>
              {tm.exemptOption}
              <span className="block text-xs text-gray-500 dark:text-slate-400">
                {tm.exemptOptionHint(formatNumber(editGeneral.amount, lang))}
              </span>
            </span>
          </label>
        )}
        {editTarget && (
        <div className="mt-4">
          <InvoiceSyncFields
            value={editSync}
            onChange={setEditSync}
            session={sessions.find((s) => String(s.id) === editForm.session_id)}
            monthly={editForm.frequency === "MONTHLY"}
            removing={editIsExempt}
            count={editSyncCount}
          />
        </div>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => setEditTarget(null)}
            className="h-10 rounded-lg border border-gray-300 px-5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {c.cancel}
          </button>
          <button
            type="button"
            disabled={editSaving || !isEditFormValid}
            onClick={handleUpdateStructure}
            className="h-10 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:min-w-[120px]"
          >
            {editSaving ? c.saving : c.save}
          </button>
        </div>
      </Modal>
    </div>
  );
};

export default FeeStructurePage;
