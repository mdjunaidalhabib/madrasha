import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, CameraOff, Keyboard, Maximize, Minimize, SwitchCamera, Volume2, VolumeX, WifiOff } from "lucide-react";
import { scanQr, type QrPerson, type QrResultKind, type QrScanBody } from "../../services/attendanceQrApi";

/**
 * গেট স্ক্যান স্টেশন - ID কার্ডের QR স্ক্যান করে উপস্থিতি নেওয়ার পেজ।
 * ক্যামেরা (BarcodeDetector -> jsQR fallback) এবং USB scanner (keyboard wedge) দুটোই চলে।
 * ইন্টারনেট না থাকলে স্ক্যান localStorage-এ জমে থাকে, নেট এলে নিজে থেকে sync হয়।
 */

type Kind = QrResultKind | "offline";

const KIND: Record<Kind, { label: string; hint: string; color: string; tone: "ok" | "warn" | "bad" }> = {
  present: { label: "উপস্থিত", hint: "উপস্থিতি লেখা হয়েছে", color: "#0E9F6E", tone: "ok" },
  late: { label: "দেরিতে উপস্থিত", hint: "নির্ধারিত সময়ের পরে এসেছে", color: "#D97706", tone: "warn" },
  checkout: { label: "বের হয়েছে", hint: "বের হওয়ার সময় লেখা হয়েছে", color: "#2563EB", tone: "ok" },
  already: { label: "আগেই স্ক্যান হয়েছে", hint: "নতুন কিছু লেখা হয়নি", color: "#64748B", tone: "warn" },
  not_enrolled: { label: "নিবন্ধন নেই", hint: "ডিভাইস ম্যাপিং পেজে PIN বরাদ্দ করুন", color: "#EA580C", tone: "bad" },
  inactive: { label: "নিষ্ক্রিয় সদস্য", hint: "এই আইডি এখন সক্রিয় নয়", color: "#DC2626", tone: "bad" },
  invalid: { label: "অবৈধ QR কোড", hint: "কার্ডটি এই মাদরাসার নয় বা নকল", color: "#DC2626", tone: "bad" },
  offline: { label: "অফলাইনে জমা হয়েছে", hint: "ইন্টারনেট এলে নিজে থেকে পাঠানো হবে", color: "#7C3AED", tone: "warn" },
};

interface Slip {
  id: number;
  kind: Kind;
  person: QrPerson | null;
  at: Date;
  checkIn?: string | null;
  checkOut?: string | null;
}

interface QueuedScan extends QrScanBody {
  scanned_at: string;
  client_event_id: string;
}

const QUEUE_KEY = "madrasha.qr.offlineQueue";
const COUNT_KINDS: Kind[] = ["present", "late", "checkout"];

const loadQueue = (): QueuedScan[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
};
const saveQueue = (q: QueuedScan[]) => {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
  } catch {
    /* storage full / blocked - scans still work online */
  }
};

const fmtTime = (d: Date | string | null | undefined) => {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleTimeString("bn-BD", { hour: "numeric", minute: "2-digit", hour12: true });
};
const fmtNum = (n: number | null | undefined) => (n === null || n === undefined ? "-" : n.toLocaleString("bn-BD"));
const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

/* ---------- sound ---------- */
let audioCtx: AudioContext | null = null;
const beep = (kind: Kind) => {
  try {
    audioCtx = audioCtx || new (window.AudioContext || (window as any).webkitAudioContext)();
    const tone = KIND[kind].tone;
    const notes = tone === "ok" ? [[880, 0, 0.09]] : tone === "warn" ? [[660, 0, 0.08], [660, 0.12, 0.08]] : [[200, 0, 0.28]];
    for (const [freq, delay, len] of notes) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = tone === "bad" ? "sawtooth" : "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, audioCtx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.2, audioCtx.currentTime + delay + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + delay + len);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(audioCtx.currentTime + delay);
      osc.stop(audioCtx.currentTime + delay + len + 0.02);
    }
    if (navigator.vibrate) navigator.vibrate(tone === "bad" ? [120, 60, 120] : 40);
  } catch {
    /* audio is a nicety */
  }
};

