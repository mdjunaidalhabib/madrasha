import { useEffect, useState } from "react";
import { logger } from "@madrasha/shared-ui/src/utils/logger";

export interface ClassGroupDivision {
  division_id: number;
  division_name_bn: string;
}

export interface ClassGroupItem {
  class_id: number;
  class_name_bn: string;
}

export interface ClassGroup {
  division: ClassGroupDivision;
  classes: ClassGroupItem[];
}

type LoadData = (path: string, options?: { signal: AbortSignal }) => Promise<any>;

const extractList = (res: any) => {
  const data = res?.data?.data || res?.data?.result || res?.data || [];
  return Array.isArray(data) ? data : [];
};

/**
 * প্রতিষ্ঠানের সব বিভাগের শ্রেণি, বিভাগ-ভিত্তিক গ্রুপ করে।
 *
 * "পূর্বের শ্রেণি" বিভাগে আটকানো নয় — নতুন বিভাগের প্রথম শ্রেণিতে ভর্তি
 * হলে আগের শ্রেণিটা অন্য বিভাগের হয় (যেমন হিফজে ভর্তি, আগে নূরানীর শেষ
 * শ্রেণি)। `divisions` না দিলে `/madrasa-divisions` থেকে নিজেই আনে।
 */
export function useAllClassGroups(loadData: LoadData, divisions?: ClassGroupDivision[]) {
  const [ownDivisions, setOwnDivisions] = useState<ClassGroupDivision[]>([]);
  const [groups, setGroups] = useState<ClassGroup[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (divisions) return;
    let alive = true;
    loadData("/madrasa-divisions")
      .then((res) => {
        if (!alive) return;
        const rows = extractList(res);
        setOwnDivisions(rows);
        if (!rows.length) setLoading(false);
      })
      .catch((err) => {
        logger.error("Division load error:", err);
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [divisions, loadData]);

  const list = divisions ?? ownDivisions;

  useEffect(() => {
    if (!list.length) {
      setGroups([]);
      // নিজে আনার সময় তালিকা আসা পর্যন্ত loading থাকে (উপরের effect বন্ধ করে)।
      if (divisions) setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    Promise.all(
      list.map(async (division) => {
        try {
          const res = await loadData(`/madrasa-classes?division_id=${division.division_id}`, {
            signal: controller.signal,
          });
          return { division, classes: extractList(res) as ClassGroupItem[] };
        } catch (err: any) {
          if (err?.name !== "CanceledError") logger.error("Class load error:", err);
          return { division, classes: [] as ClassGroupItem[] };
        }
      }),
    ).then((result) => {
      if (controller.signal.aborted) return;
      setGroups(result.filter((g) => g.classes.length));
      setLoading(false);
    });
    return () => controller.abort();
  }, [list, loadData]);

  const findClassName = (id: unknown): string | undefined => {
    if (id == null || id === "") return undefined;
    for (const g of groups) {
      const hit = g.classes.find((cls) => String(cls.class_id) === String(id));
      if (hit) return hit.class_name_bn;
    }
    return undefined;
  };

  return { groups, loading, findClassName };
}

/**
 * "পূর্বের বিভাগ" ফিল্ড - শুধু UI-তে থাকে, সেভ হয় না (শ্রেণি থেকেই বিভাগ বোঝা যায়)।
 * বর্তমান বিভাগ/শ্রেণির মতোই: আগে বিভাগ বাছাই, তারপর সেই বিভাগের শ্রেণি।
 * শুরুতে খালি; শুধু সেভ করা পূর্বের শ্রেণি থাকলে তার বিভাগ নিজে বসে।
 * ফেরত দেয় সেই বিভাগের শ্রেণি তালিকাও।
 */
export function usePreviousDivision(groups: ClassGroup[], previousClassId: unknown) {
  const [choice, setChoice] = useState<string | null>(null);

  const ofPreviousClass =
    previousClassId != null && previousClassId !== ""
      ? groups.find((g) => g.classes.some((cls) => String(cls.class_id) === String(previousClassId)))
      : undefined;

  const effective =
    choice ?? (ofPreviousClass ? String(ofPreviousClass.division.division_id) : "");
  const classes = groups.find((g) => String(g.division.division_id) === effective)?.classes ?? [];

  return { divisionId: effective, setDivisionId: setChoice, classes };
}
