import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Settings2 } from "lucide-react";
import FilterSelect from "../../common/FilterSelect";
import { useNoticeBoardReportStore, type NoticePadDesign } from "../../../store/noticeBoardReportStore";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { reportUiText } from "../reportUi.text";

type NoticeBoardPickerProps = {
  selectClassName: string;
  iconClassName: string;
};

/** "নোটিশ বোর্ড" রিপোর্টের উপরের ফিল্টার বারে বসা নোটিশ-বাছাই ড্রপডাউন ও ম্যানেজ লিংক। */
const NoticeBoardPicker = ({ selectClassName, iconClassName }: NoticeBoardPickerProps) => {
  const notices = useNoticeBoardReportStore((s) => s.notices);
  const selectedId = useNoticeBoardReportStore((s) => s.selectedId);
  const setSelectedId = useNoticeBoardReportStore((s) => s.setSelectedId);
  const load = useNoticeBoardReportStore((s) => s.load);
  const padDesign = useNoticeBoardReportStore((s) => s.padDesign);
  const setPadDesign = useNoticeBoardReportStore((s) => s.setPadDesign);
  const ui = useText(reportUiText);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <FilterSelect
        value={selectedId ?? ""}
        onChange={(value) => setSelectedId(value ? Number(value) : null)}
        disabled={!notices?.length}
        wrapperClassName="min-w-[180px] flex-1 sm:w-auto sm:flex-none"
        selectClassName={selectClassName}
        iconClassName={iconClassName}
      >
        {notices === null && <option value="">{ui.loading}</option>}
        {notices?.length === 0 && <option value="">{ui.noNotices}</option>}
        {notices?.map((n) => (
          <option key={n.id} value={n.id}>
            {n.title}
          </option>
        ))}
      </FilterSelect>
      {/* প্যাড ডিজাইন: সাধারণ নোটিশ, বা দুইটা মাদরাসা প্যাডের একটি (NoticePadFrame) */}
      <FilterSelect
        value={padDesign}
        onChange={(value) => setPadDesign(value as NoticePadDesign)}
        wrapperClassName="min-w-[180px] flex-1 sm:w-auto sm:flex-none"
        selectClassName={selectClassName}
        iconClassName={iconClassName}
      >
        <option value="plain">{ui.padPlain}</option>
        <optgroup label={ui.padReadyDesigns}>
          <option value="pad-classic">{ui.padClassic}</option>
          <option value="pad-banner">{ui.padBanner}</option>
        </optgroup>
      </FilterSelect>
      <Link
        to="/talimat/settings/notices"
        className="flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-blue-200 bg-blue-50 px-2 text-[13px] font-semibold text-blue-700 transition hover:bg-blue-100 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-400 dark:hover:bg-blue-950/50"
      >
        <Settings2 className="h-3 w-3" />
        {ui.manageNotices}
      </Link>
    </>
  );
};

export default NoticeBoardPicker;