const STYLES = `
.qs-serif{font-family:'Noto Serif Bengali','Hind Siliguri',serif}
.qs-num{font-family:'Manrope','Hind Siliguri',sans-serif;font-variant-numeric:tabular-nums}
@keyframes qs-sweep{0%{transform:translateY(0)}100%{transform:translateY(calc(var(--qs-h) - 3px))}}
@keyframes qs-slip{0%{opacity:0;transform:translateY(14px) scale(.985)}100%{opacity:1;transform:none}}
@keyframes qs-flash{0%{opacity:.9}100%{opacity:0}}
.qs-sweep{animation:qs-sweep 2.4s ease-in-out infinite alternate}
.qs-slip{animation:qs-slip .32s cubic-bezier(.2,.8,.2,1) both}
.qs-flash{animation:qs-flash 1s ease-out both}
.qs-notch{background:radial-gradient(circle at 0 50%,transparent 9px,#fff 9.5px) left/51% 100% no-repeat,radial-gradient(circle at 100% 50%,transparent 9px,#fff 9.5px) right/51% 100% no-repeat}
.dark .qs-notch{background:radial-gradient(circle at 0 50%,transparent 9px,#f8fafc 9.5px) left/51% 100% no-repeat,radial-gradient(circle at 100% 50%,transparent 9px,#f8fafc 9.5px) right/51% 100% no-repeat}
@media (prefers-reduced-motion:reduce){.qs-sweep,.qs-slip,.qs-flash{animation:none}}
`;

const Corner = ({ pos, color }: { pos: string; color: string }) => (
  <span
    aria-hidden
    className={`absolute h-9 w-9 transition-colors duration-200 ${pos}`}
    style={{ borderColor: color, borderStyle: "solid", borderWidth: 0, ...cornerSides(pos) }}
  />
);
const cornerSides = (pos: string) => ({
  borderTopWidth: pos.includes("top") ? 4 : 0,
  borderBottomWidth: pos.includes("bottom") ? 4 : 0,
  borderLeftWidth: pos.includes("left") ? 4 : 0,
  borderRightWidth: pos.includes("right") ? 4 : 0,
  borderTopLeftRadius: pos.includes("top") && pos.includes("left") ? 18 : 0,
  borderTopRightRadius: pos.includes("top") && pos.includes("right") ? 18 : 0,
  borderBottomLeftRadius: pos.includes("bottom") && pos.includes("left") ? 18 : 0,
  borderBottomRightRadius: pos.includes("bottom") && pos.includes("right") ? 18 : 0,
});

const Avatar = ({ person, size }: { person: QrPerson | null; size: number }) => {
  const [broken, setBroken] = useState(false);
  const initial = person?.name?.trim()?.[0] ?? "?";
  return person?.image && !broken ? (
    <img
      src={person.image}
      alt=""
      onError={() => setBroken(true)}
      className="shrink-0 object-cover"
      style={{ width: size, height: size, borderRadius: size * 0.22 }}
    />
  ) : (
    <span
      className="qs-serif flex shrink-0 items-center justify-center bg-slate-200 text-slate-600"
      style={{ width: size, height: size, borderRadius: size * 0.22, fontSize: size * 0.42 }}
    >
      {initial}
    </span>
  );
};

