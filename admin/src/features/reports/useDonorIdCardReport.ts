import { useEffect, useMemo, useState } from "react";
import { usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import { useAuthStore } from "../../store/authStore";
import { hasPermission } from "../../utils/permissions";
import { donorMemberApi } from "../../services/donorMemberApi";
import { reportText } from "../../components/Report/report.text";
import { reportsText } from "./reports.text";
import type { ReportMenuItem } from "./types";

/** Report key of the দাতা সদস্য আইডি কার্ড (documents page ?key=...). */
export const DONOR_ID_CARD_REPORT_KEY = "donor-member-id-cards";

type Option = { value: string; label: string };

const hasModule = (modules: unknown[], key: string) =>
  modules.some((m: any) => (typeof m === "string" ? m === key : m?.key === key || m?.key_name === key));

/**
 * "দাতা সদস্য আইডি কার্ড" menu entry for the documents page - only when the
 * donor_member module is active and the user has donor_member.read. Same
 * ID-card engine as students/teachers (person_type DONOR, no attendance QR),
 * with ধরণ / এলাকা filters and ?members=101,102 (from the member page).
 * Returns [ui, print] entries (null when not available).
 */
export const useDonorIdCardReport = (): [ReportMenuItem | null, ReportMenuItem | null] => {
  const modules = useAuthStore((s) => s.modules);
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const enabled = hasModule(modules ?? [], "donor_member") && hasPermission(user, permissions, "donor_member.read");

  const [types, setTypes] = useState<Option[]>([]);
  const [areas, setAreas] = useState<Option[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    donorMemberApi
      .types()
      .then((rows) => alive && setTypes(rows.map((r) => ({ value: String(r.id), label: r.name }))))
      .catch(() => undefined);
    donorMemberApi
      .areas()
      .then((rows) => alive && setAreas(rows.filter((r) => r.id > 0).map((r) => ({ value: String(r.id), label: r.name }))))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [enabled]);

  const t = useText(reportsText);
  const col = useText(reportText).col;
  const pt = usePrintText(reportsText);
  const pcol = usePrintText(reportText).col;

  return useMemo(() => {
    if (!enabled) return [null, null];
    const build = (tx: typeof t, c: typeof col): ReportMenuItem => ({
      key: DONOR_ID_CARD_REPORT_KEY,
      ...tx.r[DONOR_ID_CARD_REPORT_KEY],
      endpoint: "/reports/donor/id-cards",
      printable: "id-card",
      documentType: "ID_CARD",
      idCardPerson: "DONOR",
      selectFilters: [
        { param: "typeId", allLabel: tx.donor.allTypes, options: types },
        { param: "areaId", allLabel: tx.donor.allAreas, options: areas },
      ],
      urlParams: ["members"],
      columns: [
        { header: tx.donor.memberNo, key: "member_no" },
        { header: c.name, key: "name" },
        { header: tx.donor.type, key: "type_name" },
        { header: tx.donor.area, key: "area_name" },
        { header: c.mobile, key: "phone" },
      ],
    });
    return [build(t, col), build(pt, pcol)];
  }, [enabled, types, areas, t, col, pt, pcol]);
};
