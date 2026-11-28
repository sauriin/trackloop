"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Check,
  Dumbbell,
  Footprints,
  ListChecks,
  Scale,
  Sparkles,
  X,
} from "lucide-react";
import { useFitness } from "@/components/fitness-provider";
import { useReminders } from "@/components/reminder-provider";
import { SmartCapture } from "@/components/smart-capture";
import { TaskItem } from "@/components/task-item";
import { useTasks, type TaskFilter } from "@/components/task-provider";
import { dateKey, WEEKLY_WORKOUT_GOAL, weekRange } from "@/lib/fitness";
import { formatReminderTime } from "@/lib/notifications";
import { CATEGORIES, CATEGORY_DOT } from "@/lib/types";

const STEP_GOAL = 10_000;

function greetingForHour(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function TasksView() {
  const {
    filter,
    setFilter,
    counts,
    visibleTasks,
    patchTask,
    toggleTask,
    deleteTask,
    hydrated,
    storageError,
    clearStorageError,
  } = useTasks();

  const {
    workouts,
    metrics,
    toggleExercise,
    hydrated: fitnessHydrated,
  } = useFitness();

  const {
    reminders,
    nudgeSettings,
    hydrated: remindersHydrated,
  } = useReminders();

  const [todayMeta, setTodayMeta] = useState<{
    key: string;
    greeting: string;
    dateLabel: string;
  }>({ key: "", greeting: "Today", dateLabel: "" });

  useEffect(() => {
    const now = new Date();
    setTodayMeta({
      key: dateKey(now),
      greeting: greetingForHour(now.getHours()),
      dateLabel: now.toLocaleDateString(undefined, {
        weekday: "long",
        month: "short",
        day: "numeric",
      }),
    });
  }, []);

  const heading = filter === "all" ? todayMeta.greeting : filter;
  const openCount = visibleTasks.filter((task) => !task.done).length;
  const doneCount = visibleTasks.length - openCount;
  const completionPct =
    visibleTasks.length > 0 ? Math.round((doneCount / visibleTasks.length) * 100) : 0;

  const todayMetric = todayMeta.key
    ? metrics.find((entry) => entry.date === todayMeta.key)
    : undefined;
  const todayWorkout = todayMeta.key
    ? workouts.find((entry) => entry.date === todayMeta.key)
    : undefined;
  const nextReminder = reminders.find((entry) => entry.enabled);

  const week = weekRange();
  const weekWorkoutCount = workouts.filter(
    (entry) => entry.date >= week.start && entry.date <= week.end,
  ).length;

  const stepPct =
    todayMetric?.steps != null
      ? Math.min(100, Math.round((todayMetric.steps / STEP_GOAL) * 100))
      : 0;

  const handleDelete = useCallback(
    (id: string, title: string) => {
      if (!window.confirm(`Delete "${title}"?`)) return;
      deleteTask(id);
    },
    [deleteTask],
  );

  const filterTabs: { id: TaskFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    ...CATEGORIES.map((category) => ({
      id: category,
      label: category,
      count: counts[category],
    })),
  ];

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {todayMeta.dateLabel ? (
            <p className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-muted">
              <Sparkles className="size-3 text-indigo-400" />
              {todayMeta.dateLabel}
            </p>
          ) : null}
          <h1 className="mt-2 truncate bg-gradient-to-r from-white via-slate-100 to-indigo-200 bg-clip-text text-2xl font-bold tracking-tight text-transparent sm:text-3xl">
            {heading}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {hydrated
              ? `${openCount} open · ${doneCount} completed`
              : "Loading your workspace…"}
          </p>
        </div>

        {hydrated && visibleTasks.length > 0 ? (
          <div className="min-w-[170px] rounded-xl border border-white/[0.08] bg-panel/70 px-3.5 py-2.5 backdrop-blur-md">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted">Progress</span>
              <span className="font-semibold tabular-nums text-white">
                {completionPct}%
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-cyan-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
          </div>
        ) : null}
      </header>

      <SmartCapture mode="all" />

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

      {/* Bento Pulse Cards */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/fitness"
          className="group rounded-2xl border border-white/[0.08] bg-gradient-to-br from-cyan-500/10 via-panel/80 to-panel/90 p-3.5 backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-cyan-400/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Weight today
            </span>
            <span className="grid size-7 place-items-center rounded-lg bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/25">
              <Scale className="size-3.5" />
            </span>
          </div>
          <p className="mt-2 text-lg font-bold tabular-nums text-white">
            {fitnessHydrated
              ? todayMetric?.weightKg != null
                ? `${todayMetric.weightKg} kg`
                : "Not logged"
              : "…"}
          </p>
          <p className="mt-0.5 text-[11px] text-muted group-hover:text-cyan-200/80">
            Type e.g. &ldquo;72.4 kg&rdquo; above
          </p>
        </Link>

        <Link
          href="/fitness"
          className="group rounded-2xl border border-white/[0.08] bg-gradient-to-br from-emerald-500/10 via-panel/80 to-panel/90 p-3.5 backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-emerald-400/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Steps today
            </span>
            <span className="grid size-7 place-items-center rounded-lg bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25">
              <Footprints className="size-3.5" />
            </span>
          </div>
          <p className="mt-2 text-lg font-bold tabular-nums text-white">
            {fitnessHydrated
              ? todayMetric?.steps != null
                ? todayMetric.steps.toLocaleString()
                : "Not logged"
              : "…"}
          </p>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-300"
              style={{ width: `${stepPct}%` }}
            />
          </div>
        </Link>

        <Link
          href="/fitness"
          className="group rounded-2xl border border-white/[0.08] bg-gradient-to-br from-violet-500/10 via-panel/80 to-panel/90 p-3.5 backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-violet-400/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Weekly workouts
            </span>
            <span className="grid size-7 place-items-center rounded-lg bg-violet-500/15 text-violet-300 ring-1 ring-violet-400/25">
              <Dumbbell className="size-3.5" />
            </span>
          </div>
          <p className="mt-2 text-lg font-bold tabular-nums text-white">
            {fitnessHydrated ? `${weekWorkoutCount} / ${WEEKLY_WORKOUT_GOAL}` : "…"}
          </p>
          <div className="mt-1.5 flex gap-1">
            {Array.from({ length: WEEKLY_WORKOUT_GOAL }, (_, idx) => (
              <span
                key={idx}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  idx < weekWorkoutCount
                    ? "bg-gradient-to-r from-indigo-400 to-violet-400"
                    : "bg-white/10"
                }`}
              />
            ))}
          </div>
        </Link>

        <Link
          href="/reminders"
          className="group rounded-2xl border border-white/[0.08] bg-gradient-to-br from-amber-500/10 via-panel/80 to-panel/90 p-3.5 backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-amber-400/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Next reminder
            </span>
            <span className="grid size-7 place-items-center rounded-lg bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/25">
              <Bell className="size-3.5" />
            </span>
          </div>
          <p className="mt-2 truncate text-sm font-semibold text-white">
            {remindersHydrated
              ? nextReminder
                ? nextReminder.title
                : nudgeSettings.nudgesEnabled
                  ? `Idle nudge (${nudgeSettings.inactivityMinutes}m)`
                  : "None active"
              : "…"}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-muted">
            {remindersHydrated && nextReminder
              ? formatReminderTime(nextReminder.nextAt)
              : "Auto-reminds when idle"}
          </p>
        </Link>
      </section>

      {todayWorkout ? (
        <section className="rounded-2xl border border-indigo-400/25 bg-gradient-to-r from-indigo-500/10 via-panel/85 to-violet-500/10 p-4 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-200">
              <Dumbbell className="size-3.5 text-indigo-300" />
              Today&apos;s workout · {todayWorkout.title}
            </p>
            <Link
              href="/fitness"
              className="text-xs font-medium text-indigo-300 hover:text-white"
            >
              Open fitness →
            </Link>
          </div>
          <ul className="mt-3 flex flex-wrap gap-2">
            {todayWorkout.exercises.map((exercise) => (
              <li key={exercise.id}>
                <button
                  type="button"
                  onClick={() => toggleExercise(todayWorkout.id, exercise.id)}
                  role="checkbox"
                  aria-checked={exercise.done}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all ${
                    exercise.done
                      ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-200 line-through"
                      : "border-white/10 bg-canvas/60 text-slate-100 hover:border-indigo-400/50"
                  }`}
                >
                  <Check
                    className={`size-3.5 ${exercise.done ? "text-emerald-300" : "text-muted/50"}`}
                    strokeWidth={3}
                  />
                  {exercise.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Inline category filter strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        {filterTabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                active
                  ? "border-indigo-400/50 bg-indigo-500/25 text-white shadow-sm shadow-indigo-500/20"
                  : "border-white/[0.08] bg-panel/60 text-muted hover:border-white/20 hover:text-slate-100"
              }`}
            >
              {tab.id !== "all" ? (
                <span className={`size-1.5 rounded-full ${CATEGORY_DOT[tab.id]}`} />
              ) : null}
              <span>{tab.label}</span>
              {tab.count > 0 ? (
                <span className="rounded bg-white/10 px-1 text-[10px] tabular-nums">
                  {tab.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {visibleTasks.length > 0 ? (
        <ul className="space-y-2.5">
          {visibleTasks.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              onToggle={toggleTask}
              onPatch={patchTask}
              onDelete={handleDelete}
            />
          ))}
        </ul>
      ) : hydrated ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-panel/40 px-4 py-12 text-center backdrop-blur-sm sm:px-6 sm:py-16">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-400/25">
            <ListChecks className="size-6" />
          </span>
          <p className="mt-3 text-sm font-semibold text-white">Clean slate</p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted">
            Type anything in the bar above — tasks get auto-categorized, workouts split into checklists, weight &amp; steps update today, and reminders schedule themselves.
          </p>
        </div>
      ) : null}
    </div>
  );
}
