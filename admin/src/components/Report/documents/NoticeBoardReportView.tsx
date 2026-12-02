import { useContext } from "react";
import { useReportText } from "../useReportText";
import { Link } from "react-router-dom";
import NoticePadFrame, { getNoticePadInsetsMm } from "./NoticePadFrame";
import { PageGeometryContext } from "../pagination/PageGeometryContext";
import LetterDocument from "./engine/LetterDocument";
import { LETTER_BODY_CLASS, LETTER_HEADING_CLASS, LetterDateLine, LetterSignatureFooter } from "./engine/letterParts";
import { useNoticeBoardReportStore } from "../../../store/noticeBoardReportStore";
import { usePrintText, useText } from "@madrasha/shared-ui/src/i18n";
import { reportUiText } from "../reportUi.text";
import { reportText } from "../report.text";

type NoticeBoardReportViewProps = {
  rows: Record<string, any>[];
};

/**
 * Renders inline in the "ডকুমেন্ট সমূহ" report module, same as
 * Sanad/Testimonial/AdmitCardRulesPage - the `rows` prop is ignored (see
 * printableConfig's "notice-board" -> "single" kind). Which saved notice
 * (backend/src/modules/notices) is on display is picked from the report's
 * top filter bar (NoticeBoardPicker in ReportFilterBar), which also loads the
 * list into noticeBoardReportStore; this component just shows the selection.
 * The page's usual print button (DataExportPrintActions in the toolbar) then
 * prints whichever one is selected, like any other document type here.
 *
 * ফিল্টার বারের "ডিজাইন" ড্রপডাউনে দুইটা মাদরাসা প্যাড (NoticePadFrame) বাছা যায় - তখন নাম/ঠিকানার
 * সাধারণ ব্র্যান্ড হেডার বন্ধ থাকে (PaginatedReportPreview), প্যাডই পুরো কাগজে হেডার/ফুটার/ওয়াটারমার্ক আঁকে।
 */
const NoticeBoardReportView = ({ rows: _rows }: NoticeBoardReportViewProps) => {
  const notices = useNoticeBoardReportStore((s) => s.notices);
  const selectedId = useNoticeBoardReportStore((s) => s.selectedId);
  const padDesign = useNoticeBoardReportStore((s) => s.padDesign);
  const ui = useText(reportUiText);
  const t = useReportText();
  const printT = usePrintText(reportText);
  const geometry = useContext(PageGeometryContext);

  const selected = notices?.find((n) => n.id === selectedId) || null;

  if (notices === null) {
    return <p className="py-10 text-center text-sm text-slate-400">{ui.loading}</p>;
  }

  if (notices.length === 0) {
    return (
      <div className="no-print py-10 text-center text-sm text-slate-500">
        {ui.noNoticeYet}{" "}
        <Link to="/talimat/settings/notices" className="font-semibold text-blue-700 underline">
          {ui.writeFirstNotice}
        </Link>
        {ui.sentenceEnd}
      </div>
    );
  }

  if (!selected) return null;

  if (padDesign === "plain") {
    return (
      <LetterDocument
        row={{}}
        heading={selected.title}
        headingClassName={LETTER_HEADING_CLASS}
        bodyClassName={LETTER_BODY_CLASS}
        template={selected.body}
        bare
        beforeHeading={
          <>
            {/* মাদরাসার নাম-ঠিকানার হেডারের নিচের দাগ - -mx-12 দিয়ে লেখার পাশের মার্জিন ছাড়িয়ে হেডারের পুরো প্রস্থে টানা। */}
            <div className="-mx-12 mb-3 border-b-2 border-black" />
            <LetterDateLine />
          </>
        }
        footer={<LetterSignatureFooter label={t.sign.headSeal} />}
      />
    );
  }

  // মাদরাসা প্যাড: ব্যাকগ্রাউন্ড (হেডার/ফুটার/ওয়াটারমার্ক) পুরো কাগজে আঁকা, লেখা তার উপর - হেডারের নিচ থেকে শুরু।
  const insets = getNoticePadInsetsMm(padDesign, geometry?.margins ?? { top: 0, bottom: 0 });

  return (
    <div className="relative">
      <NoticePadFrame design={padDesign} />
      <div className="relative z-[1]" style={{ paddingTop: `${insets.top}mm` }}>
        <LetterDocument
          row={{}}
          heading={selected.title}
          headingClassName={LETTER_HEADING_CLASS}
          bodyClassName={LETTER_BODY_CLASS}
          template={selected.body}
          bare
          beforeHeading={
            <div className="mb-4 flex items-end justify-between gap-6 text-sm font-semibold">
              <span>{printT.refLabel} ........................</span>
              <span>{printT.dateLabel} ........................</span>
            </div>
          }
          footer={<LetterSignatureFooter label={t.sign.headSeal} />}
        />
      </div>
    </div>
  );
};

export default NoticeBoardReportView;
