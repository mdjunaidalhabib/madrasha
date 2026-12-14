/**
 * Video length read in the super admin's own browser through YouTube's
 * IFrame Player API. Fallback for when the backend lookup returns no
 * duration: production servers sit on datacenter IPs that YouTube answers
 * with a "confirm you're not a bot" wall (no lengthSeconds), while the
 * browser on a normal connection is never blocked.
 */

type YtPlayer = { getDuration(): number; destroy(): void };
type YtNamespace = {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      width?: number;
      height?: number;
      playerVars?: Record<string, number | string>;
      events?: { onReady?: (e: { target: YtPlayer }) => void; onError?: () => void };
    },
  ) => YtPlayer;
};

declare global {
  interface Window {
    YT?: YtNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YtNamespace> | null = null;

function loadIframeApi(): Promise<YtNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<YtNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error("YouTube IFrame API missing"));
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error("YouTube IFrame API failed to load"));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

const TIMEOUT_MS = 15000;

/** Seconds, or null when the browser cannot read it either. Never throws. */
export async function durationFromBrowser(youtubeId: string): Promise<number | null> {
  let YT: YtNamespace;
  try {
    YT = await loadIframeApi();
  } catch {
    return null;
  }

  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:200px;height:120px;opacity:0;pointer-events:none;";
  const mount = document.createElement("div");
  host.appendChild(mount);
  document.body.appendChild(host);

  return new Promise<number | null>((resolve) => {
    let player: YtPlayer | null = null;
    let done = false;
    let poll: number | undefined;

    const finish = (value: number | null) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      window.clearInterval(poll);
      try {
        player?.destroy();
      } catch {
        /* already gone */
      }
      host.remove();
      resolve(value && value > 0 ? Math.round(value) : null);
    };

    const timer = window.setTimeout(() => finish(null), TIMEOUT_MS);

    try {
      player = new YT.Player(mount, {
        videoId: youtubeId,
        width: 200,
        height: 120,
        playerVars: { autoplay: 0, controls: 0, rel: 0 },
        events: {
          // getDuration() can be 0 for a moment after onReady; poll briefly.
          onReady: ({ target }) => {
            const read = () => {
              const seconds = target.getDuration();
              if (seconds > 0) finish(seconds);
            };
            read();
            if (!done) poll = window.setInterval(read, 300);
          },
          onError: () => finish(null),
        },
      });
    } catch {
      finish(null);
    }
  });
}
