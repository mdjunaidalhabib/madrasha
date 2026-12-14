import { ReportMenuItem } from "../../../src/features/reports/types";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { reportUiText } from "./reportUi.text";
import { FileText } from "lucide-react";
import ResponsiveSettingsMenu from "../settings/ResponsiveSettingsMenu";

type ReportSidebarProps = {
  reports: ReportMenuItem[];
  activeKey: string;
  onChange: (key: string) => void;
};

type ReportSection = {
  title?: string;
  items: ReportMenuItem[];
};

const ReportSidebar = ({ reports, activeKey, onChange }: ReportSidebarProps) => {
  const ui = useText(reportUiText);
  const sections = reports.reduce<ReportSection[]>((acc, item) => {
    const title = item.groupTitle;
    const current = acc.find((section) => section.title === title);
    if (current) current.items.push(item);
    else acc.push({ title, items: [item] });
    return acc;
  }, []);

  return (
    // সেটিংসের মতো: মোবাইলে উপরে একটি dropdown (বাছা রিপোর্টের নাম), খুললে পুরো তালিকা; ডেস্কটপে আগের মতো পাশের মেনু।
    <ResponsiveSettingsMenu
      title={ui.reportsHeading}
      activeLabel={reports.find((item) => item.key === activeKey)?.title || ui.reportsHeading}
      activeIcon={FileText}
    >
      <div className="space-y-2">
        {sections.map((section, sectionIndex) => (
          <div key={section.title || `general-${sectionIndex}`}>
            {section.title && (
              <div className="mb-1 mt-2 border-y border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[15px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {section.title}
              </div>
            )}

            <div className="space-y-1">
              {section.items.map((item) => {
                const active = item.key === activeKey;

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onChange(item.key)}
                    className={`flex w-full items-center justify-between rounded-md border px-2.5 py-2 text-start text-base transition ${
                      section.title ? "ps-4" : ""
                    } ${
                      active
                        ? "border-blue-700 bg-blue-50 text-blue-900 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300"
                        : "border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span className="truncate font-medium">{item.title}</span>
                    <span className={`inline-block rtl:rotate-180 ${active ? "text-blue-700 dark:text-blue-400" : "text-slate-300 dark:text-slate-600"}`}>›</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </ResponsiveSettingsMenu>
  );
};

export default ReportSidebar;
