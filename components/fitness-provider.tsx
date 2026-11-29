"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useToast } from "@/components/toast-provider";
import { touchActivity } from "@/lib/activity";
import { db } from "@/lib/db";
import { dateKey } from "@/lib/fitness";
import type { StepIngestEvent } from "@/lib/steps-server-store";
import type {
  DayMetrics,
  Exercise,
  Workout,
  WorkoutDraft,
} from "@/lib/types";

type FitnessContextValue = {
  workouts: Workout[];
  metrics: DayMetrics[];
  addWorkout: (draft: WorkoutDraft) => Workout;
  upsertWorkout: (input: {
    title: string;
    date: string;
    exercises: string[];
    notes?: string;
  }) => { action: "created" | "updated"; previous?: Workout; workout: Workout };
  updateWorkout: (id: string, draft: WorkoutDraft) => void;
  patchWorkout: (
    id: string,
    patch: { title?: string; notes?: string; addExercise?: string },
  ) => void;
  toggleExercise: (workoutId: string, exerciseId: string) => void;
  deleteWorkout: (id: string) => void;
  restoreWorkout: (workout: Workout) => void;
  saveMetric: (input: {
    date: string;
    weightKg: number | null;
    steps: number | null;
  }) => void;
  mergeMetric: (input: {
    date: string;
    weightKg?: number | null;
    steps?: number | null;
  }) => { previous?: DayMetrics; next: DayMetrics };
  addSteps: (delta: number, date?: string) => DayMetrics;
  syncStepsNow: () => Promise<number>;
  deleteMetric: (date: string) => void;
  restoreMetric: (metric: DayMetrics) => void;
  /** Admin helpers: replace whole tables in one shot. */
  replaceWorkouts: (next: Workout[]) => Promise<void>;
  replaceMetrics: (next: DayMetrics[]) => Promise<void>;
  hydrated: boolean;
  storageError: string;
  clearStorageError: () => void;
};

const FitnessContext = createContext<FitnessContextValue | null>(null);

