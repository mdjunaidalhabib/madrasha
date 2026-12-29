import { chromium, Browser, BrowserContext } from "playwright";
import { generateToken } from "../../../shared/utils/jwt.util";
import { config } from "../../../shared/config";
import { logger } from "../../../shared/logger/logger";
import { ApiError } from "../../../shared/errors";
import { t } from "../../../shared/i18n";

export type PaperSize = "a4" | "a5" | "cr80" | "cr80-bleed";
type Orientation = "portrait" | "landscape";

// Caps how many PDF exports render at once. Each one drives a real Chromium
// tab (context) through a full page load + render, which is real CPU/memory
// - with no cap, a burst of exports (e.g. many admins pulling result sheets
// right after a result gets published) could spin up dozens of these
// simultaneously and take the whole server down with them, not just PDF
// export. Anything beyond the cap simply waits its turn (see acquire()
// below) instead of starting immediately - a few extra seconds of queueing
// is a far better failure mode than an OOM crash.
const MAX_CONCURRENT_EXPORTS = 3;

// Beyond this many exports already waiting for a slot, new requests are
// rejected immediately ("busy, try again") instead of queueing - an
// unbounded queue holds every waiting request's connection open and, once
// the network/proxy stalls, just piles up until the process runs out of
// memory. A waiter also gives up after MAX_QUEUE_WAIT_MS rather than
// hanging forever behind a stuck export.
const MAX_QUEUED_EXPORTS = 10;
const MAX_QUEUE_WAIT_MS = 90_000;

class Semaphore {
  private available: number;
  private readonly waiters: Array<() => void> = [];

  constructor(limit: number) {
    this.available = limit;
  }

  get queued(): number {
    return this.waiters.length;
  }

