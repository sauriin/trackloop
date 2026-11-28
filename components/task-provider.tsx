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
import { db, migrateLegacyTasks } from "@/lib/db";
import { CATEGORIES, type Category, type Task, type TaskDraft } from "@/lib/types";

export type TaskFilter = Category | "all";

type TaskPatch = Partial<Pick<Task, "title" | "description" | "category" | "done">>;

type TaskContextValue = {
  tasks: Task[];
  filter: TaskFilter;
  setFilter: (filter: TaskFilter) => void;
  visibleTasks: Task[];
  counts: Record<TaskFilter, number>;
  addTask: (draft: TaskDraft) => Task;
  updateTask: (id: string, draft: TaskDraft) => void;
  patchTask: (id: string, patch: TaskPatch) => void;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;
  restoreTask: (task: Task) => void;
  /** Admin helper: replaces the whole table in one shot. */
  replaceTasks: (next: Task[]) => Promise<void>;
  hydrated: boolean;
  storageError: string;
  clearStorageError: () => void;
};

const TaskContext = createContext<TaskContextValue | null>(null);

function newId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function sortTasks(tasks: Task[]) {
  return [...tasks].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function TaskProvider({ children }: { children: React.ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filter, setFilter] = useState<TaskFilter>("all");
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState("");

  // Mirror of `tasks` that callbacks can read without listing `tasks` in their
  // dependencies, so every mutation stays referentially stable for memoized
  // consumers.
  const tasksRef = useRef<Task[]>(tasks);

  const reportWriteError = useCallback((error: unknown) => {
    console.warn("Could not save task", error);
    setStorageError("Could not save task changes to browser storage.");
  }, []);

  const clearStorageError = useCallback(() => {
    setStorageError("");
  }, []);

  const commit = useCallback((next: Task[]) => {
    tasksRef.current = next;
    setTasks(next);
  }, []);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        await migrateLegacyTasks();
        const stored = await db.tasks.toArray();
        if (active) commit(stored);
      } catch (error) {
        console.warn("Could not open the task database", error);
        if (active) setStorageError("Could not open browser task storage.");
      } finally {
        if (active) setHydrated(true);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [commit]);

  // State is replaced (never mutated) and IndexedDB writes happen outside the
  // updater, so React can re-run renders freely without repeating writes.
  const addTask = useCallback(
    (draft: TaskDraft) => {
      const now = new Date().toISOString();
      const task: Task = {
        id: newId(),
        title: draft.title.trim(),
        description: draft.description.trim(),
        category: draft.category,
        done: false,
        createdAt: now,
        updatedAt: now,
      };

      commit([task, ...tasksRef.current]);
      touchActivity(now);
      void db.tasks.add(task).catch(reportWriteError);
      return task;
    },
    [commit, reportWriteError],
  );

  const updateTask = useCallback(
    (id: string, draft: TaskDraft) => {
      const now = new Date().toISOString();
      const patch = {
        title: draft.title.trim(),
        description: draft.description.trim(),
        category: draft.category,
        updatedAt: now,
      };

      commit(
        tasksRef.current.map((task) =>
          task.id === id ? { ...task, ...patch } : task,
        ),
      );
      touchActivity(now);
      void db.tasks.update(id, patch).catch(reportWriteError);
    },
    [commit, reportWriteError],
  );

  const patchTask = useCallback(
    (id: string, input: TaskPatch) => {
      const existing = tasksRef.current.find((task) => task.id === id);
      if (!existing) return;

      const now = new Date().toISOString();
      const patch: Partial<Task> = {
        updatedAt: now,
      };
      if (input.title !== undefined) {
        const trimmed = input.title.trim();
        if (!trimmed) return;
        patch.title = trimmed;
      }
      if (input.description !== undefined) patch.description = input.description.trim();
      if (input.category !== undefined) patch.category = input.category;
      if (input.done !== undefined) patch.done = input.done;

      commit(
        tasksRef.current.map((task) =>
          task.id === id ? { ...task, ...patch } : task,
        ),
      );
      touchActivity(now);
      void db.tasks.update(id, patch).catch(reportWriteError);
    },
    [commit, reportWriteError],
  );

  const toggleTask = useCallback(
    (id: string) => {
      const task = tasksRef.current.find((candidate) => candidate.id === id);
      if (!task) return;

      const now = new Date().toISOString();
      const patch = { done: !task.done, updatedAt: now };
      commit(
        tasksRef.current.map((candidate) =>
          candidate.id === id ? { ...candidate, ...patch } : candidate,
        ),
      );
      touchActivity(now);
      void db.tasks.update(id, patch).catch(reportWriteError);
    },
    [commit, reportWriteError],
  );

  const deleteTask = useCallback(
    (id: string) => {
      commit(tasksRef.current.filter((task) => task.id !== id));
      void db.tasks.delete(id).catch(reportWriteError);
    },
    [commit, reportWriteError],
  );

  const restoreTask = useCallback(
    (task: Task) => {
      const without = tasksRef.current.filter((entry) => entry.id !== task.id);
      commit([task, ...without]);
      void db.tasks.put(task).catch(reportWriteError);
    },
    [commit, reportWriteError],
  );

  const replaceTasks = useCallback(
    async (next: Task[]) => {
      await db.tasks.clear();
      if (next.length > 0) await db.tasks.bulkAdd(next);
      commit(sortTasks(next));
    },
    [commit],
  );

  const visibleTasks = useMemo(() => {
    const matching =
      filter === "all" ? tasks : tasks.filter((task) => task.category === filter);
    return sortTasks(matching);
  }, [tasks, filter]);

  const counts = useMemo(() => {
    const result = { all: 0 } as Record<TaskFilter, number>;
    for (const category of CATEGORIES) result[category] = 0;
    for (const task of tasks) {
      if (task.done) continue;
      result[task.category] += 1;
      result.all += 1;
    }
    return result;
  }, [tasks]);

  const value = useMemo<TaskContextValue>(
    () => ({
      tasks,
      filter,
      setFilter,
      visibleTasks,
      counts,
      addTask,
      updateTask,
      patchTask,
      toggleTask,
      deleteTask,
      restoreTask,
      replaceTasks,
      hydrated,
      storageError,
      clearStorageError,
    }),
    [
      tasks,
      filter,
      visibleTasks,
      counts,
      addTask,
      updateTask,
      patchTask,
      toggleTask,
      deleteTask,
      restoreTask,
      replaceTasks,
      hydrated,
      storageError,
      clearStorageError,
    ],
  );

  return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>;
}

export function useTasks() {
  const context = useContext(TaskContext);
  if (!context) throw new Error("useTasks must be used inside <TaskProvider>");
  return context;
}