function newId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `fit_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function sortWorkouts(workouts: Workout[]) {
  return [...workouts].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );
}

function sortMetrics(metrics: DayMetrics[]) {
  return [...metrics].sort((a, b) => b.date.localeCompare(a.date));
}

function draftExercises(draft: WorkoutDraft, previous?: Workout): Exercise[] {
  return draft.exercises
    .map((exercise) => ({
      id: exercise.id || newId(),
      name: exercise.name.trim(),
      done: previous?.exercises.find((old) => old.id === exercise.id)?.done ?? false,
    }))
    .filter((exercise) => exercise.name);
}

export function FitnessProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [metrics, setMetrics] = useState<DayMetrics[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState("");

  // Refs so every mutation callback can stay referentially stable.
  const workoutsRef = useRef<Workout[]>(workouts);
  const metricsRef = useRef<DayMetrics[]>(metrics);
  const syncingStepsRef = useRef(false);

  const reportWriteError = useCallback((error: unknown) => {
    console.warn("Could not save fitness entry", error);
    setStorageError("Could not save fitness changes to browser storage.");
  }, []);

  const clearStorageError = useCallback(() => {
    setStorageError("");
  }, []);

  const syncStepsNow = useCallback(async () => {
    if (syncingStepsRef.current) return 0;
    syncingStepsRef.current = true;
    try {
      const response = await fetch("/api/fitness/steps", { cache: "no-store" });
      if (!response.ok) return 0;
      const payload = (await response.json()) as { events?: StepIngestEvent[] };
      const events = Array.isArray(payload.events) ? payload.events : [];
      if (events.length === 0) return 0;

      const byDate = new Map<string, DayMetrics>();
      for (const m of metricsRef.current) byDate.set(m.date, m);

      const now = new Date().toISOString();
      const ackIds: string[] = [];
      let totalAdded = 0;

      for (const evt of events) {
        ackIds.push(evt.id);
        const existing = byDate.get(evt.date);
        const currentSteps = existing?.steps ?? 0;
        const nextSteps =
          evt.mode === "total"
            ? Math.max(currentSteps, evt.steps)
            : currentSteps + evt.steps;

        if (nextSteps !== currentSteps) {
          totalAdded += nextSteps - currentSteps;
        }

        byDate.set(evt.date, {
          date: evt.date,
          weightKg: existing?.weightKg ?? null,
          steps: nextSteps,
          updatedAt: now,
        });
      }

      const updatedList = sortMetrics(Array.from(byDate.values()));
      metricsRef.current = updatedList;
      setMetrics(updatedList);
      await db.metrics.bulkPut(updatedList).catch(reportWriteError);
      touchActivity(now);

      if (totalAdded > 0) {
        showToast(`Auto-synced +${totalAdded.toLocaleString()} steps`);
      }

      void fetch("/api/fitness/steps", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: ackIds }),
      }).catch(() => undefined);

      return events.length;
    } catch {
      return 0;
    } finally {
      syncingStepsRef.current = false;
    }
  }, [reportWriteError, showToast]);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [storedWorkouts, storedMetrics] = await Promise.all([
          db.workouts.toArray(),
          db.metrics.toArray(),
        ]);
        if (!active) return;
        workoutsRef.current = sortWorkouts(storedWorkouts);
        metricsRef.current = sortMetrics(storedMetrics);
        setWorkouts(workoutsRef.current);
        setMetrics(metricsRef.current);
      } catch (error) {
        console.warn("Could not open the fitness database", error);
        if (active) setStorageError("Could not open browser fitness storage.");
      } finally {
        if (active) {
          setHydrated(true);
          void syncStepsNow();
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [syncStepsNow]);

  useEffect(() => {
    if (!hydrated) return;
    const interval = window.setInterval(() => void syncStepsNow(), 20_000);
    const onFocus = () => void syncStepsNow();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [hydrated, syncStepsNow]);

  const addWorkout = useCallback(
    (draft: WorkoutDraft) => {
      const now = new Date().toISOString();
      const workout: Workout = {
        id: newId(),
        title: draft.title.trim(),
        date: draft.date,
        notes: draft.notes.trim(),
        exercises: draftExercises(draft),
        createdAt: now,
        updatedAt: now,
      };

      workoutsRef.current = sortWorkouts([workout, ...workoutsRef.current]);
      setWorkouts(workoutsRef.current);
      touchActivity(now);
      void db.workouts.add(workout).catch(reportWriteError);
      return workout;
    },
    [reportWriteError],
  );

  const updateWorkout = useCallback(
    (id: string, draft: WorkoutDraft) => {
      const previous = workoutsRef.current.find((workout) => workout.id === id);
      if (!previous) return;

      const now = new Date().toISOString();
      const next: Workout = {
        ...previous,
        title: draft.title.trim(),
        date: draft.date,
        notes: draft.notes.trim(),
        exercises: draftExercises(draft, previous),
        updatedAt: now,
      };

      workoutsRef.current = sortWorkouts(
        workoutsRef.current.map((workout) => (workout.id === id ? next : workout)),
      );
      setWorkouts(workoutsRef.current);
      touchActivity(now);
      void db.workouts.put(next).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const toggleExercise = useCallback(
    (workoutId: string, exerciseId: string) => {
      const workout = workoutsRef.current.find((entry) => entry.id === workoutId);
      if (!workout) return;

      const now = new Date().toISOString();
      const next: Workout = {
        ...workout,
        exercises: workout.exercises.map((exercise) =>
          exercise.id === exerciseId ? { ...exercise, done: !exercise.done } : exercise,
        ),
        updatedAt: now,
      };

      workoutsRef.current = workoutsRef.current.map((entry) =>
        entry.id === workoutId ? next : entry,
      );
      setWorkouts(workoutsRef.current);
      touchActivity(now);
      void db.workouts.put(next).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const deleteWorkout = useCallback(
    (id: string) => {
      workoutsRef.current = workoutsRef.current.filter((workout) => workout.id !== id);
      setWorkouts(workoutsRef.current);
      void db.workouts.delete(id).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const restoreWorkout = useCallback(
    (workout: Workout) => {
      const without = workoutsRef.current.filter((entry) => entry.id !== workout.id);
      workoutsRef.current = sortWorkouts([workout, ...without]);
      setWorkouts(workoutsRef.current);
      void db.workouts.put(workout).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const upsertWorkout = useCallback(
    (input: { title: string; date: string; exercises: string[]; notes?: string }) => {
      const cleanTitle = input.title.trim() || "Workout";
      const now = new Date().toISOString();
      const existing = workoutsRef.current.find(
        (workout) =>
          workout.date === input.date &&
          workout.title.toLowerCase() === cleanTitle.toLowerCase(),
      );

      if (existing) {
        const seenNames = new Set(
          existing.exercises.map((ex) => ex.name.trim().toLowerCase()),
        );
        const appended: Exercise[] = input.exercises
          .map((name) => name.trim())
          .filter((name) => name && !seenNames.has(name.toLowerCase()))
          .map((name) => {
            seenNames.add(name.toLowerCase());
            return { id: newId(), name, done: false };
          });

        const nextNotes = input.notes?.trim()
          ? existing.notes
            ? `${existing.notes}\n${input.notes.trim()}`
            : input.notes.trim()
          : existing.notes;

        const updated: Workout = {
          ...existing,
          exercises: [...existing.exercises, ...appended],
          notes: nextNotes,
          updatedAt: now,
        };

        workoutsRef.current = sortWorkouts(
          workoutsRef.current.map((entry) =>
            entry.id === existing.id ? updated : entry,
          ),
        );
        setWorkouts(workoutsRef.current);
        touchActivity(now);
        void db.workouts.put(updated).catch(reportWriteError);
        return { action: "updated" as const, previous: existing, workout: updated };
      }

      const created: Workout = {
        id: newId(),
        title: cleanTitle,
        date: input.date,
        notes: input.notes?.trim() ?? "",
        exercises: input.exercises
          .map((name) => name.trim())
          .filter(Boolean)
          .map((name) => ({ id: newId(), name, done: false })),
        createdAt: now,
        updatedAt: now,
      };

      workoutsRef.current = sortWorkouts([created, ...workoutsRef.current]);
      setWorkouts(workoutsRef.current);
      touchActivity(now);
      void db.workouts.add(created).catch(reportWriteError);
      return { action: "created" as const, workout: created };
    },
    [reportWriteError],
  );

  const patchWorkout = useCallback(
    (id: string, patch: { title?: string; notes?: string; addExercise?: string }) => {
      const existing = workoutsRef.current.find((entry) => entry.id === id);
      if (!existing) return;

      const nextTitle =
        patch.title !== undefined ? patch.title.trim() || existing.title : existing.title;
      const nextNotes =
        patch.notes !== undefined ? patch.notes.trim() : existing.notes;
      const newExercise = patch.addExercise?.trim()
        ? [{ id: newId(), name: patch.addExercise.trim(), done: false }]
        : [];

      const now = new Date().toISOString();
      const next: Workout = {
        ...existing,
        title: nextTitle,
        notes: nextNotes,
        exercises: [...existing.exercises, ...newExercise],
        updatedAt: now,
      };

      workoutsRef.current = workoutsRef.current.map((entry) =>
        entry.id === id ? next : entry,
      );
      setWorkouts(workoutsRef.current);
      touchActivity(now);
      void db.workouts.put(next).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const saveMetric = useCallback(
    ({
      date,
      weightKg,
      steps,
    }: {
      date: string;
      weightKg: number | null;
      steps: number | null;
    }) => {
      const now = new Date().toISOString();
      const entry: DayMetrics = {
        date,
        weightKg,
        steps,
        updatedAt: now,
      };

      const withoutDay = metricsRef.current.filter((metric) => metric.date !== date);
      metricsRef.current = sortMetrics([entry, ...withoutDay]);
      setMetrics(metricsRef.current);
      touchActivity(now);
      void db.metrics.put(entry).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const mergeMetric = useCallback(
    (input: { date: string; weightKg?: number | null; steps?: number | null }) => {
      const previous = metricsRef.current.find((metric) => metric.date === input.date);
      const now = new Date().toISOString();
      const next: DayMetrics = {
        date: input.date,
        weightKg:
          input.weightKg !== undefined ? input.weightKg : (previous?.weightKg ?? null),
        steps: input.steps !== undefined ? input.steps : (previous?.steps ?? null),
        updatedAt: now,
      };

      const withoutDay = metricsRef.current.filter((metric) => metric.date !== input.date);
      metricsRef.current = sortMetrics([next, ...withoutDay]);
      setMetrics(metricsRef.current);
      touchActivity(now);
      void db.metrics.put(next).catch(reportWriteError);
      return { previous, next };
    },
    [reportWriteError],
  );

  const addSteps = useCallback(
    (delta: number, targetDate = dateKey()) => {
      const safeDelta = Math.max(0, Math.round(delta));
      const existing = metricsRef.current.find((metric) => metric.date === targetDate);
      const now = new Date().toISOString();
      const next: DayMetrics = {
        date: targetDate,
        weightKg: existing?.weightKg ?? null,
        steps: (existing?.steps ?? 0) + safeDelta,
        updatedAt: now,
      };
      const withoutDay = metricsRef.current.filter((metric) => metric.date !== targetDate);
      metricsRef.current = sortMetrics([next, ...withoutDay]);
      setMetrics(metricsRef.current);
      touchActivity(now);
      void db.metrics.put(next).catch(reportWriteError);
      return next;
    },
    [reportWriteError],
  );

  const deleteMetric = useCallback(
    (date: string) => {
      metricsRef.current = metricsRef.current.filter((metric) => metric.date !== date);
      setMetrics(metricsRef.current);
      void db.metrics.delete(date).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const restoreMetric = useCallback(
    (metric: DayMetrics) => {
      const withoutDay = metricsRef.current.filter((entry) => entry.date !== metric.date);
      metricsRef.current = sortMetrics([metric, ...withoutDay]);
      setMetrics(metricsRef.current);
      void db.metrics.put(metric).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const replaceWorkouts = useCallback(async (next: Workout[]) => {
    await db.workouts.clear();
    if (next.length > 0) await db.workouts.bulkAdd(next);
    workoutsRef.current = sortWorkouts(next);
    setWorkouts(workoutsRef.current);
  }, []);

  const replaceMetrics = useCallback(async (next: DayMetrics[]) => {
    await db.metrics.clear();
    if (next.length > 0) await db.metrics.bulkAdd(next);
    metricsRef.current = sortMetrics(next);
    setMetrics(metricsRef.current);
  }, []);

  const value = useMemo<FitnessContextValue>(
    () => ({
      workouts,
      metrics,
      addWorkout,
      upsertWorkout,
      updateWorkout,
      patchWorkout,
      toggleExercise,
      deleteWorkout,
      restoreWorkout,
      saveMetric,
      mergeMetric,
      addSteps,
      syncStepsNow,
      deleteMetric,
      restoreMetric,
      replaceWorkouts,
      replaceMetrics,
      hydrated,
      storageError,
      clearStorageError,
    }),
    [
      workouts,
      metrics,
      addWorkout,
      upsertWorkout,
      updateWorkout,
      patchWorkout,
      toggleExercise,
      deleteWorkout,
      restoreWorkout,
      saveMetric,
      mergeMetric,
      addSteps,
      syncStepsNow,
      deleteMetric,
      restoreMetric,
      replaceWorkouts,
      replaceMetrics,
      hydrated,
      storageError,
      clearStorageError,
    ],
  );

  return <FitnessContext.Provider value={value}>{children}</FitnessContext.Provider>;
}

export function useFitness() {
  const context = useContext(FitnessContext);
  if (!context) throw new Error("useFitness must be used inside <FitnessProvider>");
  return context;
}
