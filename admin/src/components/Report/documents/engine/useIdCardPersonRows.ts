import { useMemo } from "react";
import {
  ID_CARD_LABELS,
  type IdCardPersonType,
} from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/idCardDesigns";

const text = (value: unknown) => (value === null || value === undefined || value === "" ? " " : String(value));

/**
 * আইডি কার্ডের row-কে ডিজাইনের টোকেনে সাজায় - একই ডিজাইন শিক্ষার্থী/শিক্ষক/স্টাফ সবার জন্য:
 *   - সব row-তে লেবেল টোকেন (l_class, l_roll, l_roll_no, l_reg, l_role) - person_type অনুযায়ী।
 *   - শিক্ষক/স্টাফ (backend person_type = TEACHER/STAFF): student_name = নাম, class_name = পদবি,
 *     roll = বিভাগ (শিক্ষকের বিভাগ, না থাকলে ডিপার্টমেন্ট), guardian_phone = নিজের মোবাইল,
 *     academic_year = চলতি বছর (কার্ডের মেয়াদ বোঝাতে)।
 */
export const useIdCardPersonRows = (rows: Record<string, any>[]) =>
  useMemo(
    () =>
      rows.map((row) => {
        const type: IdCardPersonType = row.person_type === "TEACHER" || row.person_type === "STAFF" ? row.person_type : "STUDENT";
        if (type === "STUDENT") return { ...ID_CARD_LABELS.STUDENT, ...row };
        return {
          ...row,
          ...ID_CARD_LABELS[type],
          student_name: text(row.name),
          class_name: text(row.designation),
          roll: text(row.division_name || row.department),
          father_name: text(row.father_name),
          guardian_phone: text(row.phone),
          academic_year: text(row.academic_year || new Date().getFullYear()),
        };
      }),
    [rows],
  );
