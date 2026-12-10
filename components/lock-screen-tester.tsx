"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  RefreshCw,
  Smartphone,
  Timer,
} from "lucide-react";

type SourceMode = "event-tasks" | "event-only" | "tasks-white" | "tasks-black";
type DeviceSize = "phone" | "desktop";
type TimePreset = "live" | "dec17-midnight" | "dec17-after" | "dec25" | "custom";

function formatLockClock(date: Date) {
  return {
    time: date.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
      hour12: false,
    }),
    date: date.toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    }),
  };
}

function parseOverrideDate(atValue: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(atValue.trim());
  if (!m) return null;
  return new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4] ?? "0"),
    Number(m[5] ?? "0"),
    0,
  );
}

export function LockScreenTester() {
  const [source, setSource] = useState<SourceMode>("event-tasks");
  const [size, setSize] = useState<DeviceSize>("phone");
  const [preset, setPreset] = useState<TimePreset>("live");
  const [customDate, setCustomDate] = useState("2026-12-17");
  const [customTime, setCustomTime] = useState("00:01");
  const [showClockOverlay, setShowClockOverlay] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [now, setNow] = useState<Date | null>(null);
  const [version, setVersion] = useState(1);
  const [loadingImg, setLoadingImg] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(id);
  }, []);

  const simulatedAt =
    preset === "dec17-midnight"
      ? "2026-12-17T00:01"
      : preset === "dec17-after"
        ? "2026-12-17T07:00"
        : preset === "dec25"
          ? "2026-12-25T00:01"
          : preset === "custom" && customDate && customTime
            ? `${customDate}T${customTime}`
            : "";

  const baseEndpoint = (() => {
    if (source === "event-tasks") {
      return `/api/event/wallpaper?size=${size}&tz=Asia/Kolkata`;
    }
    if (source === "event-only") {
      return `/api/event/wallpaper?size=${size}&tz=Asia/Kolkata&tasks=0`;
    }
    if (source === "tasks-black") {
      return `/api/wallpaper?size=${size}&tone=black&tz=Asia/Kolkata`;
    }
    return `/api/wallpaper?size=${size}&tone=white&tz=Asia/Kolkata`;
  })();

  const previewSrc = `${baseEndpoint}${
    simulatedAt ? `&at=${encodeURIComponent(simulatedAt)}` : ""
  }&v=${version}`;
  const fullAutomateUrl = `${origin}${baseEndpoint}`;
  const isLightWallpaper = source === "tasks-white";

  const clockDate = (simulatedAt ? parseOverrideDate(simulatedAt) : null) ?? now;
  const clockDisplay = clockDate ? formatLockClock(clockDate) : { time: "09:41", date: "Today" };

  function triggerRefresh(nextFn?: () => void) {
    nextFn?.();
    setLoadingImg(true);
    setVersion((v) => v + 1);
  }

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(fullAutomateUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure.
    }
  }

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black select-none">
        <img
          src={previewSrc}
          alt="Lock screen wallpaper test preview"
          onLoad={() => setLoadingImg(false)}
          className="h-full w-full object-contain sm:object-cover"
        />

        {showClockOverlay ? (
          <div
            className={`pointer-events-none absolute inset-x-0 top-10 flex flex-col items-center text-center ${
              isLightWallpaper ? "text-zinc-950" : "text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]"
            }`}
          >
            <Lock className="mb-2 size-4 opacity-80" />
            <span className="text-6xl font-light tracking-tight tabular-nums">
              {clockDisplay.time}
            </span>
            <span className="mt-1 text-xs font-medium opacity-85">
              {clockDisplay.date}
            </span>
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => setFullscreen(false)}
          aria-label="Exit fullscreen test"
          className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-black/70 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md hover:border-white"
        >
          <Minimize2 className="size-3.5" />
          Exit Test
        </button>
      </div>
    );
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
      <div className="space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950"
            >
              <ArrowLeft className="size-3.5" />
              Tasks
            </Link>
            <Link
              href="/event"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950"
            >
              <Timer className="size-3.5" />
              Special Event
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => triggerRefresh()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950"
            >
              <RefreshCw className={`size-3.5 ${loadingImg ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white hover:opacity-85"
            >
              <Maximize2 className="size-3.5" />
              Fullscreen Test
            </button>
          </div>
        </header>

        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950">
            Lock Screen Test
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            Preview the exact server-generated PNG inside a lock-screen frame and test midnight or upcoming event transitions.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-start">
          {/* Controls Card */}
          <section className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5">
            {/* 1. Wallpaper Source */}
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-600">
                Wallpaper Source
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "event-tasks", label: "Event + Tasks" },
                    { id: "event-only", label: "Event Only" },
                    { id: "tasks-white", label: "Tasks White" },
                    { id: "tasks-black", label: "Tasks Black" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => triggerRefresh(() => setSource(item.id))}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      source === item.id
                        ? "border-zinc-950 bg-zinc-950 text-white"
                        : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-950"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Size + Clock Overlay */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => triggerRefresh(() => setSize("phone"))}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    size === "phone"
                      ? "border-zinc-950 bg-zinc-950 text-white"
                      : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400"
                  }`}
                >
                  <Smartphone className="size-3.5" />
                  Phone
                </button>
                <button
                  type="button"
                  onClick={() => triggerRefresh(() => setSize("desktop"))}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    size === "desktop"
                      ? "border-zinc-950 bg-zinc-950 text-white"
                      : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400"
                  }`}
                >
                  <Monitor className="size-3.5" />
                  Desktop
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowClockOverlay((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                  showClockOverlay
                    ? "border-zinc-950 bg-zinc-950 text-white"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400"
                }`}
              >
                <Lock className="size-3.5" />
                Lock Clock {showClockOverlay ? "On" : "Off"}
              </button>
            </div>

            {/* 3. Simulate Time */}
            <div className="space-y-2 border-t border-zinc-100 pt-3">
              <span className="block text-xs font-medium text-zinc-600">
                Simulate Date &amp; Time
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "live", label: "Now (Live)" },
                    { id: "dec17-midnight", label: "Dec 17 · 12:01 AM" },
                    { id: "dec17-after", label: "Dec 17 · 7:00 AM" },
                    { id: "dec25", label: "Dec 25 · 12:01 AM" },
                    { id: "custom", label: "Custom" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => triggerRefresh(() => setPreset(item.id))}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                      preset === item.id
                        ? "border-zinc-950 bg-zinc-950 text-white"
                        : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {preset === "custom" ? (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <input
                    type="date"
                    aria-label="Simulated date"
                    value={customDate}
                    onChange={(e) => triggerRefresh(() => setCustomDate(e.target.value))}
                    className="rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none"
                  />
                  <input
                    type="time"
                    aria-label="Simulated time"
                    value={customTime}
                    onChange={(e) => triggerRefresh(() => setCustomTime(e.target.value))}
                    className="rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none"
                  />
                </div>
              ) : null}
            </div>

            {/* 4. Live URL Copy & Download */}
            <div className="space-y-2 border-t border-zinc-100 pt-3">
              <span className="block text-xs font-medium text-zinc-600">
                Endpoint URL
              </span>
              <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
                <code className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-900">
                  {fullAutomateUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void copyUrl()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-950 px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
                  {copied ? "Copied" : "Copy URL"}
                </button>
              </div>
              <a
                href={previewSrc}
                download="lock-screen-test.png"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 hover:border-zinc-400"
              >
                <Download className="size-3.5" />
                Download This Test PNG
              </a>
            </div>
          </section>

          {/* Simulated Lock-Screen Frame */}
          <section aria-label="Lock screen device preview" className="flex justify-center">
            {size === "phone" ? (
              <div className="relative w-[300px] overflow-hidden rounded-[2.6rem] border-[6px] border-zinc-950 bg-zinc-950 shadow-2xl sm:w-[324px]">
                <div className="relative aspect-[9/20] w-full overflow-hidden rounded-[2.2rem]">
                  <img
                    src={previewSrc}
                    alt="Simulated phone lock screen wallpaper"
                    onLoad={() => setLoadingImg(false)}
                    onError={() => setLoadingImg(false)}
                    className="h-full w-full object-cover"
                  />

                  {showClockOverlay ? (
                    <div
                      className={`pointer-events-none absolute inset-x-0 top-6 flex flex-col items-center text-center ${
                        isLightWallpaper
                          ? "text-zinc-950"
                          : "text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]"
                      }`}
                    >
                      <Lock className="mb-1.5 size-3.5 opacity-80" />
                      <span className="text-5xl font-light tracking-tight tabular-nums">
                        {clockDisplay.time}
                      </span>
                      <span className="mt-1 text-[11px] font-medium opacity-85">
                        {clockDisplay.date}
                      </span>
                    </div>
                  ) : null}

                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute bottom-2 left-1/2 h-1 w-24 -translate-x-1/2 rounded-full ${
                      isLightWallpaper ? "bg-zinc-950/35" : "bg-white/45"
                    }`}
                  />
                </div>
              </div>
            ) : (
              <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border-[5px] border-zinc-950 bg-zinc-950 shadow-2xl">
                <div className="relative aspect-video w-full overflow-hidden">
                  <img
                    src={previewSrc}
                    alt="Simulated desktop lock screen wallpaper"
                    onLoad={() => setLoadingImg(false)}
                    onError={() => setLoadingImg(false)}
                    className="h-full w-full object-cover"
                  />
                  {showClockOverlay ? (
                    <div
                      className={`pointer-events-none absolute bottom-5 left-6 flex flex-col ${
                        isLightWallpaper
                          ? "text-zinc-950"
                          : "text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
                      }`}
                    >
                      <span className="text-4xl font-light tracking-tight tabular-nums">
                        {clockDisplay.time}
                      </span>
                      <span className="text-xs font-medium opacity-85">
                        {clockDisplay.date}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
