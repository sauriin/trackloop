"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Dumbbell,
  Footprints,
  Scale,
  Sparkles,
} from "lucide-react";
import { useFitness } from "@/components/fitness-provider";
import { useReminders } from "@/components/reminder-provider";
import { useTasks } from "@/components/task-provider";
import { useToast } from "@/components/toast-provider";
import { dateKey, formatDateKey } from "@/lib/fitness";
import {
  findCompleteMatch,
  parseSmartInput,
  type ParsedIntent,
} from "@/lib/smart-parser";
import { CATEGORIES, CATEGORY_DOT, type Category } from "@/lib/types";

type UndoAction = () => void;

const EXAMPLES_ALL = [
  "Review Q4 deck #office",
  "Drink water every 2 hours",
  "72.4 kg 8500 steps",
  "Push day: bench 3x8, OHP 3x10",
];

const EXAMPLES_FITNESS = [
  "72.4 kg 8500 steps",
  "Leg day: squats 4x8, RDL 3x10, calves",
  "8.2k steps yesterday",
  "done bench",
];

const EXAMPLES_REMINDERS = [
  "Drink water every 2 hours",
  "Call mom at 6pm",
  "Take vitamins daily at 8am",
  "Stretch in 30 mins",
];

export function SmartCapture({
  mode = "all",
  placeholder,
}: {
  mode?: "all" | "fitness" | "reminders";
  placeholder?: string;
}) {
  const { tasks, addTask, toggleTask, deleteTask, restoreTask } = useTasks();
  const {
    workouts,
    metrics,
    upsertWorkout,
    deleteWorkout,
    restoreWorkout,
    toggleExercise,
    mergeMetric,
    deleteMetric,
    restoreMetric,
  } = useFitness();
  const {
    reminders,
    addReminder,
    toggleReminder,
    deleteReminder,
    restoreReminder,
  } = useReminders();
  const { showToast } = useToast();

  const [text, setText] = useState("");
  const [categoryOverride, setCategoryOverride] = useState<Category | null>(null);
  const [forceTask, setForceTask] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const isEditing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if (isEditing) return;

      if (
        event.key === "/" ||
        ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k")
      ) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const parsed = useMemo(() => {
    const intents = parseSmartInput(text);
    if (forceTask && text.trim()) {
      return [
        {
          kind: "task" as const,
          raw: text.trim(),
          title: text.trim().charAt(0).toUpperCase() + text.trim().slice(1),
          description: "",
          category: categoryOverride ?? "Personal",
          categoryConfidence: categoryOverride ? ("explicit" as const) : ("default" as const),
        },
      ];
    }
    if (intents.length === 1 && intents[0].kind === "task" && categoryOverride) {
      return [
        {
          ...intents[0],
          category: categoryOverride,
          categoryConfidence: "explicit" as const,
        },
      ];
    }
    return intents;
  }, [text, categoryOverride, forceTask]);

  function handleChange(value: string) {
    setText(value);
    setCategoryOverride(null);
    setForceTask(false);
  }

  function cycleCategory(current: Category) {
    const idx = CATEGORIES.indexOf(current);
    setCategoryOverride(CATEGORIES[(idx + 1) % CATEGORIES.length]);
  }

  function applyIntent(intent: ParsedIntent): {
    summary: string;
    undo: UndoAction;
  } {
    if (intent.kind === "complete") {
      const match = findCompleteMatch(intent.query, tasks, workouts, reminders);
      if (match?.target === "task") {
        const snapshot = match.task;
        toggleTask(snapshot.id);
        return {
          summary: `Completed "${snapshot.title}"`,
          undo: () => restoreTask(snapshot),
        };
      }
      if (match?.target === "exercise") {
        const workoutId = match.workout.id;
        const exerciseId = match.exerciseId;
        toggleExercise(workoutId, exerciseId);
        return {
          summary: `Ticked "${match.exerciseName}" in ${match.workout.title}`,
          undo: () => toggleExercise(workoutId, exerciseId),
        };
      }
      if (match?.target === "reminder") {
        const snapshot = match.reminder;
        toggleReminder(snapshot.id);
        return {
          summary: `Paused reminder "${snapshot.title}"`,
          undo: () => restoreReminder(snapshot),
        };
      }
      const created = addTask({
        title: intent.raw,
        description: "",
        category: categoryOverride ?? "Personal",
      });
      return {
        summary: `Added "${created.title}" to ${created.category}`,
        undo: () => deleteTask(created.id),
      };
    }

    if (intent.kind === "reminder") {
      const created = addReminder({
        title: intent.title,
        nextAt: intent.nextAt,
        repeat: intent.repeat,
        intervalMinutes: intent.intervalMinutes,
      });
      return {
        summary: `Reminder set: "${created.title}" (${intent.scheduleLabel})`,
        undo: () => deleteReminder(created.id),
      };
    }

    if (intent.kind === "metric") {
      const { previous, next } = mergeMetric({
        date: intent.date,
        weightKg: intent.weightKg !== null ? intent.weightKg : undefined,
        steps: intent.steps !== null ? intent.steps : undefined,
      });
      const parts: string[] = [];
      if (next.weightKg != null) parts.push(`${next.weightKg} kg`);
      if (next.steps != null) parts.push(`${next.steps.toLocaleString()} steps`);
      const when = intent.date === dateKey() ? "today" : formatDateKey(intent.date);
      return {
        summary: `${previous ? "Updated" : "Logged"} ${when}: ${parts.join(" · ")}`,
        undo: () => {
          if (previous) restoreMetric(previous);
          else deleteMetric(next.date);
        },
      };
    }

    if (intent.kind === "workout") {
      const result = upsertWorkout({
        title: intent.title,
        date: intent.date,
        exercises: intent.exercises,
        notes: intent.notes,
      });
      return {
        summary:
          result.action === "updated"
            ? `Updated "${result.workout.title}" (${result.workout.exercises.length} exercises)`
            : `Logged "${result.workout.title}" (${result.workout.exercises.length} exercises)`,
        undo: () => {
          if (result.previous) restoreWorkout(result.previous);
          else deleteWorkout(result.workout.id);
        },
      };
    }

    const created = addTask({
      title: intent.title,
      description: intent.description,
      category: intent.category,
    });
    return {
      summary: `Added "${created.title}" to ${created.category}`,
      undo: () => deleteTask(created.id),
    };
  }

  function handleSubmit(event?: React.FormEvent) {
    event?.preventDefault();
    if (parsed.length === 0) return;

    const outcomes = parsed.map((intent) => applyIntent(intent));
    const undoAll: UndoAction = () => {
      for (let i = outcomes.length - 1; i >= 0; i -= 1) {
        outcomes[i].undo();
      }
    };

    const message =
      outcomes.length === 1
        ? outcomes[0].summary
        : `Saved ${outcomes.length} items (${outcomes.map((o) => o.summary).join(" · ")})`;

    showToast(message, undoAll);
    setText("");
    setCategoryOverride(null);
    setForceTask(false);
  }

  const single = parsed.length === 1 ? parsed[0] : null;
  const completeMatch =
    single?.kind === "complete"
      ? findCompleteMatch(single.query, tasks, workouts, reminders)
      : null;

  const existingMetricForSingle =
    single?.kind === "metric"
      ? metrics.find((entry) => entry.date === single.date)
      : undefined;

  const existingWorkoutForSingle =
    single?.kind === "workout"
      ? workouts.find(
          (entry) =>
            entry.date === single.date &&
            entry.title.toLowerCase() === single.title.toLowerCase(),
        )
      : undefined;

  const examples =
    mode === "fitness"
      ? EXAMPLES_FITNESS
      : mode === "reminders"
        ? EXAMPLES_REMINDERS
        : EXAMPLES_ALL;

  return (
    <section className="space-y-2.5">
      <div className="rounded-2xl bg-gradient-to-r from-indigo-500/25 via-cyan-400/20 to-violet-500/25 p-[1px] shadow-xl shadow-black/30 transition-all focus-within:from-indigo-400/60 focus-within:via-cyan-400/50 focus-within:to-violet-400/60">
        <form
          onSubmit={handleSubmit}
          className="rounded-[15px] bg-panel/90 p-3.5 backdrop-blur-xl sm:p-4"
        >
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500/30 to-cyan-500/20 text-indigo-300 ring-1 ring-indigo-400/30"
            >
              <Sparkles className="size-4" />
            </span>

            <div className="min-w-0 flex-1">
              <textarea
                ref={inputRef}
                rows={1}
                value={text}
                onChange={(event) => handleChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    handleSubmit();
                  }
                }}
                placeholder={
                  placeholder ??
                  'Type anything… "Call mom at 6pm", "Drink water every 2 hours", "72.4 kg 8500 steps", "Push day: bench 3x8"'
                }
                aria-label="Smart quick add"
                className="w-full resize-none bg-transparent py-1.5 text-sm leading-relaxed text-white outline-none placeholder:text-muted/65 sm:text-[15px]"
              />
            </div>

            <button
              type="submit"
              disabled={parsed.length === 0}
              aria-label="Save entry"
              className="mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-400 to-cyan-400 px-3.5 py-2 text-xs font-semibold text-canvas shadow-md shadow-indigo-500/20 transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <span className="hidden sm:inline">
                {single?.kind === "complete"
                  ? "Complete"
                  : single?.kind === "metric" && existingMetricForSingle
                    ? "Update"
                    : single?.kind === "workout" && existingWorkoutForSingle
                      ? "Update"
                      : "Add"}
              </span>
              <ArrowRight className="size-4" />
            </button>
          </div>

          {parsed.length > 0 ? (
            <div className="animate-float-in mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-xs">
              {single ? (
                <SinglePreview
                  intent={single}
                  completeMatch={completeMatch}
                  willMergeMetric={Boolean(existingMetricForSingle)}
                  willUpdateWorkout={Boolean(existingWorkoutForSingle)}
                  onCycleCategory={cycleCategory}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-1.5 text-muted">
                  <span className="font-medium text-slate-200">
                    {parsed.length} items detected:
                  </span>
                  {parsed.map((item, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-canvas/80 px-2.5 py-0.5 text-[11px] text-slate-200"
                    >
                      {item.kind === "task" ? (
                        <>
                          <span
                            className={`size-1.5 rounded-full ${CATEGORY_DOT[item.category]}`}
                          />
                          {item.category}: {item.title}
                        </>
                      ) : item.kind === "metric" ? (
                        <>
                          <Scale className="size-3 text-cyan-400" />
                          {item.weightKg != null ? `${item.weightKg}kg ` : ""}
                          {item.steps != null ? `${item.steps.toLocaleString()} steps` : ""}
                        </>
                      ) : item.kind === "workout" ? (
                        <>
                          <Dumbbell className="size-3 text-indigo-300" />
                          {item.title} ({item.exercises.length})
                        </>
                      ) : item.kind === "reminder" ? (
                        <>
                          <Bell className="size-3 text-amber-400" />
                          {item.title}
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="size-3 text-emerald-400" />
                          done: {item.query}
                        </>
                      )}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2 text-[11px] text-muted">
                {single && single.kind !== "task" ? (
                  <button
                    type="button"
                    onClick={() => setForceTask(true)}
                    className="rounded-md px-1.5 py-0.5 text-muted transition-colors hover:bg-white/[0.06] hover:text-slate-100"
                  >
                    Save as task instead
                  </button>
                ) : null}
                <span className="hidden sm:inline">Enter to save · Shift+Enter for new line</span>
              </div>
            </div>
          ) : (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-white/[0.05] pt-2.5">
              <span className="text-[11px] font-medium text-muted">Quick try:</span>
              {examples.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    handleChange(sample);
                    inputRef.current?.focus();
                  }}
                  className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-[11px] text-slate-300 transition-all hover:border-indigo-400/50 hover:bg-indigo-500/15 hover:text-white"
                >
                  {sample}
                </button>
              ))}
              <span className="ml-auto hidden text-[11px] text-muted/75 sm:inline">
                Press{" "}
                <kbd className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[10px]">
                  /
                </kbd>{" "}
                to jump here
              </span>
            </div>
          )}
        </form>
      </div>
    </section>
  );
}