export default function QrScanStationPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number>(0);
  const detectorRef = useRef<any>(null);
  const jsQrRef = useRef<any>(null);
  const wakeRef = useRef<any>(null);
  const busyRef = useRef(false);
  const flushingRef = useRef(false);
  const lastRef = useRef({ code: "", at: 0 });
  const slipId = useRef(0);
  const soundRef = useRef(true);
  const bufferRef = useRef({ text: "", at: 0 });

  const [cameraOn, setCameraOn] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [sound, setSound] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [pending, setPending] = useState(() => loadQueue().length);
  const [slip, setSlip] = useState<Slip | null>(null);
  const [feed, setFeed] = useState<Slip[]>([]);
  const [manual, setManual] = useState("");

  soundRef.current = sound;

  const counts = useMemo(() => {
    const c: Record<string, number> = { present: 0, late: 0, checkout: 0 };
    for (const f of feed) if (COUNT_KINDS.includes(f.kind)) c[f.kind]++;
    return c;
  }, [feed]);

  const show = useCallback((s: Omit<Slip, "id">) => {
    const next = { ...s, id: ++slipId.current };
    setSlip(next);
    setFeed((prev) => [next, ...prev].slice(0, 200));
    if (soundRef.current) beep(s.kind);
  }, []);

  /* ---------- sending + offline queue ---------- */
  const flush = useCallback(async () => {
    if (flushingRef.current) return;
    flushingRef.current = true;
    try {
      let q = loadQueue();
      while (q.length) {
        try {
          const r = await scanQr(q[0]);
          setFeed((prev) => [
            { id: ++slipId.current, kind: r.result, person: r.person, at: new Date(q[0].scanned_at), checkIn: r.check_in_at, checkOut: r.check_out_at },
            ...prev,
          ].slice(0, 200));
        } catch (err: any) {
          if (!err?.response) break; // still offline - keep the rest
        }
        q = q.slice(1);
        saveQueue(q);
        setPending(q.length);
      }
    } finally {
      flushingRef.current = false;
    }
  }, []);

  const handleCode = useCallback(
    async (raw: string) => {
      const code = raw.trim();
      const now = Date.now();
      if (!code || (lastRef.current.code === code && now - lastRef.current.at < 3000)) return;
      lastRef.current = { code, at: now };
      if (busyRef.current) return;
      busyRef.current = true;
      const scannedAt = new Date();
      try {
        const r = await scanQr({ code, client_event_id: uid() });
        show({ kind: r.result, person: r.person, at: scannedAt, checkIn: r.check_in_at, checkOut: r.check_out_at });
      } catch (err: any) {
        if (!err?.response) {
          const q = [...loadQueue(), { code, scanned_at: scannedAt.toISOString(), client_event_id: uid() }];
          saveQueue(q);
          setPending(q.length);
          show({ kind: "offline", person: null, at: scannedAt });
        } else {
          show({ kind: "invalid", person: null, at: scannedAt });
        }
      } finally {
        busyRef.current = false;
      }
    },
    [show],
  );

  /* ---------- camera ---------- */
  const stopCamera = useCallback(() => {
    window.clearTimeout(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    wakeRef.current?.release?.().catch?.(() => undefined);
    wakeRef.current = null;
    setCameraOn(false);
  }, []);

  const tick = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !streamRef.current) return;
    try {
      if (video.readyState >= 2) {
        let code: string | null = null;
        if (detectorRef.current) {
          const found = await detectorRef.current.detect(video);
          code = found?.[0]?.rawValue ?? null;
        } else if (canvasRef.current) {
          const scale = Math.min(1, 640 / video.videoWidth);
          const w = Math.round(video.videoWidth * scale);
          const h = Math.round(video.videoHeight * scale);
          const canvas = canvasRef.current;
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            jsQrRef.current = jsQrRef.current || (await import("jsqr")).default;
            code = jsQrRef.current(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" })?.data ?? null;
          }
        }
        if (code) void handleCode(code);
      }
    } catch {
      /* a failed frame is just skipped */
    }
    timerRef.current = window.setTimeout(tick, 110);
  }, [handleCode]);

  const startCamera = useCallback(async () => {
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError("এই ব্রাউজারে ক্যামেরা পাওয়া যায়নি। HTTPS লিংকে খুলুন, অথবা নিচে USB স্ক্যানার ব্যবহার করুন।");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      if ("BarcodeDetector" in window && !detectorRef.current) {
        detectorRef.current = new (window as any).BarcodeDetector({ formats: ["qr_code"] });
      }
      (navigator as any).wakeLock?.request("screen").then((l: any) => (wakeRef.current = l)).catch(() => undefined);
      setCamError(null);
      setCameraOn(true);
      timerRef.current = window.setTimeout(tick, 200);
    } catch (err: any) {
      setCamError(
        err?.name === "NotAllowedError"
          ? "ক্যামেরার অনুমতি দেওয়া হয়নি। ব্রাউজারের সাইট সেটিংস থেকে ক্যামেরা চালু করুন।"
          : "ক্যামেরা চালু করা যায়নি। অন্য কোনো অ্যাপ ক্যামেরা ব্যবহার করছে কিনা দেখুন।",
      );
    }
  }, [facing, stopCamera, tick]);

  useEffect(() => stopCamera, [stopCamera]);

  /* ---------- connectivity, USB scanner, fullscreen ---------- */
  useEffect(() => {
    const on = () => {
      setOnline(true);
      void flush();
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    const t = window.setInterval(() => loadQueue().length && void flush(), 20000);
    if (loadQueue().length) void flush();
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      window.clearInterval(t);
    };
  }, [flush]);

  useEffect(() => {
    // USB/Bluetooth scanners type the code very fast and press Enter.
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA"].includes(target.tagName)) return;
      const b = bufferRef.current;
      const now = Date.now();
      if (now - b.at > 80) b.text = "";
      b.at = now;
      if (e.key === "Enter") {
        if (b.text.length >= 4) void handleCode(b.text);
        b.text = "";
      } else if (e.key.length === 1) {
        b.text += e.key;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleCode]);

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  };
  const switchCamera = () => {
    setFacing((f) => (f === "environment" ? "user" : "environment"));
  };
  useEffect(() => {
    if (cameraOn) void startCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing]);

  const ring = slip ? KIND[slip.kind].color : "#E2E8F0";
  const meta = slip ? KIND[slip.kind] : null;

  return (
    <div className="w-full space-y-5 pb-10">
      <style>{STYLES}</style>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="qs-serif text-2xl text-slate-900 dark:text-slate-50 sm:text-3xl">গেট স্ক্যান স্টেশন</h1>
          <p className="mt-1 max-w-xl text-sm text-slate-600 dark:text-slate-300">
            আইডি কার্ডের QR ক্যামেরার সামনে ধরুন। উপস্থিতি নিজে থেকে লেখা হবে এবং নিয়ম অনুযায়ী অভিভাবকের কাছে SMS যাবে।
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs ${
              online ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300"
            }`}
          >
            {online ? <span className="h-2 w-2 rounded-full bg-emerald-500" /> : <WifiOff size={14} />}
            {online ? "অনলাইন" : "অফলাইন"}
            {pending > 0 && <span className="qs-num">, অপেক্ষায় {fmtNum(pending)}টি</span>}
          </span>
          <button type="button" onClick={() => setSound((s) => !s)} aria-label={sound ? "শব্দ বন্ধ করুন" : "শব্দ চালু করুন"} className="rounded-full border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
            {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? "ফুলস্ক্রিন থেকে বের হন" : "ফুলস্ক্রিন"} className="rounded-full border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
            {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_26rem]">
        {/* ---------------- gate stage ---------------- */}
        <section className="rounded-[28px] bg-[#0B1620] p-4 sm:p-6">
          <div className="relative mx-auto aspect-square w-full max-w-[560px] overflow-hidden rounded-[22px] bg-black sm:aspect-[4/3] sm:max-w-none">
            <video ref={videoRef} playsInline muted className={`h-full w-full object-cover ${cameraOn ? "" : "invisible"}`} />
            <canvas ref={canvasRef} className="hidden" />

            {!cameraOn && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
                <CameraOff className="text-slate-500" size={40} />
                <p className="max-w-xs text-sm text-slate-300">{camError ?? "স্ক্যান শুরু করতে ক্যামেরা চালু করুন। USB স্ক্যানার থাকলে ক্যামেরা ছাড়াই চলবে।"}</p>
                <button type="button" onClick={() => void startCamera()} className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                  <Camera size={18} /> ক্যামেরা চালু করুন
                </button>
              </div>
            )}

            {cameraOn && (
              <div className="pointer-events-none absolute inset-[9%]" style={{ ["--qs-h" as string]: "100%" }}>
                <Corner pos="top-0 left-0" color={ring} />
                <Corner pos="top-0 right-0" color={ring} />
                <Corner pos="bottom-0 left-0" color={ring} />
                <Corner pos="bottom-0 right-0" color={ring} />
                <div className="absolute inset-x-2 top-0 h-full">
                  <span className="qs-sweep block h-[3px] rounded-full" style={{ background: ring, boxShadow: `0 0 14px ${ring}`, ["--qs-h" as string]: "100%" }} />
                </div>
              </div>
            )}

            {slip && (
              <span key={slip.id} aria-hidden className="qs-flash pointer-events-none absolute inset-0 rounded-[22px]" style={{ boxShadow: `inset 0 0 0 6px ${ring}, inset 0 0 90px ${ring}88` }} />
            )}

            {cameraOn && meta && slip && (
              <div key={`t${slip.id}`} className="qs-slip absolute inset-x-0 bottom-0 flex items-center justify-center bg-gradient-to-t from-black/80 to-transparent px-4 pb-4 pt-10">
                <span className="rounded-full px-4 py-1.5 text-sm font-semibold text-white" style={{ background: meta.color }}>
                  {meta.label}
                </span>
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {cameraOn && (
              <>
                <button type="button" onClick={stopCamera} className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
                  <CameraOff size={16} /> বন্ধ করুন
                </button>
                <button type="button" onClick={switchCamera} className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
                  <SwitchCamera size={16} /> ক্যামেরা বদলান
                </button>
              </>
            )}
            <form
              className="ml-auto flex min-w-[220px] flex-1 items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 sm:max-w-xs"
              onSubmit={(e) => {
                e.preventDefault();
                void handleCode(manual);
                setManual("");
              }}
            >
              <Keyboard size={16} className="shrink-0 text-slate-400" />
              <input
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                placeholder="কোড টাইপ করুন"
                aria-label="QR কোড হাতে লিখুন"
                autoComplete="off"
                className="qs-num w-full bg-transparent py-1.5 text-sm text-white placeholder:text-slate-400 focus:outline-none"
              />
            </form>
          </div>
        </section>

        {/* ---------------- right column ---------------- */}
        <div className="space-y-5">
          {/* pass slip */}
          <section aria-live="polite" className="overflow-hidden rounded-[22px] bg-white shadow-[0_10px_30px_-12px_rgba(11,22,32,.35)] dark:bg-slate-50">
            {slip && meta ? (
              <div key={slip.id} className="qs-slip">
                <div className="flex items-center justify-between px-5 py-3 text-white" style={{ background: meta.color }}>
                  <span className="text-base font-semibold">{meta.label}</span>
                  <span className="qs-num text-sm opacity-90">{fmtTime(slip.at)}</span>
                </div>
                <div className="flex items-center gap-4 px-5 pb-5 pt-5">
                  <Avatar person={slip.person} size={88} />
                  <div className="min-w-0">
                    <p className="qs-serif break-words text-[26px] leading-tight text-slate-900">{slip.person?.name ?? "অজানা কার্ড"}</p>
                    {slip.person?.name_en && <p className="mt-0.5 truncate text-sm text-slate-500">{slip.person.name_en}</p>}
                  </div>
                </div>
                <div className="qs-notch h-5" />
                <div className="grid grid-cols-3 gap-3 px-5 pb-4 pt-3 text-slate-900">
                  <Field label={slip.person?.type === "STUDENT" ? "শ্রেণি" : "পদবি"} value={slip.person?.class_name || slip.person?.designation || "-"} />
                  <Field label="রোল" value={fmtNum(slip.person?.roll ?? null)} num />
                  <Field label="রেজি. নং" value={fmtNum(slip.person?.registration_no ?? null)} num />
                </div>
                {(slip.checkIn || slip.checkOut) && (
                  <div className="flex gap-6 border-t border-dashed border-slate-300 px-5 py-3 text-sm text-slate-700">
                    <span>প্রবেশ <b className="qs-num ml-1 font-semibold text-slate-900">{fmtTime(slip.checkIn)}</b></span>
                    <span>বের <b className="qs-num ml-1 font-semibold text-slate-900">{fmtTime(slip.checkOut)}</b></span>
                  </div>
                )}
                <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">{meta.hint}</p>
              </div>
            ) : (
              <div className="px-6 py-10 text-center">
                <div className="mx-auto mb-4 flex h-24 w-40 items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 text-slate-400">
                  <span className="qs-serif text-sm">আইডি কার্ড</span>
                </div>
                <p className="qs-serif text-lg text-slate-800">প্রথম কার্ডটি স্ক্যান করুন</p>
                <p className="mt-1 text-sm text-slate-500">নাম, ছবি আর অবস্থা এখানে বড় করে দেখাবে।</p>
              </div>
            )}
          </section>

          {/* today's session */}
          <section className="rounded-[22px] border border-slate-200 p-4 dark:border-slate-700">
            <div className="flex items-center gap-5 text-sm text-slate-700 dark:text-slate-200">
              {COUNT_KINDS.map((k) => (
                <span key={k} className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: KIND[k].color }} />
                  {KIND[k].label.replace("দেরিতে উপস্থিত", "দেরি")}
                  <b className="qs-num font-semibold text-slate-900 dark:text-white">{fmtNum(counts[k])}</b>
                </span>
              ))}
            </div>
            <ul className="mt-3 max-h-[320px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {feed.length === 0 && <li className="py-6 text-center text-sm text-slate-500">এই সেশনে এখনো কোনো স্ক্যান হয়নি।</li>}
              {feed.map((f) => (
                <li key={f.id} className="flex items-center gap-3 py-2.5">
                  <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: KIND[f.kind].color }} />
                  <Avatar person={f.person} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-slate-900 dark:text-slate-100">{f.person?.name ?? "অজানা কার্ড"}</p>
                    <p className="truncate text-xs text-slate-500">{f.person?.class_name || f.person?.designation || KIND[f.kind].label}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs" style={{ color: KIND[f.kind].color }}>{KIND[f.kind].label}</p>
                    <p className="qs-num text-xs text-slate-500">{fmtTime(f.at)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

const Field = ({ label, value, num }: { label: string; value: string; num?: boolean }) => (
  <div className="min-w-0">
    <p className="text-xs text-slate-500">{label}</p>
    <p className={`truncate text-base font-semibold ${num ? "qs-num" : ""}`}>{value}</p>
  </div>
);
