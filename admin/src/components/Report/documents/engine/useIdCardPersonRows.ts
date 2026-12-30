import { useMemo } from "react";
import {
  ID_CARD_LABELS,
  type IdCardPersonType,
} from "@madrasha/shared-ui/src/components/DocumentDesigner/builtin/idCardDesigns";

const text = (value: unknown) => (value === null || value === undefined || value === "" ? " " : String(value));

/** রক্তের গ্রুপের সারি - মান না থাকলে লেবেলও ফাঁকা (শিক্ষক/স্টাফ/দাতার row-তে এই তথ্য নেই)। */
const bloodTokens = (row: Record<string, any>) => {
  const group = String(row.blood_group ?? "").trim();
  return { blood_label: group ? "রক্তের গ্রুপ" : " ", blood_value: group ? `: ${group}` : " " };
};

const personTypeOf = (row: Record<string, any>): IdCardPersonType =>
  row.person_type === "TEACHER" || row.person_type === "STAFF" || row.person_type === "DONOR" ? row.person_type : "STUDENT";

/** দাতা সদস্যের row (backend /reports/donor/id-cards) - কার্ডে হাজিরা QR থাকে না। */
export const isDonorIdCardRow = (row: Record<string, any>) => row?.person_type === "DONOR";

/**
 * আইডি কার্ডের row-কে ডিজাইনের টোকেনে সাজায় - একই ডিজাইন শিক্ষার্থী/শিক্ষক/স্টাফ/দাতা সদস্য সবার জন্য:
 *   - সব row-তে লেবেল টোকেন (l_class, l_roll, l_roll_no, l_reg, l_role) - person_type অনুযায়ী।
 *   - শিক্ষক/স্টাফ (backend person_type = TEACHER/STAFF): student_name = নাম, class_name = পদবি,
 *     roll = বিভাগ (শিক্ষকের বিভাগ, না থাকলে ডিপার্টমেন্ট), guardian_phone = নিজের মোবাইল,
 *     academic_year = চলতি বছর (কার্ডের মেয়াদ বোঝাতে)।
 *   - দাতা সদস্য (person_type = DONOR): student_name = নাম, class_name = সদস্যের ধরণ, roll = এলাকা,
 *     registration_no = সদস্য নং, guardian_phone = মোবাইল, academic_year = চলতি বছর (মেয়াদ);
 *     যোগদানের বছর join_year টোকেনে।
 */
export const useIdCardPersonRows = (rows: Record<string, any>[]) =>
  useMemo(
    () =>
      rows.map((row) => {
        const type = personTypeOf(row);
        if (type === "STUDENT") return { ...ID_CARD_LABELS.STUDENT, ...bloodTokens(row), ...row };
        if (type === "DONOR") {
          return {
            ...row,
            ...ID_CARD_LABELS.DONOR,
            ...bloodTokens({}),
            student_name: text(row.name),
            class_name: text(row.type_name),
            roll: text(row.area_name),
            registration_no: text(row.member_no ?? row.registration_no),
            father_name: text(row.father_name),
            guardian_phone: text(row.phone),
            join_year: text(row.join_year),
            academic_year: text(row.academic_year || new Date().getFullYear()),
          };
        }
        return {
          ...row,
          ...ID_CARD_LABELS[type],
          ...bloodTokens({}),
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
