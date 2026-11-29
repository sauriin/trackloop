"use client";

import { useCallback, useState } from "react";
import { Dumbbell, Flame, Plus, X } from "lucide-react";
import { useFitness } from "@/components/fitness-provider";
import { MetricsPanel } from "@/components/metrics-panel";
import { ProgressRing } from "@/components/progress-ring";
import { SmartCapture } from "@/components/smart-capture";
import { useToast } from "@/components/toast-provider";
import { WalkTracker } from "@/components/walk-tracker";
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
    <div className="mx-auto w-full max-w-4xl space-y-6 sm:space-y-7">
      <header className="rounded-2xl border border-teal-400/25 bg-gradient-to-br from-teal-500/15 via-panel/85 to-emerald-500/10 p-4 backdrop-blur-xl sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <ProgressRing
              percent={goalPct}
              size={52}
              stroke={5}
              fromColor="#2dd4bf"
              toColor="#34d399"
              label={`${weekCount}/${WEEKLY_WORKOUT_GOAL}`}
            />
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-300">
                <Dumbbell className="size-3.5" /> Fitness
              </p>
              <h1 className="mt-0.5 text-xl font-bold tracking-tight text-white sm:text-2xl">
                Weekly momentum
              </h1>
              <p className="mt-0.5 text-xs text-muted sm:text-sm">
                {hydrated
                  ? `${weekCount} of ${WEEKLY_WORKOUT_GOAL} workouts · ${formatWeekRange(
                      week.start,
                      week.end,
                    )}`
                  : "Loading workouts…"}
              </p>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {hydrated && weekCount >= WEEKLY_WORKOUT_GOAL ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/30">
                <Flame className="size-3.5" /> Weekly goal hit
              </span>
            ) : null}
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12] sm:flex-none"
            >
              <Plus className="size-3.5" strokeWidth={2.5} />
              Log workout
            </button>
          </div>
        </div>
      </header>

      <SmartCapture
        mode="fitness"
        placeholder='Type to log or update… "72.4 kg 8500 steps", "Push day: bench 3x8, dips", "done bench"'
      />

      <WalkTracker />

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
