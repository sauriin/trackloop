"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing, Clock, Plus, Trash2, X } from "lucide-react";
import { useReminders } from "@/components/reminder-provider";
import { SmartCapture } from "@/components/smart-capture";
import { useToast } from "@/components/toast-provider";
import { touchActivity } from "@/lib/activity";
import {
  formatIdleDuration,
  formatReminderTime,
  formatRepeatLabel,
} from "@/lib/notifications";
import type { Reminder } from "@/lib/types";

const IDLE_PRESETS = [
  { minutes: 15, label: "15m" },
  { minutes: 30, label: "30m" },
  { minutes: 60, label: "1h" },
  { minutes: 120, label: "2h" },
  { minutes: 240, label: "4h" },
];

function countdownLabel(iso: string, nowMs: number) {
  const diffMin = Math.round((Date.parse(iso) - nowMs) / 60_000);
  if (!Number.isFinite(diffMin)) return "";
  if (diffMin <= 0) return "due now";
  if (diffMin < 60) return `in ${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const rem = diffMin % 60;
  return rem === 0 ? `in ${hrs}h` : `in ${hrs}h ${rem}m`;
}

export function RemindersView() {
  const {
    reminders,
    nudgeSettings,
    permission,
    hydrated,
    storageError,
    clearStorageError,
    addReminder,
    patchReminder,
    toggleReminder,
    snoozeReminder,
    deleteReminder,
    restoreReminder,
    updateNudgeSettings,
    enableNotifications,
    sendTestReminder,
    sendTestNudge,
  } = useReminders();
  const { showToast } = useToast();

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const lastActivityMs = Date.parse(nudgeSettings.lastActivityAt);
  const idleMinutes = Number.isFinite(lastActivityMs)
    ? Math.max(0, Math.floor((nowMs - lastActivityMs) / 60_000))
    : 0;

  const idlePct = nudgeSettings.nudgesEnabled
    ? Math.min(100, Math.round((idleMinutes / nudgeSettings.inactivityMinutes) * 100))
    : 0;

  const activeCount = reminders.filter((item) => item.enabled).length;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <header className="rounded-2xl border border-white/[0.08] bg-gradient-to-br from-amber-500/15 via-panel/85 to-orange-500/10 p-5 backdrop-blur-xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Bell className="size-3.5" /> Reminders &amp; Idle Guard
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Auto reminders
            </h1>
            <p className="mt-1 text-sm text-muted">
              {hydrated
                ? `${activeCount} active · ${reminders.length} total`
                : "Loading reminders…"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permission !== "granted" ? (
              <button
                type="button"
                onClick={() => void enableNotifications()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-3.5 py-2 text-xs font-semibold text-canvas shadow-md shadow-amber-500/20 hover:brightness-110"
              >
                <BellRing className="size-3.5" />
                {permission === "denied" ? "Notifications blocked" : "Enable notifications"}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300">
                <span className="size-2 animate-pulse rounded-full bg-emerald-400" />
                Notifications live
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                touchActivity();
                showToast("Activity timer reset");
              }}
              className="rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.12]"
            >
              I&apos;m active
            </button>
          </div>
        </div>
      </header>

      <SmartCapture
        mode="reminders"
        placeholder='Type a reminder… "Drink water every 2 hours", "Call mom at 6pm", "Vitamins daily at 8am"'
      />

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted">1-tap reminders:</span>
        {[
          { label: "Water every 2h", mins: 120, repeat: "interval" as const },
          { label: "Stretch in 30m", mins: 30, repeat: "once" as const },
          { label: "Eye break every 45m", mins: 45, repeat: "interval" as const },
        ].map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => {
              const created = addReminder({
                title: preset.label.replace(/\s+(every|in).*$/i, ""),
                nextAt: new Date(Date.now() + preset.mins * 60_000).toISOString(),
                repeat: preset.repeat,
                intervalMinutes:
                  preset.repeat === "interval" ? preset.mins : undefined,
              });
              showToast(`Reminder set: "${created.title}"`, () =>
                deleteReminder(created.id),
              );
            }}
            className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-panel/75 px-3 py-1 text-xs text-slate-200 transition-colors hover:border-amber-400/50"
          >
            <Plus className="size-3 text-amber-300" /> {preset.label}
          </button>
        ))}
      </div>

      {storageError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300"
        >
          <span>{storageError}</span>
          <button
            type="button"
            onClick={clearStorageError}
            aria-label="Dismiss storage error"
            className="rounded p-1 text-rose-300 hover:bg-rose-500/20"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      {/* Idle Guard Meter */}
      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-panel/80 p-5 backdrop-blur-md">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <span className="grid size-7 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-400/25">
                <Clock className="size-4" />
              </span>
              Inactivity update nudges
            </h2>
            <p className="mt-1 text-xs text-muted">
              Automatically nudges you to update tasks, steps, or workouts if nothing is logged for the selected duration.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={nudgeSettings.nudgesEnabled}
            onClick={() =>
              updateNudgeSettings({ nudgesEnabled: !nudgeSettings.nudgesEnabled })
            }
            className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-all ${
              nudgeSettings.nudgesEnabled
                ? "bg-gradient-to-r from-indigo-400 to-cyan-400 text-canvas shadow-sm shadow-indigo-500/25"
                : "border border-white/15 bg-canvas/60 text-muted"
            }`}
          >
            {nudgeSettings.nudgesEnabled ? "Active" : "Paused"}
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted">
              Idle time:{" "}
              <strong className="text-white">
                {hydrated ? formatIdleDuration(idleMinutes) : "…"}
              </strong>
            </span>
            <span className="text-muted">
              Nudge threshold:{" "}
              <strong className="text-indigo-200">
                {formatIdleDuration(nudgeSettings.inactivityMinutes)}
              </strong>
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-400 transition-all duration-300"
              style={{ width: `${idlePct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-muted">Nudge after:</span>
            {IDLE_PRESETS.map((preset) => {
              const active = nudgeSettings.inactivityMinutes === preset.minutes;
              return (
                <button
                  key={preset.minutes}
                  type="button"
                  onClick={() =>
                    updateNudgeSettings({ inactivityMinutes: preset.minutes })
                  }
                  className={`rounded-xl border px-3 py-1 text-xs font-medium transition-all ${
                    active
                      ? "border-indigo-400/60 bg-indigo-500/25 text-white shadow-sm shadow-indigo-500/20"
                      : "border-white/10 bg-canvas/50 text-muted hover:border-white/20 hover:text-white"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => void sendTestReminder()}
              className="text-muted underline-offset-4 hover:text-white hover:underline"
            >
              Test reminder
            </button>
            <span className="text-muted/40">·</span>
            <button
              type="button"
              onClick={() => void sendTestNudge()}
              className="text-muted underline-offset-4 hover:text-white hover:underline"
            >
              Test idle nudge
            </button>
          </div>
        </div>
      </section>

      {/* Reminders list */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold text-white">Scheduled reminders</h2>
        {reminders.length > 0 ? (
          <ul className="space-y-2.5">
            {reminders.map((reminder) => (
              <ReminderRow
                key={reminder.id}
                reminder={reminder}
                nowMs={nowMs}
                onToggle={toggleReminder}
                onPatch={patchReminder}
                onSnooze={snoozeReminder}
                onDelete={(id) => {
                  const snap = reminders.find((item) => item.id === id);
                  if (!snap) return;
                  deleteReminder(id);
                  showToast(`Deleted "${snap.title}"`, () => restoreReminder(snap));
                }}
              />
            ))}
          </ul>
        ) : hydrated ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-panel/40 px-4 py-12 text-center sm:px-6">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/25">
              <Bell className="size-6" />
            </span>
            <p className="mt-3 text-sm font-semibold text-white">No reminders yet</p>
            <p className="mt-1 text-xs text-muted">
              Try typing &ldquo;Drink water every 2 hours&rdquo; or &ldquo;Call mom at 6pm&rdquo; above.
            </p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function ReminderRow({
  reminder,
  nowMs,
  onToggle,
  onPatch,
  onSnooze,
  onDelete,
}: {
  reminder: Reminder;
  nowMs: number;
  onToggle: (id: string) => void;
  onPatch: (
    id: string,
    patch: Partial<Pick<Reminder, "title" | "enabled">>,
  ) => void;
  onSnooze: (id: string, minutes: number) => void;
  onDelete: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(reminder.title);

  function commitTitle() {
    setEditing(false);
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(reminder.title);
      return;
    }
    if (trimmed !== reminder.title) {
      onPatch(reminder.id, { title: trimmed });
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-panel/80 px-4 py-3.5 backdrop-blur-md transition-all hover:border-amber-400/30">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <button
          type="button"
          onClick={() => onToggle(reminder.id)}
          aria-label={reminder.enabled ? "Pause reminder" : "Enable reminder"}
          className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border transition-all ${
            reminder.enabled
              ? "border-amber-400/40 bg-amber-500/20 text-amber-300 shadow-sm shadow-amber-500/20"
              : "border-white/10 bg-canvas/50 text-muted"
          }`}
        >
          {reminder.enabled ? <Bell className="size-4" /> : <BellOff className="size-4" />}
        </button>

        <div className="min-w-0 flex-1">
          {editing ? (
            <input
              value={titleDraft}
              autoFocus
              onChange={(event) => setTitleDraft(event.target.value)}
              onBlur={commitTitle}
              onKeyDown={(event) => {
                if (event.key === "Enter") commitTitle();
                if (event.key === "Escape") {
                  setTitleDraft(reminder.title);
                  setEditing(false);
                }
              }}
              className="w-full rounded-lg border border-amber-400 bg-canvas px-2.5 py-1 text-sm font-medium text-white outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(reminder.title);
                setEditing(true);
              }}
              className={`block w-full truncate text-left text-sm font-semibold ${
                reminder.enabled ? "text-white" : "text-muted line-through"
              }`}
            >
              {reminder.title}
            </button>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span>{formatReminderTime(reminder.nextAt)}</span>
            <span>·</span>
            <span>{formatRepeatLabel(reminder)}</span>
            {reminder.enabled ? (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                {countdownLabel(reminder.nextAt, nowMs)}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSnooze(reminder.id, 15)}
          className="rounded-lg border border-white/10 bg-canvas/60 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-amber-400/50 hover:text-white"
        >
          +15m
        </button>
        <button
          type="button"
          onClick={() => onSnooze(reminder.id, 60)}
          className="rounded-lg border border-white/10 bg-canvas/60 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-amber-400/50 hover:text-white"
        >
          +1h
        </button>
        <button
          type="button"
          onClick={() => onDelete(reminder.id)}
          aria-label={`Delete reminder "${reminder.title}"`}
          className="rounded-lg p-1.5 text-muted transition-colors hover:bg-rose-500/15 hover:text-rose-300"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
    </li>
  );
}
