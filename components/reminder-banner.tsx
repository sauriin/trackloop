"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, BellRing, Clock, Sparkles, X } from "lucide-react";
import { useReminders } from "@/components/reminder-provider";

export function ReminderBanner() {
  const {
    dueAlerts,
    activeNudge,
    permission,
    dismissAlert,
    snoozeReminder,
    dismissNudge,
    snoozeNudge,
    enableNotifications,
  } = useReminders();

  const [promptDismissed, setPromptDismissed] = useState(false);

  const showPermissionPrompt = permission === "default" && !promptDismissed;
  const hasContent =
    dueAlerts.length > 0 || activeNudge !== null || showPermissionPrompt;

  if (!hasContent) return null;

  return (
    <div className="mb-6 w-full space-y-2.5">
      {dueAlerts.map((alert) => (
        <div
          key={alert.id}
          role="alert"
          className="animate-float-in flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-gradient-to-r from-amber-500/20 via-amber-500/10 to-orange-500/15 px-4 py-3 text-xs text-amber-50 shadow-lg shadow-amber-950/20 backdrop-blur-md"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <BellRing className="size-4 shrink-0 text-amber-300" />
            <span className="truncate font-semibold">Reminder: {alert.title}</span>
          </div>
          <div className="flex items-center gap-1.5">
            {alert.reminderId !== "test" ? (
              <>
                <button
                  type="button"
                  onClick={() => snoozeReminder(alert.reminderId, 15)}
                  className="rounded-md bg-white/10 px-2 py-1 text-[11px] font-medium hover:bg-white/20"
                >
                  Snooze 15m
                </button>
                <button
                  type="button"
                  onClick={() => snoozeReminder(alert.reminderId, 60)}
                  className="rounded-md bg-white/10 px-2 py-1 text-[11px] font-medium hover:bg-white/20"
                >
                  1h
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => dismissAlert(alert.id)}
              aria-label="Dismiss reminder alert"
              className="rounded-md p-1 text-amber-200 hover:bg-white/10"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      ))}

      {activeNudge ? (
        <div
          role="status"
          className="brand-soft animate-float-in flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs text-slate-100 backdrop-blur-md"
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <Clock className="mt-0.5 size-4 shrink-0 text-amber-300" />
            <div className="min-w-0">
              <p className="font-semibold text-white">{activeNudge.title}</p>
              <p className="mt-0.5 text-slate-300">{activeNudge.body}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              href="/"
              onClick={dismissNudge}
              className="brand-gradient inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold text-canvas hover:brightness-110"
            >
              <Sparkles className="size-3" /> Update
            </Link>
            <button
              type="button"
              onClick={() => snoozeNudge(60)}
              className="rounded-md bg-white/10 px-2 py-1 text-[11px] font-medium hover:bg-white/20"
            >
              Snooze 1h
            </button>
            <button
              type="button"
              onClick={dismissNudge}
              aria-label="Dismiss inactivity nudge"
              className="rounded-md p-1 text-slate-300 hover:bg-white/10"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      {showPermissionPrompt ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-panel/70 px-4 py-2.5 text-xs text-muted backdrop-blur-md">
          <div className="flex items-center gap-2">
            <Bell className="size-3.5 shrink-0 text-amber-300" />
            <span>
              Enable browser notifications so reminders and inactivity nudges alert you automatically.
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void enableNotifications()}
              className="rounded-lg bg-gradient-to-r from-amber-400 to-orange-400 px-3 py-1 text-[11px] font-semibold text-canvas hover:brightness-110"
            >
              Enable
            </button>
            <button
              type="button"
              onClick={() => setPromptDismissed(true)}
              aria-label="Dismiss notification prompt"
              className="rounded-md p-1 text-muted hover:bg-white/10 hover:text-slate-200"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
