"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  BellOff,
  Clock,
  Database,
  Dumbbell,
  IndianRupee,
  LayoutGrid,
  Palette,
  Sparkles,
} from "lucide-react";
import { useExpenses } from "@/components/expense-provider";
import { useFitness } from "@/components/fitness-provider";
import { useReminders } from "@/components/reminder-provider";
import { useTasks } from "@/components/task-provider";
import { WEEKLY_WORKOUT_GOAL, weekRange } from "@/lib/fitness";
import { formatIdleDuration } from "@/lib/notifications";

const IDLE_PRESETS = [
  { minutes: 15, label: "15m" },
  { minutes: 30, label: "30m" },
  { minutes: 60, label: "1h" },
  { minutes: 120, label: "2h" },
  { minutes: 240, label: "4h" },
];

type ColorPalette = "coral" | "mint" | "violet";

const PALETTES: { id: ColorPalette; label: string; dot: string }[] = [
  { id: "coral", label: "Sunset Coral", dot: "bg-gradient-to-br from-rose-400 to-amber-400" },
  { id: "mint", label: "Ocean Mint", dot: "bg-gradient-to-br from-teal-400 to-sky-400" },
  { id: "violet", label: "Aurora Pink", dot: "bg-gradient-to-br from-violet-400 to-pink-400" },
];

const PALETTE_KEY = "daily.palette.v1";

