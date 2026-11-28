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
  LayoutGrid,
  Sparkles,
} from "lucide-react";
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

export function TopBar() {
  const pathname = usePathname();
  const { counts } = useTasks();
  const { workouts } = useFitness();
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
  const [nowMs, setNowMs] = useState(() => Date.now());
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!popoverOpen) return;
    function onClickOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setPopoverOpen(false);
      }
    }
    window.addEventListener("mousedown", onClickOutside);
    return () => window.removeEventListener("mousedown", onClickOutside);
  }, [popoverOpen]);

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
      icon: <LayoutGrid className="size-3.5" />,
      badge: counts.all > 0 ? String(counts.all) : undefined,
    },
    {
      href: "/fitness",
      label: "Fitness",
      active: pathname?.startsWith("/fitness") ?? false,
      icon: <Dumbbell className="size-3.5" />,
      badge: `${weekWorkouts}/${WEEKLY_WORKOUT_GOAL}`,
    },
    {
      href: "/reminders",
      label: "Reminders",
      active: pathname?.startsWith("/reminders") ?? false,
      icon: <Bell className="size-3.5" />,
      badge: activeReminders > 0 ? String(activeReminders) : undefined,
    },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-canvas/75 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-400 via-accent to-cyan-400 text-canvas shadow-md shadow-indigo-500/25">
            <Sparkles className="size-4" strokeWidth={2.5} />
          </span>
          <div className="hidden sm:block">
            <p className="text-sm font-bold leading-none tracking-tight text-white">
              Daily
            </p>
            <p className="mt-0.5 text-[10px] text-muted">Unified cockpit</p>
          </div>
        </Link>

        {/* Center Navigation Pills */}
        <nav
          aria-label="Main navigation"
          className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-panel/75 p-1"
        >
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all ${
                item.active
                  ? "bg-gradient-to-r from-indigo-500/30 to-cyan-500/20 text-white ring-1 ring-indigo-400/40"
                  : "text-muted hover:text-slate-100"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge ? (
                <span
                  className={`hidden rounded-full px-1.5 py-0.2 text-[10px] tabular-nums sm:inline ${
                    item.active ? "bg-white/15 text-white" : "bg-white/[0.06] text-muted"
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </Link>
          ))}
        </nav>

        {/* Right Controls: Live Notification / Idle Guard Popover + Admin */}
        <div className="flex items-center gap-2">
          <div ref={popoverRef} className="relative">
            <button
              type="button"
              onClick={() => setPopoverOpen((open) => !open)}
              aria-expanded={popoverOpen}
              title="Notifications & inactivity guard settings"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium transition-all ${
                permission === "granted" && nudgeSettings.nudgesEnabled
                  ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                  : "border-white/10 bg-panel/80 text-muted hover:border-white/20 hover:text-white"
              }`}
            >
              {nudgeSettings.nudgesEnabled ? (
                <span
                  className={`size-2 rounded-full ${
                    permission === "granted"
                      ? "animate-pulse bg-emerald-400"
                      : "bg-amber-400"
                  }`}
                />
              ) : (
                <BellOff className="size-3.5" />
              )}
              <span className="hidden md:inline">
                {permission !== "granted"
                  ? "Alerts off"
                  : nudgeSettings.nudgesEnabled
                    ? `Idle ${formatIdleDuration(nudgeSettings.inactivityMinutes)}`
                    : "Nudges paused"}
              </span>
            </button>

            {popoverOpen ? (
              <div className="animate-float-in absolute right-0 mt-2 w-72 rounded-2xl border border-white/10 bg-panel/95 p-4 shadow-2xl shadow-black/60 backdrop-blur-xl">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <Clock className="size-3.5 text-indigo-300" />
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
                        ? "bg-indigo-400 text-canvas"
                        : "border border-white/15 text-muted"
                    }`}
                  >
                    {nudgeSettings.nudgesEnabled ? "On" : "Paused"}
                  </button>
                </div>

                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                  Last update: <strong className="text-slate-200">{formatIdleDuration(idleMinutes)}</strong>.
                  Nudge me if idle for:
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
                            ? "border-indigo-400 bg-indigo-500/25 text-white"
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
                    className="mt-3 w-full rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-3 py-1.5 text-xs font-semibold text-canvas hover:brightness-110"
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
                ? "border-indigo-400/50 bg-indigo-500/20 text-white"
                : "border-white/10 bg-panel/80 text-muted hover:border-white/20 hover:text-white"
            }`}
          >
            <Database className="size-3.5" />
          </Link>
        </div>
      </div>
    </header>
  );
}
