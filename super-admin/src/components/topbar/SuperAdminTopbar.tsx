import { useAdminAuthStore } from "../../store/adminAuthStore";
import ThemeToggle from "@madrasha/shared-ui/src/components/ui/ThemeToggle";
import PageNavBar from "@madrasha/shared-ui/src/navigation/PageNavBar";
import { useText } from "@madrasha/shared-ui/src/i18n";
import { shellText } from "../sidebar/shell.text";
import { initialsOf } from "../sidebar/SuperAdminSidebar";
import { useSuperAdminBreadcrumbs } from "../sidebar/useSuperAdminBreadcrumbs";
import { Menu, Search } from "lucide-react";

type SuperAdminTopbarProps = {
  openSidebar: () => void;
  openSearch: () => void;
};

const iconBtn =
  "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white";

export default function SuperAdminTopbar({ openSidebar, openSearch }: SuperAdminTopbarProps) {
  const admin = useAdminAuthStore((s) => s.admin);
  const breadcrumbs = useSuperAdminBreadcrumbs();
  const t = useText(shellText);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b border-slate-200/70 bg-white/80 px-3 backdrop-blur-xl supports-[backdrop-filter]:bg-white/70 dark:border-slate-800/80 dark:bg-slate-950/70 md:px-6">
      <button type="button" onClick={openSidebar} aria-label={t.openMenu} className={`${iconBtn} md:hidden`}>
        <Menu size={21} aria-hidden="true" />
      </button>

      <div className="min-w-0 flex-1 [&_nav]:mb-0 [&_nav]:text-sm">
        <PageNavBar breadcrumbs={breadcrumbs} />
      </div>

      <button
        type="button"
        onClick={openSearch}
        aria-label={t.searchPlaceholder}
        className="hidden h-10 w-64 items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 px-3 text-sm text-slate-400 transition hover:border-slate-300 hover:bg-white hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700 dark:hover:text-slate-300 lg:flex"
      >
        <Search size={16} aria-hidden="true" />
        <span className="flex-1 truncate text-start">{t.searchPlaceholder}</span>
        <kbd className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">Ctrl K</kbd>
      </button>
      <button type="button" onClick={openSearch} aria-label={t.searchPlaceholder} className={`${iconBtn} lg:hidden`}>
        <Search size={19} aria-hidden="true" />
      </button>

      <ThemeToggle />

      <div className="ms-1 hidden items-center gap-2.5 border-s border-slate-200 ps-3 dark:border-slate-800 sm:flex">
        <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-teal-400 to-emerald-600 text-sm font-semibold text-white shadow-sm shadow-teal-600/30">
          {initialsOf(admin?.name)}
        </span>
        <div className="hidden min-w-0 leading-tight xl:block">
          <p className="max-w-40 truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{admin?.name || t.superAdmin}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.superAdmin}</p>
        </div>
      </div>
    </header>
  );
}
