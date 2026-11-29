"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  BellOff,
  Check,
  Clock,
  Dumbbell,
  Footprints,
  IndianRupee,
  ListChecks,
  Plus,
  Scale,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useExpenses } from "@/components/expense-provider";
import { useFitness } from "@/components/fitness-provider";
import { ProgressRing } from "@/components/progress-ring";
import { useReminders } from "@/components/reminder-provider";
import { SmartCapture } from "@/components/smart-capture";
import { TaskItem } from "@/components/task-item";
import { useTasks, type TaskFilter } from "@/components/task-provider";
import { useToast } from "@/components/toast-provider";
import { touchActivity } from "@/lib/activity";
import { formatInr } from "@/lib/expense-parser";
import { dateKey, formatDateKey, WEEKLY_WORKOUT_GOAL, weekRange } from "@/lib/fitness";
import {
  formatIdleDuration,
  formatReminderTime,
  formatRepeatLabel,
} from "@/lib/notifications";
import { CATEGORIES, CATEGORY_DOT, EXPENSE_CATEGORY_DOT } from "@/lib/types";

const STEP_GOAL = 10_000;
type MobileSection = "all" | "tasks" | "fitness" | "expenses" | "reminders";

function greetingForHour(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function CockpitView() {
  const {
    tasks,
    filter,
    setFilter,
    counts,
    visibleTasks,
    patchTask,
    toggleTask,
    deleteTask,
    restoreTask,
    replaceTasks,
    hydrated: tasksHydrated,
    storageError: taskError,
    clearStorageError: clearTaskError,
  } = useTasks();

  const {
    workouts,
    metrics,
    mergeMetric,
    restoreMetric,
    deleteMetric,
    toggleExercise,
    patchWorkout,
    deleteWorkout,
    restoreWorkout,
    hydrated: fitnessHydrated,
    storageError: fitnessError,
    clearStorageError: clearFitnessError,
  } = useFitness();

  const {
    reminders,
    nudgeSettings,
    addReminder,
    toggleReminder,
    snoozeReminder,
    deleteReminder,
    restoreReminder,
    hydrated: remindersHydrated,
  } = useReminders();

  const {
    expenses,
    monthlyBudget,
    deleteExpense,
    restoreExpense,
    hydrated: expensesHydrated,
  } = useExpenses();

  const { showToast } = useToast();

  const [mobileSection, setMobileSection] = useState<MobileSection>("all");
  const [todayMeta, setTodayMeta] = useState({
    key: "",
    greeting: "Today",
    dateLabel: "",
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [editingWeight, setEditingWeight] = useState(false);
  const [weightDraft, setWeightDraft] = useState("");
  const [editingSteps, setEditingSteps] = useState(false);
  const [stepsDraft, setStepsDraft] = useState("");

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
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const storageError = taskError || fitnessError;
  const openCount = visibleTasks.filter((task) => !task.done).length;
  const doneCount = visibleTasks.length - openCount;
  const completionPct =
    visibleTasks.length > 0 ? Math.round((doneCount / visibleTasks.length) * 100) : 0;

  const todayMetric = todayMeta.key
    ? metrics.find((entry) => entry.date === todayMeta.key)
    : undefined;

  const week = weekRange();
  const weekWorkoutCount = workouts.filter(
    (entry) => entry.date >= week.start && entry.date <= week.end,
  ).length;
  const recentWorkouts = workouts.slice(0, 2);

  const stepPct =
    todayMetric?.steps != null
      ? Math.min(100, Math.round((todayMetric.steps / STEP_GOAL) * 100))
      : 0;

  const lastActivityMs = Date.parse(nudgeSettings.lastActivityAt);
  const idleMinutes = Number.isFinite(lastActivityMs)
    ? Math.max(0, Math.floor((nowMs - lastActivityMs) / 60_000))
    : 0;

  const handleDeleteTask = useCallback(
    (id: string) => {
      const snapshot = tasks.find((task) => task.id === id);
      if (!snapshot) return;
      deleteTask(id);
      showToast(`Deleted "${snapshot.title}"`, () => restoreTask(snapshot));
    },
    [tasks, deleteTask, restoreTask, showToast],
  );

  function clearCompletedTasks() {
    const completed = tasks.filter((task) => task.done);
    if (completed.length === 0) return;
    const previous = [...tasks];
    const remaining = tasks.filter((task) => !task.done);
    void replaceTasks(remaining);
    showToast(
      `Cleared ${completed.length} completed task${completed.length === 1 ? "" : "s"}`,
      () => void replaceTasks(previous),
    );
  }

  function commitWeight() {
    setEditingWeight(false);
    if (!todayMeta.key) return;
    const val = weightDraft.trim() ? Number(weightDraft.replace(",", ".")) : null;
    if (val === null || !Number.isFinite(val) || val <= 0) return;
    const rounded = Math.round(val * 10) / 10;
    const { previous } = mergeMetric({ date: todayMeta.key, weightKg: rounded });
    showToast(`Weight updated: ${rounded} kg`, () => {
      if (previous) restoreMetric(previous);
      else deleteMetric(todayMeta.key);
    });
  }

  function commitSteps() {
    setEditingSteps(false);
    if (!todayMeta.key) return;
    const val = stepsDraft.trim() ? Number(stepsDraft) : null;
    if (val === null || !Number.isInteger(val) || val < 0) return;
    const { previous } = mergeMetric({ date: todayMeta.key, steps: val });
    showToast(`Steps updated: ${val.toLocaleString()}`, () => {
      if (previous) restoreMetric(previous);
      else deleteMetric(todayMeta.key);
    });
  }

  function bumpSteps(delta: number) {
    if (!todayMeta.key) return;
    const current = todayMetric?.steps ?? 0;
    const next = current + delta;
    const { previous } = mergeMetric({ date: todayMeta.key, steps: next });
    showToast(`Steps: ${next.toLocaleString()} (+${delta.toLocaleString()})`, () => {
      if (previous) restoreMetric(previous);
      else deleteMetric(todayMeta.key);
    });
  }

  function addQuickReminder(
    title: string,
    offsetMinutes: number,
    repeat: "once" | "interval",
  ) {
    const nextAt = new Date(Date.now() + offsetMinutes * 60_000).toISOString();
    const created = addReminder({
      title,
      nextAt,
      repeat,
      intervalMinutes: repeat === "interval" ? offsetMinutes : undefined,
    });
    showToast(`Reminder set: "${created.title}"`, () => deleteReminder(created.id));
  }

  const filterTabs: { id: TaskFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    ...CATEGORIES.map((category) => ({
      id: category,
      label: category,
      count: counts[category],
    })),
  ];

  const showTasks = mobileSection === "all" || mobileSection === "tasks";
  const showFitness = mobileSection === "all" || mobileSection === "fitness";
  const showExpenses = mobileSection === "all" || mobileSection === "expenses";
  const showReminders = mobileSection === "all" || mobileSection === "reminders";

  const monthPrefix = todayMeta.key ? todayMeta.key.slice(0, 7) : "";
  const monthSpend = expenses
    .filter(
      (item) =>
        item.kind === "debit" && (!monthPrefix || item.date.startsWith(monthPrefix)),
    )
    .reduce((sum, item) => sum + item.amount, 0);
  const todaySpend = todayMeta.key
    ? expenses
        .filter((item) => item.date === todayMeta.key && item.kind === "debit")
        .reduce((sum, item) => sum + item.amount, 0)
    : 0;
  const budgetPct = Math.min(
    100,
    Math.round((monthSpend / Math.max(1, monthlyBudget)) * 100),
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Hero Greeting + Completion Ring */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          {todayMeta.dateLabel ? (
            <p className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-muted">
              <Sparkles className="size-3 text-amber-300" />
              {todayMeta.dateLabel}
            </p>
          ) : null}
          <h1
            className="mt-2 bg-clip-text text-2xl font-extrabold tracking-tight text-transparent sm:text-3xl"
            style={{
              backgroundImage:
                "linear-gradient(95deg, #ffffff 10%, var(--brand-from) 58%, var(--brand-to) 100%)",
            }}
          >
            {todayMeta.greeting}
          </h1>
        </div>

        {tasksHydrated && visibleTasks.length > 0 ? (
          <div className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-panel/80 px-3.5 py-2 backdrop-blur-md">
            <ProgressRing percent={completionPct} size={42} stroke={4} label={`${completionPct}%`} />
            <div className="text-xs">
              <p className="font-semibold text-white">Daily progress</p>
              <p className="text-muted">
                {doneCount} of {visibleTasks.length} done
              </p>
            </div>
          </div>
        ) : null}
      </div>

      {/* Unified Smart Input */}
      <SmartCapture mode="all" />

      {/* Mobile/Tablet Quick Section Focus Switcher */}
      <div
        role="tablist"
        aria-label="Cockpit sections"
        className="grid grid-cols-5 gap-1 rounded-2xl border border-white/[0.08] bg-panel/80 p-1 lg:hidden"
      >
        {(
          [
            { id: "all", label: "All" },
            { id: "tasks", label: `Tasks` },
            { id: "fitness", label: "Fit" },
            { id: "expenses", label: "Spend" },
            { id: "reminders", label: "Alerts" },
          ] as { id: MobileSection; label: string }[]
        ).map((tab) => {
          const active = mobileSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMobileSection(tab.id)}
              className={`truncate rounded-xl px-2 py-1.5 text-xs font-semibold transition-all ${
                active
                  ? "brand-soft text-white"
                  : "text-muted hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {storageError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300"
        >
          <span>{storageError}</span>
          <button
            type="button"
            onClick={() => {
              clearTaskError();
              clearFitnessError();
            }}
            aria-label="Dismiss storage error"
            className="rounded p-1 text-rose-300 hover:bg-rose-500/20"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      {/* Responsive Two-Column Bento Cockpit */}
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[1.2fr_1fr] lg:gap-6">
        {/* LEFT COLUMN: Tasks (Rose/Coral accent) */}
        <section
          className={`${
            showTasks ? "block" : "hidden lg:block"
          } min-w-0 space-y-4 rounded-2xl border border-white/[0.08] border-t-rose-400/30 bg-panel/75 p-4 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-5`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-white">
                <span className="size-2 rounded-full bg-rose-400" />
                Tasks
              </h2>
              <p className="text-xs text-muted">
                {tasksHydrated
                  ? `${openCount} open · ${doneCount} completed`
                  : "Loading…"}
              </p>
            </div>
            {doneCount > 0 ? (
              <button
                type="button"
                onClick={clearCompletedTasks}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-white/20 hover:text-white"
              >
                Clear done ({doneCount})
              </button>
            ) : null}
          </div>

          <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
            {filterTabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all ${
                    active
                      ? "brand-soft text-white"
                      : "border-white/[0.08] bg-canvas/50 text-muted hover:border-white/20 hover:text-slate-100"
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
            <ul className="space-y-2">
              {visibleTasks.map((task) => (
                <TaskItem
                  key={task.id}
                  task={task}
                  onToggle={toggleTask}
                  onPatch={patchTask}
                  onDelete={handleDeleteTask}
                />
              ))}
            </ul>
          ) : tasksHydrated ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-canvas/40 px-4 py-10 text-center">
              <ListChecks className="mx-auto size-6 text-rose-300" />
              <p className="mt-2.5 text-sm font-medium text-white">No tasks here</p>
              <p className="mt-1 text-xs text-muted">
                Type anything above — category is sensed automatically.
              </p>
            </div>
          ) : null}
        </section>

        {/* RIGHT COLUMN: Live Fitness (Teal/Emerald) + Reminders (Amber) */}
        <div className="min-w-0 space-y-5 lg:space-y-6">
          {/* Fitness Live Card */}
          <section
            className={`${
              showFitness ? "block" : "hidden lg:block"
            } space-y-4 rounded-2xl border border-white/[0.08] border-t-teal-400/35 bg-panel/75 p-4 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-5`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-white">
                <Dumbbell className="size-4 text-teal-300" />
                Fitness today
              </h2>
              <Link
                href="/fitness"
                className="text-xs font-semibold text-teal-300 hover:text-white"
              >
                Full log →
              </Link>
            </div>

            {/* Responsive Weight & Steps Grid */}
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <div className="rounded-xl border border-teal-400/20 bg-gradient-to-br from-teal-500/15 via-panel to-panel p-3.5">
                <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted">
                  <span>Weight</span>
                  <Scale className="size-3.5 text-teal-300" />
                </div>
                {editingWeight ? (
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    autoFocus
                    value={weightDraft}
                    onChange={(event) => setWeightDraft(event.target.value)}
                    onBlur={commitWeight}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") commitWeight();
                      if (event.key === "Escape") setEditingWeight(false);
                    }}
                    placeholder="72.4"
                    className="mt-1.5 w-full rounded-lg border border-teal-400 bg-canvas px-2 py-1 text-sm font-bold text-white outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setWeightDraft(
                        todayMetric?.weightKg != null ? String(todayMetric.weightKg) : "",
                      );
                      setEditingWeight(true);
                    }}
                    title="Click to update weight"
                    className="mt-1.5 block text-left text-lg font-bold tabular-nums text-white hover:text-teal-200"
                  >
                    {fitnessHydrated
                      ? todayMetric?.weightKg != null
                        ? `${todayMetric.weightKg} kg`
                        : "Tap to log"
                      : "…"}
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-emerald-400/20 bg-gradient-to-br from-emerald-500/15 via-panel to-panel p-3.5">
                <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted">
                  <span>Steps</span>
                  <Footprints className="size-3.5 text-emerald-300" />
                </div>
                {editingSteps ? (
                  <input
                    type="number"
                    step="1"
                    min="0"
                    autoFocus
                    value={stepsDraft}
                    onChange={(event) => setStepsDraft(event.target.value)}
                    onBlur={commitSteps}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") commitSteps();
                      if (event.key === "Escape") setEditingSteps(false);
                    }}
                    placeholder="8500"
                    className="mt-1.5 w-full rounded-lg border border-emerald-400 bg-canvas px-2 py-1 text-sm font-bold text-white outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setStepsDraft(
                        todayMetric?.steps != null ? String(todayMetric.steps) : "",
                      );
                      setEditingSteps(true);
                    }}
                    title="Click to set steps"
                    className="mt-1.5 block text-left text-lg font-bold tabular-nums text-white hover:text-emerald-200"
                  >
                    {fitnessHydrated
                      ? todayMetric?.steps != null
                        ? todayMetric.steps.toLocaleString()
                        : "0"
                      : "…"}
                  </button>
                )}
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all"
                    style={{ width: `${stepPct}%` }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => bumpSteps(1000)}
                    className="rounded-md border border-white/10 bg-canvas/60 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 hover:border-emerald-400/50"
                  >
                    +1k
                  </button>
                  <button
                    type="button"
                    onClick={() => bumpSteps(2500)}
                    className="rounded-md border border-white/10 bg-canvas/60 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 hover:border-emerald-400/50"
                  >
                    +2.5k
                  </button>
                  <Link
                    href="/fitness"
                    className="ml-auto text-[11px] font-medium text-emerald-300 hover:text-white"
                  >
                    Live walk →
                  </Link>
                </div>
              </div>
            </div>

            {/* Weekly workouts inline */}
            <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-200">
                  This week: {weekWorkoutCount} / {WEEKLY_WORKOUT_GOAL} workouts
                </span>
                <div className="flex w-20 gap-1">
                  {Array.from({ length: WEEKLY_WORKOUT_GOAL }, (_, idx) => (
                    <span
                      key={idx}
                      className={`h-1.5 flex-1 rounded-full ${
                        idx < weekWorkoutCount
                          ? "bg-gradient-to-r from-teal-400 to-emerald-400"
                          : "bg-white/10"
                      }`}
                    />
                  ))}
                </div>
              </div>

              {recentWorkouts.length > 0 ? (
                <ul className="space-y-2">
                  {recentWorkouts.map((workout) => (
                    <li
                      key={workout.id}
                      className="rounded-xl border border-white/[0.07] bg-canvas/55 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">
                            {workout.title}
                          </p>
                          <p className="text-[11px] text-muted">
                            {formatDateKey(workout.date)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const snap = workout;
                            deleteWorkout(workout.id);
                            showToast(`Deleted "${snap.title}"`, () =>
                              restoreWorkout(snap),
                            );
                          }}
                          aria-label={`Delete workout "${workout.title}"`}
                          className="rounded-md p-1.5 text-muted hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {workout.exercises.map((ex) => (
                          <li key={ex.id}>
                            <button
                              type="button"
                              onClick={() => toggleExercise(workout.id, ex.id)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] transition-colors ${
                                ex.done
                                  ? "border-teal-400/35 bg-teal-500/15 text-teal-200 line-through"
                                  : "border-white/10 bg-panel/80 text-slate-200 hover:border-teal-400/50"
                              }`}
                            >
                              <Check className="size-2.5" strokeWidth={3} />
                              {ex.name}
                            </button>
                          </li>
                        ))}
                      </ul>
                      <InlineAddExercise
                        onAdd={(name) =>
                          patchWorkout(workout.id, { addExercise: name })
                        }
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted">
                  Type e.g. &ldquo;Push day: bench 3x8, dips&rdquo; above to log a session.
                </p>
              )}
            </div>
          </section>

          {/* Expenses Live Card (HDFC / GPay / INR) */}
          <section
            className={`${
              showExpenses ? "block" : "hidden lg:block"
            } space-y-3.5 rounded-2xl border border-white/[0.08] border-t-emerald-400/35 bg-panel/75 p-4 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-5`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-white">
                <IndianRupee className="size-4 text-emerald-300" />
                Expenses (INR)
              </h2>
              <Link
                href="/expenses"
                className="text-xs font-semibold text-emerald-300 hover:text-white"
              >
                Auto-connect HDFC / GPay →
              </Link>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/20 bg-gradient-to-br from-emerald-500/12 via-panel to-panel p-3.5">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                  This month
                </p>
                <p className="mt-0.5 text-lg font-bold tabular-nums text-white">
                  {expensesHydrated ? formatInr(monthSpend) : "…"}{" "}
                  <span className="text-xs font-normal text-muted">
                    / {formatInr(monthlyBudget)}
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  Today: {formatInr(todaySpend)}
                </p>
              </div>
              <ProgressRing
                percent={budgetPct}
                size={44}
                stroke={4}
                fromColor={budgetPct > 90 ? "#fb7185" : "#34d399"}
                toColor={budgetPct > 90 ? "#f59e0b" : "#2dd4bf"}
                label={`${budgetPct}%`}
              />
            </div>

            {expenses.length > 0 ? (
              <ul className="space-y-1.5">
                {expenses.slice(0, 3).map((expense) => (
                  <li
                    key={expense.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-canvas/55 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`size-2 shrink-0 rounded-full ${EXPENSE_CATEGORY_DOT[expense.category]}`}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-white">
                          {expense.merchant}
                        </p>
                        <p className="text-[10px] text-muted">
                          {expense.category}
                          {expense.source !== "manual"
                            ? ` · ${expense.source.toUpperCase()}`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`text-xs font-bold tabular-nums ${
                          expense.kind === "credit" ? "text-emerald-300" : "text-white"
                        }`}
                      >
                        {expense.kind === "credit" ? "+" : "-"}
                        {formatInr(expense.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const snap = expense;
                          deleteExpense(expense.id);
                          showToast(
                            `Deleted ${formatInr(snap.amount)} · ${snap.merchant}`,
                            () => restoreExpense(snap),
                          );
                        }}
                        aria-label={`Delete expense "${expense.merchant}"`}
                        className="rounded-md p-1 text-muted hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : expensesHydrated ? (
              <p className="text-xs text-muted">
                No expenses yet — connect HDFC / GPay alerts or type e.g. &ldquo;₹450 swiggy&rdquo; above.
              </p>
            ) : null}
          </section>

          {/* Reminders & Idle Guard Card */}
          <section
            className={`${
              showReminders ? "block" : "hidden lg:block"
            } space-y-3.5 rounded-2xl border border-white/[0.08] border-t-amber-400/35 bg-panel/75 p-4 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-5`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-white">
                <Bell className="size-4 text-amber-300" />
                Reminders
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    touchActivity();
                    showToast("Activity check-in updated");
                  }}
                  title="Reset inactivity timer"
                  className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-canvas/60 px-2.5 py-0.5 text-[11px] text-muted transition-colors hover:border-amber-400/50 hover:text-white"
                >
                  <Clock className="size-3 text-amber-300" />
                  Idle {remindersHydrated ? formatIdleDuration(idleMinutes) : "…"}
                </button>
                <Link
                  href="/reminders"
                  className="text-xs font-semibold text-amber-300 hover:text-white"
                >
                  Manage →
                </Link>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => addQuickReminder("Drink water", 120, "interval")}
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-canvas/55 px-2.5 py-1 text-[11px] text-slate-200 transition-colors hover:border-amber-400/50"
              >
                <Plus className="size-3 text-amber-300" /> Water every 2h
              </button>
              <button
                type="button"
                onClick={() => addQuickReminder("Stretch & posture", 30, "once")}
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-canvas/55 px-2.5 py-1 text-[11px] text-slate-200 transition-colors hover:border-amber-400/50"
              >
                <Plus className="size-3 text-amber-300" /> Stretch in 30m
              </button>
            </div>

            {reminders.length > 0 ? (
              <ul className="space-y-2">
                {reminders.slice(0, 5).map((reminder) => (
                  <li
                    key={reminder.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-canvas/55 px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleReminder(reminder.id)}
                        aria-label={reminder.enabled ? "Pause reminder" : "Enable reminder"}
                        className={`grid size-7 shrink-0 place-items-center rounded-lg ${
                          reminder.enabled
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-white/[0.05] text-muted"
                        }`}
                      >
                        {reminder.enabled ? (
                          <Bell className="size-3.5" />
                        ) : (
                          <BellOff className="size-3.5" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <p
                          className={`truncate text-xs font-semibold ${
                            reminder.enabled ? "text-white" : "text-muted line-through"
                          }`}
                        >
                          {reminder.title}
                        </p>
                        <p className="text-[11px] text-muted">
                          {formatReminderTime(reminder.nextAt)} ·{" "}
                          {formatRepeatLabel(reminder)}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          snoozeReminder(reminder.id, 30);
                          showToast(`Snoozed "${reminder.title}" 30m`);
                        }}
                        className="rounded-md border border-white/10 px-1.5 py-0.5 text-[10px] text-muted hover:text-white"
                      >
                        +30m
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const snap = reminder;
                          deleteReminder(reminder.id);
                          showToast(`Deleted "${snap.title}"`, () =>
                            restoreReminder(snap),
                          );
                        }}
                        aria-label={`Delete reminder "${reminder.title}"`}
                        className="rounded-md p-1 text-muted hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : remindersHydrated ? (
              <p className="text-xs text-muted">
                No scheduled reminders — tap a chip above or type e.g. &ldquo;Call mom at 6pm&rdquo;.
              </p>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}

function InlineAddExercise({ onAdd }: { onAdd: (name: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const trimmed = value.trim();
        if (!trimmed) return;
        onAdd(trimmed);
        setValue("");
      }}
      className="mt-2"
    >
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="+ Add exercise & Enter"
        className="w-full rounded-lg border border-transparent bg-panel/80 px-2.5 py-1 text-[11px] text-slate-200 outline-none placeholder:text-muted/60 focus:border-teal-400"
      />
    </form>
  );
}
