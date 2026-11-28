"use client";

import { useCallback, useState } from "react";
import { Dumbbell, Flame, Plus, X } from "lucide-react";
import { useFitness } from "@/components/fitness-provider";
import { MetricsPanel } from "@/components/metrics-panel";
import { SmartCapture } from "@/components/smart-capture";
import { useToast } from "@/components/toast-provider";
import { WorkoutForm } from "@/components/workout-form";
import { WorkoutItem } from "@/components/workout-item";
import { formatWeekRange, WEEKLY_WORKOUT_GOAL, weekRange } from "@/lib/fitness";
import type { WorkoutDraft } from "@/lib/types";

export function FitnessView() {
  const {
    workouts,
    addWorkout,
    updateWorkout,
    patchWorkout,
    toggleExercise,
    deleteWorkout,
    restoreWorkout,
    hydrated,
    storageError,
    clearStorageError,
  } = useFitness();
  const { showToast } = useToast();
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const week = weekRange();
  const weekCount = workouts.filter(
    (workout) => workout.date >= week.start && workout.date <= week.end,
  ).length;
  const goalPct = Math.min(100, Math.round((weekCount / WEEKLY_WORKOUT_GOAL) * 100));
  const editingWorkout = workouts.find((workout) => workout.id === editingId);

  const closeForm = useCallback(() => {
    setCreating(false);
    setEditingId(null);
  }, []);

  const openCreate = useCallback(() => {
    setCreating(true);
    setEditingId(null);
  }, []);

  const openEdit = useCallback((id: string) => {
    setCreating(false);
    setEditingId(id);
  }, []);

  const handleCreate = useCallback(
    (draft: WorkoutDraft) => {
      addWorkout(draft);
      setCreating(false);
    },
    [addWorkout],
  );

  const handleUpdate = useCallback(
    (draft: WorkoutDraft) => {
      if (editingId) updateWorkout(editingId, draft);
      setEditingId(null);
    },
    [editingId, updateWorkout],
  );

  const handleDelete = useCallback(
    (id: string) => {
      const snapshot = workouts.find((item) => item.id === id);
      if (!snapshot) return;
      deleteWorkout(id);
      setEditingId((current) => (current === id ? null : current));
      showToast(`Deleted "${snapshot.title}"`, () => restoreWorkout(snapshot));
    },
    [workouts, deleteWorkout, restoreWorkout, showToast],
  );

  return (
    <div className="mx-auto w-full max-w-4xl space-y-7">
      <header className="rounded-2xl border border-white/[0.08] bg-gradient-to-br from-indigo-500/15 via-panel/85 to-cyan-500/10 p-5 backdrop-blur-xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-300">
              <Dumbbell className="size-3.5" /> Fitness
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Weekly momentum
            </h1>
            <p className="mt-1 text-sm text-muted">
              {hydrated
                ? `${weekCount} of ${WEEKLY_WORKOUT_GOAL} workouts · ${formatWeekRange(
                    week.start,
                    week.end,
                  )}`
                : "Loading workouts…"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hydrated && weekCount >= WEEKLY_WORKOUT_GOAL ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/30">
                <Flame className="size-3.5" /> Weekly goal hit
              </span>
            ) : null}
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12]"
            >
              <Plus className="size-3.5" strokeWidth={2.5} />
              Log workout
            </button>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <div className="flex flex-1 gap-2" aria-hidden>
            {Array.from({ length: WEEKLY_WORKOUT_GOAL }, (_, index) => (
              <span
                key={index}
                className={`h-2 flex-1 rounded-full transition-all ${
                  index < weekCount
                    ? "bg-gradient-to-r from-indigo-400 via-cyan-400 to-emerald-400 shadow-sm shadow-indigo-500/40"
                    : "bg-white/10"
                }`}
              />
            ))}
          </div>
          <span className="text-xs font-semibold tabular-nums text-slate-200">
            {goalPct}%
          </span>
        </div>
      </header>

      <SmartCapture
        mode="fitness"
        placeholder='Type to log or update… "72.4 kg 8500 steps", "Push day: bench 3x8, dips", "done bench"'
      />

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

      {creating ? (
        <WorkoutForm onSave={handleCreate} onCancel={closeForm} />
      ) : null}

      {editingWorkout ? (
        <WorkoutForm
          key={editingWorkout.id}
          workout={editingWorkout}
          onSave={handleUpdate}
          onCancel={closeForm}
        />
      ) : null}

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-white">Workouts</h2>
          <p className="mt-0.5 text-xs text-muted">
            Tick exercises off, rename inline, or add exercises right on the card.
          </p>
        </div>

        {workouts.length > 0 ? (
          <ul className="space-y-2.5">
            {workouts.map((workout) => (
              <WorkoutItem
                key={workout.id}
                workout={workout}
                onToggleExercise={toggleExercise}
                onPatch={patchWorkout}
                onEdit={openEdit}
                onDelete={handleDelete}
              />
            ))}
          </ul>
        ) : hydrated ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-panel/40 px-4 py-10 text-center sm:px-6 sm:py-12">
            <Dumbbell className="mx-auto size-7 text-indigo-300" />
            <p className="mt-3 text-sm font-semibold text-white">No workouts yet</p>
            <p className="mt-1 text-xs text-muted">
              Try typing &ldquo;Push day: bench 3x8, OHP 3x10, dips&rdquo; in the bar above.
            </p>
          </div>
        ) : null}
      </section>

      <MetricsPanel />
    </div>
  );
}