function SinglePreview({
  intent,
  completeMatch,
  willMergeMetric,
  willUpdateWorkout,
  onCycleCategory,
}: {
  intent: ParsedIntent;
  completeMatch: ReturnType<typeof findCompleteMatch>;
  willMergeMetric: boolean;
  willUpdateWorkout: boolean;
  onCycleCategory: (current: Category) => void;
}) {
  if (intent.kind === "task") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted">Sensed task:</span>
        <button
          type="button"
          onClick={() => onCycleCategory(intent.category)}
          title="Click to switch category"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-white transition-colors hover:border-indigo-400"
        >
          <span className={`size-1.5 rounded-full ${CATEGORY_DOT[intent.category]}`} />
          {intent.category}
        </button>
        <span className="font-medium text-white">&ldquo;{intent.title}&rdquo;</span>
        {intent.description ? (
          <span className="text-muted">· {intent.description}</span>
        ) : null}
      </div>
    );
  }

  if (intent.kind === "metric") {
    const when = intent.date === dateKey() ? "Today" : formatDateKey(intent.date);
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200 ring-1 ring-cyan-400/30">
          {willMergeMetric ? "Update metrics" : "Log metrics"} · {when}
        </span>
        {intent.weightKg !== null ? (
          <span className="inline-flex items-center gap-1 text-slate-100">
            <Scale className="size-3 text-cyan-400" /> {intent.weightKg} kg
          </span>
        ) : null}
        {intent.steps !== null ? (
          <span className="inline-flex items-center gap-1 text-slate-100">
            <Footprints className="size-3 text-emerald-400" />{" "}
            {intent.steps.toLocaleString()} steps
          </span>
        ) : null}
        {intent.note ? <span className="text-muted">({intent.note})</span> : null}
      </div>
    );
  }

  if (intent.kind === "workout") {
    const when = intent.date === dateKey() ? "Today" : formatDateKey(intent.date);
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/20 px-2.5 py-0.5 text-[11px] font-medium text-violet-200 ring-1 ring-violet-400/30">
          <Dumbbell className="size-3" />
          {willUpdateWorkout ? "Update workout" : "New workout"} · {when}
        </span>
        <span className="font-medium text-white">{intent.title}:</span>
        {intent.exercises.map((ex, idx) => (
          <span
            key={idx}
            className="rounded-md border border-white/10 bg-canvas/70 px-1.5 py-0.5 text-[11px] text-slate-200"
          >
            {ex}
          </span>
        ))}
      </div>
    );
  }

  if (intent.kind === "reminder") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 ring-1 ring-amber-400/30">
          <Bell className="size-3" /> Reminder · {intent.scheduleLabel}
        </span>
        <span className="font-medium text-white">&ldquo;{intent.title}&rdquo;</span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200 ring-1 ring-emerald-400/30">
        <CheckCircle2 className="size-3" /> Complete
      </span>
      {completeMatch?.target === "task" ? (
        <span className="text-slate-100">
          Will mark task done:{" "}
          <strong className="font-semibold text-white">
            &ldquo;{completeMatch.task.title}&rdquo;
          </strong>
        </span>
      ) : completeMatch?.target === "exercise" ? (
        <span className="text-slate-100">
          Will tick{" "}
          <strong className="font-semibold text-white">
            &ldquo;{completeMatch.exerciseName}&rdquo;
          </strong>{" "}
          in {completeMatch.workout.title}
        </span>
      ) : completeMatch?.target === "reminder" ? (
        <span className="text-slate-100">
          Will pause reminder:{" "}
          <strong className="font-semibold text-white">
            &ldquo;{completeMatch.reminder.title}&rdquo;
          </strong>
        </span>
      ) : (
        <span className="text-muted">
          No open match for &ldquo;{intent.query}&rdquo; — will add as task
        </span>
      )}
    </div>
  );
}
