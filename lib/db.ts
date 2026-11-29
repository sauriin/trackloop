import Dexie, { type EntityTable } from "dexie";
import type { DayMetrics, Expense, Reminder, Task, Workout } from "@/lib/types";

/** One IndexedDB database holding tasks, fitness logs, reminders, and expenses. */
export const db = new Dexie("daily") as Dexie & {
  tasks: EntityTable<Task, "id">;
  workouts: EntityTable<Workout, "id">;
  metrics: EntityTable<DayMetrics, "date">;
  reminders: EntityTable<Reminder, "id">;
  expenses: EntityTable<Expense, "id">;
};

db.version(1).stores({
  tasks: "id, category, done, updatedAt, createdAt",
});

db.version(2).stores({
  tasks: "id, category, done, updatedAt, createdAt",
  workouts: "id, date, createdAt",
  metrics: "date",
});

db.version(3).stores({
  tasks: "id, category, done, updatedAt, createdAt",
  workouts: "id, date, createdAt",
  metrics: "date",
  reminders: "id, nextAt, repeat, enabled, createdAt",
});

db.version(4).stores({
  tasks: "id, category, done, updatedAt, createdAt",
  workouts: "id, date, createdAt",
  metrics: "date",
  reminders: "id, nextAt, repeat, enabled, createdAt",
  expenses: "id, date, category, source, refId, createdAt",
});

/** Where tasks lived before the move to IndexedDB. */
export const LEGACY_STORAGE_KEY = "daily.tasks.v1";

/**
 * Copies tasks saved in localStorage into IndexedDB once, then drops the old
 * key so deleted tasks do not come back on the next load.
 */
export async function migrateLegacyTasks() {
  const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
  if (!raw) return;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const existing = new Set(await db.tasks.toCollection().primaryKeys());
      const legacy = (parsed as Task[]).filter(
        (task) => task?.id && !existing.has(task.id),
      );
      if (legacy.length > 0) await db.tasks.bulkAdd(legacy);
    }
  } catch (error) {
    console.warn("Could not migrate saved tasks", error);
  } finally {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  }
}