export function TopBar() {
  const pathname = usePathname();
  const { counts } = useTasks();
  const { workouts } = useFitness();
  const { expenses } = useExpenses();
  const {
    reminders,
    nudgeSettings,
    permission,
    enableNotifications,
    updateNudgeSettings,
    sendTestReminder,
    sendTestNudge,
  } = useReminders();

  const [popoverOpen, setPopoverOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [palette, setPalette] = useState<ColorPalette>("coral");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const popoverRef = useRef<HTMLDivElement>(null);
  const paletteRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem(PALETTE_KEY) as ColorPalette | null;
    if (saved === "coral" || saved === "mint" || saved === "violet") {
      setPalette(saved);
      document.documentElement.dataset.palette = saved;
    } else {
      document.documentElement.dataset.palette = "coral";
    }
  }, []);

  function pickPalette(next: ColorPalette) {
    setPalette(next);
    document.documentElement.dataset.palette = next;
    window.localStorage.setItem(PALETTE_KEY, next);
    setPaletteOpen(false);
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!popoverOpen && !paletteOpen) return;
    function onClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (popoverOpen && popoverRef.current && !popoverRef.current.contains(target)) {
        setPopoverOpen(false);
      }
      if (paletteOpen && paletteRef.current && !paletteRef.current.contains(target)) {
        setPaletteOpen(false);
      }
    }
    window.addEventListener("mousedown", onClickOutside);
    return () => window.removeEventListener("mousedown", onClickOutside);
  }, [popoverOpen, paletteOpen]);

  const week = weekRange();
  const weekWorkouts = workouts.filter(
    (entry) => entry.date >= week.start && entry.date <= week.end,
  ).length;
  const activeReminders = reminders.filter((entry) => entry.enabled).length;

  const lastActivityMs = Date.parse(nudgeSettings.lastActivityAt);
  const idleMinutes = Number.isFinite(lastActivityMs)
    ? Math.max(0, Math.floor((nowMs - lastActivityMs) / 60_000))
    : 0;

  const navItems = [
    {
      href: "/",
      label: "Cockpit",
      active: pathname === "/",
      icon: <LayoutGrid className="size-4 md:size-3.5" />,
      badge: counts.all > 0 ? String(counts.all) : undefined,
    },
    {
      href: "/fitness",
      label: "Fitness",
      active: pathname?.startsWith("/fitness") ?? false,
      icon: <Dumbbell className="size-4 md:size-3.5" />,
      badge: `${weekWorkouts}/${WEEKLY_WORKOUT_GOAL}`,
    },
    {
      href: "/expenses",
      label: "Expenses",
      active: pathname?.startsWith("/expenses") ?? false,
      icon: <IndianRupee className="size-4 md:size-3.5" />,
      badge: expenses.length > 0 ? String(expenses.length) : undefined,
    },
    {
      href: "/reminders",
      label: "Reminders",
      active: pathname?.startsWith("/reminders") ?? false,
      icon: <Bell className="size-4 md:size-3.5" />,
      badge: activeReminders > 0 ? String(activeReminders) : undefined,
    },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6 sm:py-3 lg:px-8">
          {/* Brand */}
          <Link href="/" className="flex items-center gap-2.5">
            <span className="brand-gradient grid size-8 shrink-0 place-items-center rounded-xl text-canvas shadow-lg shadow-black/30">
              <Sparkles className="size-4" strokeWidth={2.5} />
            </span>
            <div>
              <p className="text-sm font-bold leading-none tracking-tight text-white">
                Daily
              </p>
              <p className="mt-0.5 hidden text-[10px] text-muted sm:block">
                Smart cockpit
              </p>
            </div>
          </Link>

          {/* Desktop Center Navigation Pills */}
          <nav
            aria-label="Main navigation"
            className="hidden items-center gap-1 rounded-full border border-white/[0.08] bg-panel/80 p-1 md:flex"
          >
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  item.active
                    ? "brand-soft text-white"
                    : "text-muted hover:text-slate-100"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge ? (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                      item.active
                        ? "bg-white/15 text-white"
                        : "bg-white/[0.06] text-muted"
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Color Palette Switcher */}
            <div ref={paletteRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setPaletteOpen((open) => !open);
                  setPopoverOpen(false);
                }}
                aria-label="Switch color palette"
                title="Switch color theme"
                className="grid size-8 place-items-center rounded-full border border-white/10 bg-panel/80 text-muted transition-colors hover:border-white/25 hover:text-white"
              >
                <Palette className="size-3.5" />
              </button>

              {paletteOpen ? (
                <div className="animate-float-in absolute right-0 mt-2 w-44 rounded-2xl border border-white/10 bg-panel/95 p-2 shadow-2xl shadow-black/60 backdrop-blur-xl">
                  <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Color theme
                  </p>
                  {PALETTES.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => pickPalette(option.id)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs transition-colors ${
                        palette === option.id
                          ? "bg-white/10 font-semibold text-white"
                          : "text-muted hover:bg-white/[0.05] hover:text-white"
                      }`}
                    >
                      <span className={`size-3 rounded-full ${option.dot}`} />
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Idle / Notifications Popover */}
            <div ref={popoverRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setPopoverOpen((open) => !open);
                  setPaletteOpen(false);
                }}
                aria-expanded={popoverOpen}
                title="Notifications & inactivity guard"
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-all ${
                  permission === "granted" && nudgeSettings.nudgesEnabled
                    ? "border-teal-400/35 bg-teal-500/15 text-teal-200 hover:bg-teal-500/25"
                    : "border-white/10 bg-panel/80 text-muted hover:border-white/25 hover:text-white"
                }`}
              >
                {nudgeSettings.nudgesEnabled ? (
                  <span
                    className={`size-2 rounded-full ${
                      permission === "granted"
                        ? "animate-pulse bg-teal-400"
                        : "bg-amber-400"
                    }`}
                  />
                ) : (
                  <BellOff className="size-3.5" />
                )}
                <span className="text-[11px] sm:text-xs">
                  {permission !== "granted"
                    ? "Alerts off"
                    : nudgeSettings.nudgesEnabled
                      ? `Idle ${formatIdleDuration(nudgeSettings.inactivityMinutes)}`
                      : "Paused"}
                </span>
              </button>

              {popoverOpen ? (
                <div className="animate-float-in absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/10 bg-panel/95 p-4 shadow-2xl shadow-black/60 backdrop-blur-xl">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Clock className="size-3.5 text-amber-300" />
                      Alerts &amp; Idle Guard
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={nudgeSettings.nudgesEnabled}
                      onClick={() =>
                        updateNudgeSettings({
                          nudgesEnabled: !nudgeSettings.nudgesEnabled,
                        })
                      }
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        nudgeSettings.nudgesEnabled
                          ? "brand-gradient text-canvas"
                          : "border border-white/15 text-muted"
                      }`}
                    >
                      {nudgeSettings.nudgesEnabled ? "On" : "Paused"}
                    </button>
                  </div>

                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                    Last update:{" "}
                    <strong className="text-slate-100">
                      {formatIdleDuration(idleMinutes)}
                    </strong>
                    . Nudge me if idle for:
                  </p>

                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {IDLE_PRESETS.map((preset) => {
                      const active = nudgeSettings.inactivityMinutes === preset.minutes;
                      return (
                        <button
                          key={preset.minutes}
                          type="button"
                          onClick={() =>
                            updateNudgeSettings({ inactivityMinutes: preset.minutes })
                          }
                          className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${
                            active
                              ? "brand-soft text-white"
                              : "border-white/10 bg-canvas/60 text-muted hover:text-white"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {permission !== "granted" ? (
                    <button
                      type="button"
                      onClick={() => void enableNotifications()}
                      className="brand-gradient mt-3 w-full rounded-xl px-3 py-1.5 text-xs font-semibold text-canvas hover:brightness-110"
                    >
                      {permission === "denied"
                        ? "Notifications blocked in browser"
                        : "Enable browser notifications"}
                    </button>
                  ) : null}

                  <div className="mt-3 flex items-center gap-1.5 border-t border-white/[0.06] pt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        void sendTestReminder();
                        setPopoverOpen(false);
                      }}
                      className="flex-1 rounded-lg border border-white/10 bg-canvas/60 px-2 py-1 text-[11px] text-slate-200 hover:border-white/25"
                    >
                      Test alert
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void sendTestNudge();
                        setPopoverOpen(false);
                      }}
                      className="flex-1 rounded-lg border border-white/10 bg-canvas/60 px-2 py-1 text-[11px] text-slate-200 hover:border-white/25"
                    >
                      Test nudge
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <Link
              href="/admin"
              title="Admin console"
              aria-label="Admin console"
              className={`grid size-8 place-items-center rounded-full border transition-colors ${
                pathname?.startsWith("/admin")
                  ? "brand-soft text-white"
                  : "border-white/10 bg-panel/80 text-muted hover:border-white/25 hover:text-white"
              }`}
            >
              <Database className="size-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile Floating Bottom Navigation Dock */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-3 bottom-3 z-40 grid grid-cols-4 gap-1 rounded-2xl border border-white/15 bg-panel/95 p-1.5 shadow-2xl shadow-black/70 backdrop-blur-xl md:hidden"
      >
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[11px] font-semibold transition-all ${
              item.active
                ? "brand-soft text-white"
                : "text-muted hover:text-white"
            }`}
          >
            <div className="relative">
              {item.icon}
              {item.badge ? (
                <span className="absolute -right-4 -top-1.5 rounded-full bg-white/15 px-1 text-[9px] tabular-nums text-white">
                  {item.badge}
                </span>
              ) : null}
            </div>
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
