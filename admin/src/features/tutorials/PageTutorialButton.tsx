import { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { PlayCircle } from "lucide-react";
import { localizeDigits, useLang, useText } from "@madrasha/shared-ui/src/i18n";
import { matchTutorialPage } from "@madrasha/shared-ui/src/tutorials/tutorialCatalog";
import TutorialPlayerModal from "./TutorialPlayerModal";
import { tutorialsText } from "./tutorials.text";
import { useTutorialVideos, useWatchedTutorials } from "./useTutorialVideos";

/**
 * Breadcrumb লাইনের "ভিডিও গাইড" বাটন - বর্তমান পেজের সাথে যুক্ত ভিডিও থাকলেই
 * দেখায় (সুপার অ্যাডমিন ভিডিওতে যে পেজগুলো বাছাই করেছেন)।
 */
export default function PageTutorialButton() {
  const t = useText(tutorialsText);
  const lang = useLang();
  const { pathname } = useLocation();
  const { videos } = useTutorialVideos();
  const watched = useWatchedTutorials();
  const [currentId, setCurrentId] = useState<number | null>(null);

  const pageVideos = useMemo(() => {
    if (pathname.replace(/\/+$/, "") === "/tutorials") return [];
    const page = matchTutorialPage(pathname);
    return page ? videos.filter((video) => video.page_keys.includes(page.key)) : [];
  }, [pathname, videos]);

  if (!pageVideos.length) return null;
  const hasUnwatched = pageVideos.some((video) => !watched.has(video.id));

  return (
    <>
      <button
        type="button"
        onClick={() => setCurrentId(pageVideos[0].id)}
        title={t.pageGuideTitle}
        className="group mb-2 me-2 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-rose-200 bg-gradient-to-r from-rose-50 to-amber-50 ps-1 pe-3 text-xs font-semibold text-rose-700 shadow-sm transition hover:border-rose-300 hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 dark:border-rose-900 dark:from-rose-950/50 dark:to-amber-950/30 dark:text-rose-300 md:mb-4 md:me-4"
      >
        <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white">
          {hasUnwatched && (
            <span className="absolute inset-0 animate-ping rounded-full bg-rose-500/40 motion-reduce:animate-none" />
          )}
          <PlayCircle size={15} className="relative" />
        </span>
        <span>{t.pageGuide}</span>
        {pageVideos.length > 1 && (
          <span className="rounded-full bg-rose-600/10 px-1.5 tabular-nums text-rose-700 dark:bg-rose-400/15 dark:text-rose-200">
            {localizeDigits(pageVideos.length, lang)}
          </span>
        )}
      </button>

      <TutorialPlayerModal
        videos={currentId ? pageVideos : null}
        currentId={currentId}
        onChange={setCurrentId}
        onClose={() => setCurrentId(null)}
      />
    </>
  );
}
