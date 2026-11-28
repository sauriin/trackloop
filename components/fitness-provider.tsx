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
import { touchActivity } from "@/lib/activity";
import { db } from "@/lib/db";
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
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [metrics, setMetrics] = useState<DayMetrics[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState("");

  // Refs so every mutation callback can stay referentially stable.
  const workoutsRef = useRef<Workout[]>(workouts);
  const metricsRef = useRef<DayMetrics[]>(metrics);

  const reportWriteError = useCallback((error: unknown) => {
    console.warn("Could not save fitness entry", error);
    setStorageError("Could not save fitness changes to browser storage.");
  }, []);

  const clearStorageError = useCallback(() => {
    setStorageError("");
  }, []);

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
        if (active) setHydrated(true);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, []);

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