  acquire(timeoutMs: number): Promise<void> {
    if (this.available > 0) {
      this.available -= 1;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const waiter = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        const index = this.waiters.indexOf(waiter);
        if (index !== -1) this.waiters.splice(index, 1);
        reject(new Error("Timed out waiting for a free PDF export slot"));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  release(): void {
    const next = this.waiters.shift();
    if (next) next();
    else this.available += 1;
  }
}

// a4/a5 match PAPER_SIZE_MM in frontend/src/components/common/DataExportPrintActions.tsx -
// keep the two in sync if either changes.
const PAPER_SIZE: Record<PaperSize, { width: string; height: string }> = {
  a4: { width: "210mm", height: "297mm" },
  a5: { width: "148mm", height: "210mm" },
  // PVC ID card, one card side per page: 204×324 px, and 228×348 px with bleed.
  // In px, not mm: Chromium rounds a mm size up by ~0.4mm, a visible white edge.
  // Matches admin/src/components/Report/documents/engine/pvcCard.ts.
  cr80: { width: "204px", height: "324px" },
  "cr80-bleed": { width: "228px", height: "348px" },
};

// Second line of defence behind installApiBridge(): switches off Chromium's
// Local/Private Network Access checks for this headless browser only. It
// only ever loads our own admin print page, so the checks protect nothing
// here. Unknown feature names are ignored by Chromium, so stale entries are
// harmless after an upgrade.
export const LOCAL_NETWORK_ACCESS_OFF = [
  "--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests",
];

/**
 * Answers the print page's `<pageOrigin>/api/*` requests from Node instead of
 * from the browser.
 *
 * Why: the page used to call `http://127.0.0.1:<port>/api` directly. When the
 * page is opened from a public URL (INTERNAL_ADMIN_URL unset, so it falls back
 * to ADMIN_BASE_URL), newer Chromium (Local Network Access, Playwright 1.62 /
 * Chromium 151) blocks a public page from reaching loopback: every API call
 * failed with "Failed to fetch", the page showed "রিপোর্ট লোড করা যায়নি", and
 * that error page was printed as the PDF, for every report.
 *
 * With this, the browser only ever sees same-origin requests (no CORS, no
 * network-access checks, nothing that changes between Chromium releases), and
 * Playwright's own HTTP client forwards each one to the API over loopback.
 * If the bridge ever did not run, the request would still reach the admin
 * server's own /api proxy (admin/server/index.mjs) rather than failing.
 *
 * Covered by __tests__/report-export-bridge.test.ts - keep that test green.
 */
export async function installApiBridge(
  context: BrowserContext,
  pageOrigin: string,
  apiBaseUrl: string,
): Promise<void> {
  await context.route(
    (url) => url.origin === pageOrigin && (url.pathname === "/api" || url.pathname.startsWith("/api/")),
    async (route) => {
      const url = new URL(route.request().url());
      const target = `${apiBaseUrl}${url.pathname.slice("/api".length)}${url.search}`;
      try {
        const response = await route.fetch({ url: target, timeout: 60_000, maxRedirects: 0 });
        await route.fulfill({ response });      } catch (error) {
        logger.warn("PDF export: API bridge request failed", { url: url.pathname, error });
        await route.abort("failed").catch(() => {});
      }
    },
  );
}

export type ExportReportPdfParams = {
  userId: number;
  madrasaId: number;
  roleId: number;
  role: string;
  madrasaSlug: string;
  reportsPage: string;
  reportKey: string;
  filters: Record<string, string | undefined>;
  paperSize: PaperSize;
  orientation: Orientation;
};

// Renders the report through a real (headless) browser instead of
// rasterizing it client-side (see the old html2canvas path this replaces in
// DataExportPrintActions.tsx) - complex Bangla script (matra reordering,
// conjunct shaping, synthetic bold) only renders correctly through the
// browser's own text engine, which is exactly what this uses: it navigates
// a headless Chromium to the same report preview, and asks Chromium itself
// (via page.pdf()) to print it, rather than approximating the render in a
// <canvas>.
export class ReportExportService {
  // Reused across requests instead of a fresh `chromium.launch()` each time
  // - a cold Chromium launch was consistently the single largest chunk of
  // "PDF export timing"'s launchMs (often 1-2s, sometimes more under load),
  // and every request needs its own isolated `context`/`page` anyway (that's
  // what actually carries the per-user auth state below), not its own
  // browser process. `getBrowser()` launches once, lazily, and every
  // request afterward just opens/closes a context on the shared instance.
  private browserPromise: Promise<Browser> | null = null;
  private readonly slots = new Semaphore(MAX_CONCURRENT_EXPORTS);

  private async getBrowser(): Promise<Browser> {
    if (this.browserPromise) {
      try {
        const existing = await this.browserPromise;
        if (existing.isConnected()) return existing;
      } catch {
        // the cached launch itself failed - fall through and retry below
        // instead of every later export re-throwing that same old failure
      }
      this.browserPromise = null; // crashed/closed/failed - relaunch below
    }

    const launching = chromium.launch({
      headless: true,
      // Docker's default /dev/shm is 64MB - Chromium crashes ("Target
      // crashed") on any non-trivial page without this, taking the export
      // (and, via the shared instance, every export in flight) with it.
      args: ["--disable-dev-shm-usage", "--disable-gpu", ...LOCAL_NETWORK_ACCESS_OFF],
    });
    this.browserPromise = launching;
    try {
      const browser = await launching;
      // A crashed/killed Chromium (OOM, etc.) must only ever cost the next
      // export a relaunch - forget the dead instance right away.
      browser.on("disconnected", () => {
        logger.warn("PDF export: headless browser disconnected, will relaunch on next export");
        if (this.browserPromise === launching) this.browserPromise = null;
      });
      return browser;
    } catch (error) {
      if (this.browserPromise === launching) this.browserPromise = null;
      throw error;
    }
  }

  async generatePdf(params: ExportReportPdfParams): Promise<Buffer> {
    if (!config.app.internalAdminUrl) {
      throw new ApiError(
        t({ bn: "PDF এক্সপোর্ট কনফিগার করা নেই (সার্ভারে INTERNAL_ADMIN_URL ও ADMIN_BASE_URL কোনোটিই সেট করা নেই)", en: "PDF export is not configured (INTERNAL_ADMIN_URL and ADMIN_BASE_URL are both unset on the server)" }),
        500,
      );
    }

    // Short-lived - this token only exists to let the headless browser load
    // data as the requesting user for the few seconds it takes to render,
    // never leaves the server process, and is never placed in a URL.
    const token = generateToken(
      { id: params.userId, madrasa_id: params.madrasaId, role_id: params.roleId, role: params.role },
      "2m",
    );

    // Stage timings, logged once at the end - rendering+paginating a large
    // multi-page report can add up past what seems reasonable at a glance,
    // and without this the only symptom visible from the frontend is "it
    // timed out somewhere in there" (see the 120s client-side timeout in
    // DataExportPrintActions.tsx). Findable in the logs the next time a
    // report is slow enough to matter.
    const startedAt = Date.now();
    if (this.slots.queued >= MAX_QUEUED_EXPORTS) {
      throw new ApiError(t({ bn: "সার্ভার এখন অনেক ব্যস্ত, কিছুক্ষণ পর আবার চেষ্টা করুন", en: "The server is very busy right now, please try again shortly" }), 503);
    }
    try {
      await this.slots.acquire(MAX_QUEUE_WAIT_MS);
    } catch {
      throw new ApiError(t({ bn: "সার্ভার এখন অনেক ব্যস্ত, কিছুক্ষণ পর আবার চেষ্টা করুন", en: "The server is very busy right now, please try again shortly" }), 503);
    }
    const acquiredAt = Date.now();

    // Tracked separately from the try/catch so a failure's log line and
    // thrown message can say exactly which step never finished, instead of
    // a single generic "Failed to generate PDF" no matter where it broke -
    // "navigate" timing out means the headless browser couldn't reach
    // internalAdminUrl at all (an infra/network problem), while
    // "render-wait" timing out means the page loaded fine but the report's
    // own data never became ready (an app/API problem) - very different
    // fixes, and previously indistinguishable from the client's 500 alone.
    let stage: "launch" | "navigate" | "render-wait" | "data" | "images-wait" | "pdf" = "launch";
    let context: Awaited<ReturnType<Browser["newContext"]>> | undefined;
    const pageIssues: string[] = [];
    try {
      const browser = await this.getBrowser();
      const launchedAt = Date.now();
      context = await browser.newContext();

      const authState = {
        state: {
          token,
          user: { id: params.userId, madrasa_id: params.madrasaId, role: params.role, role_key: params.role },
          // The admin app resolves the tenant for every API call from this
          // persisted slug (api.ts sends it as X-Madrasa-Slug, and the
          // backend's tenantMiddleware 400s without one). Without it every
          // request from the headless print page is rejected, so the report
          // never loads and the PDF comes out empty/failed.
          madrasaSlug: params.madrasaSlug,
          permissions: [],
          modules: [],
        },
        version: 0,
      };
      // The print page's API calls go to its OWN origin (`<page>/api`) and
      // are answered by installApiBridge() from this Node process over
      // loopback - the browser itself never opens a connection to the API.
      // See installApiBridge() for why the page must not call 127.0.0.1
      // directly (that is what produced blank "রিপোর্ট লোড করা যায়নি" PDFs).
      const pageOrigin = new URL(config.app.internalAdminUrl).origin;
      const internalApiBaseUrl = `${pageOrigin}/api`;
      await installApiBridge(context, pageOrigin, `http://127.0.0.1:${config.app.port}/api`);
      await context.addInitScript(
        ({ authState, internalApiBaseUrl }) => {
          localStorage.setItem("auth-storage", JSON.stringify(authState));
          (window as any).__INTERNAL_API_BASE__ = internalApiBaseUrl;
        },
        { authState, internalApiBaseUrl },
      );

      const page = await context.newPage();

      // Surfaces what actually happened *inside* the rendered page (failed
      // API calls, JS exceptions, CORS blocks) in our own server logs - this
      // is otherwise invisible: a broken/empty render still lets
      // waitForSelector resolve and page.pdf() succeed, so nothing throws,
      // it just silently produces a wrong-looking PDF. Capped so a page with
      // a chatty console can't spam the log file.
      const recordIssue = (issue: string) => {
        if (pageIssues.length < 20) pageIssues.push(issue);
      };
      page.on("console", (msg) => {
        if (msg.type() === "error") recordIssue(`console.error: ${msg.text()}`);
      });
      page.on("pageerror", (err) => recordIssue(`pageerror: ${err.message}`));      page.on("requestfailed", (req) =>
        recordIssue(`requestfailed: ${req.method()} ${req.url()} - ${req.failure()?.errorText}`),
      );
      page.on("response", (res) => {
        if (res.status() >= 400 && res.url().startsWith(internalApiBaseUrl)) {
          recordIssue(`response ${res.status()}: ${res.request().method()} ${res.url()}`);
        }
      });

      // internalAdminUrl, not adminBaseUrl - see env.ts's doc comment
      // on why this navigation must avoid the public domain when admin
      // and backend are sibling containers on the same host.
      const url = new URL(
        `/${params.madrasaSlug}/print/reports/${params.reportsPage}`,
        config.app.internalAdminUrl,
      );
      url.searchParams.set("key", params.reportKey);
      Object.entries(params.filters).forEach(([key, value]) => {
        if (value) url.searchParams.set(key, value);
      });
      url.searchParams.set("paper_size", params.paperSize);
      url.searchParams.set("orientation", params.orientation);

      // "networkidle" (no in-flight requests for 500ms) is what was set here
      // originally, but it waits on ALL network activity, not just the
      // report's own data - it can never resolve if literally anything on
      // the page (an analytics beacon, a background poll, even a slow/stuck
      // request unrelated to the report itself) keeps a connection open,
      // which is exactly what timed out in production even once
      // internalAdminUrl was reachable. "domcontentloaded" only needs the
      // initial HTML parsed, which is enough to move on to the explicit
      // `data-report-ready` wait below - that's what actually gates PDF
      // generation on the report's data being loaded, so networkidle was
      // never doing useful work here, only adding a way to hang.
      stage = "navigate";
      await page.goto(url.toString(), { waitUntil: "domcontentloaded", timeout: 30_000 });
      const navigatedAt = Date.now();

      stage = "render-wait";
      // Ready = the report rendered; error = its data request failed. The
      // error page must never be printed: a PDF that just says "রিপোর্ট লোড
      // করা যায়নি" looks like a success to the user's download flow.
      await page.waitForSelector('[data-report-ready="true"], [data-report-error]', { timeout: 60_000 });
      // evaluate, not page.getAttribute(): that one WAITS (30s) for the
      // element to appear, which stalled every successful export.
      const loadError = await page.evaluate(
        () => document.querySelector("[data-report-error]")?.getAttribute("data-report-error") ?? null,
      );
      if (loadError !== null) {
        stage = "data";
        recordIssue(`report data failed: ${loadError}`);
        throw new Error(`Report data failed to load: ${loadError}`);
      }
      const readyAt = Date.now();

      // data-report-ready only reflects the report's DATA/pagination being
      // settled (see PaginatedReportPreview.tsx) - it has no way to know
      // about the branding logo/banner/watermark/header/footer <img>
      // elements ReportBranding.tsx renders independently of that, which can
      // still be mid-fetch at this exact moment. That used to be masked by
      // render-wait itself taking many seconds (slow API calls gave images
      // plenty of time to finish loading in parallel) - now that render-wait
      // routinely resolves in under a second, page.pdf() below was capturing
      // pages with a missing logo often enough to notice. Best-effort, not a
      // hard failure: a slow/broken branding image shouldn't block the whole
      // export, so a timeout here just proceeds to print whatever state the
      // images are in rather than throwing.
      stage = "images-wait";
      try {
        await page.waitForFunction(() => Array.from(document.images).every((img) => img.complete), null, {
          timeout: 15_000,
        });
      } catch {
        recordIssue("images-wait: timed out waiting for all <img> elements to finish loading");
      }
      const imagesReadyAt = Date.now();

      stage = "pdf";
      const size = PAPER_SIZE[params.paperSize];
      const pdfBuffer = await page.pdf({
        width: params.orientation === "landscape" ? size.height : size.width,
        height: params.orientation === "landscape" ? size.width : size.height,
        printBackground: true,
        margin: { top: 0, right: 0, bottom: 0, left: 0 },
      });
      const pdfAt = Date.now();

      logger.info("PDF export timing", {
        reportsPage: params.reportsPage,
        reportKey: params.reportKey,
        // Time spent waiting for a free slot under MAX_CONCURRENT_EXPORTS -
        // 0 outside of a concurrent burst, rising under load instead of the
        // request just piling more CPU/memory onto an already-busy server.
        queueMs: acquiredAt - startedAt,
        launchMs: launchedAt - acquiredAt,
        navigateMs: navigatedAt - launchedAt,
        renderWaitMs: readyAt - navigatedAt,
        imagesWaitMs: imagesReadyAt - readyAt,
        pdfMs: pdfAt - imagesReadyAt,
        totalMs: pdfAt - startedAt,
        // Present even on a "successful" export - a blank/wrong-looking PDF
        // with no thrown error usually means the page rendered with failed
        // API calls, which show up here instead of anywhere else.
        pageIssues: pageIssues.length ? pageIssues : undefined,
      });

      return pdfBuffer;
    } catch (error) {
      logger.error("PDF export failed", {
        stage,
        reportsPage: params.reportsPage,
        reportKey: params.reportKey,
        internalAdminUrl: config.app.internalAdminUrl,
        pageIssues: pageIssues.length ? pageIssues : undefined,
        error,
      });
      const stageMessage: Record<typeof stage, string> = {
        launch: "PDF export failed: could not start the headless browser",
        navigate:
          "PDF export failed: could not reach the report page (internalAdminUrl unreachable - check INTERNAL_ADMIN_URL and that the admin container is up)",
        "render-wait":
          "PDF export failed: the report page loaded but never finished loading its data (check the API base the print page is calling)",
        data: t({
          bn: "PDF তৈরি করা যায়নি: রিপোর্টের ডাটা লোড হয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।",
          en: "PDF export failed: the report's data could not be loaded. Please try again shortly.",
        }),
        "images-wait": "PDF export failed: could not finish loading the report's branding images",
        pdf: "PDF export failed: could not render the loaded page to PDF",
      };
      throw new ApiError(stageMessage[stage], 500);
    } finally {
      // Only the context - the browser itself is shared, see getBrowser().
      // close() throws when the browser has already crashed/disconnected -
      // that must never skip release() below (each leaked slot permanently
      // shrinks capacity until every export hangs) nor replace the real
      // error/result with a cleanup error.
      try {
        await context?.close();
      } catch (closeError) {
        logger.warn("PDF export: failed to close browser context", closeError);
      } finally {
        this.slots.release();
      }
    }
  }
}

export const reportExportService = new ReportExportService();
