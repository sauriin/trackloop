"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Database, Download, LogOut, Plus, Trash2, Upload, X } from "lucide-react";
import { useExpenses } from "@/components/expense-provider";
import { useFitness } from "@/components/fitness-provider";
import { useReminders } from "@/components/reminder-provider";
import { useTasks } from "@/components/task-provider";
import { db } from "@/lib/db";
import { formatInr } from "@/lib/expense-parser";
import { formatDateKey, isValidDateKey } from "@/lib/fitness";
import { formatReminderTime, formatRepeatLabel } from "@/lib/notifications";
import {
  CATEGORIES,
  CATEGORY_DOT,
  EXPENSE_CATEGORIES,
  type Category,
  type DayMetrics,
  type Expense,
  type ExpenseCategory,
  type Reminder,
  type Task,
  type Workout,
} from "@/lib/types";

type TableName = "tasks" | "workouts" | "metrics" | "reminders" | "expenses";

const TABLES: { id: TableName; label: string }[] = [
  { id: "tasks", label: "Tasks" },
  { id: "workouts", label: "Workouts" },
  { id: "metrics", label: "Metrics" },
  { id: "reminders", label: "Reminders" },
  { id: "expenses", label: "Expenses" },
];

function nowIso() {
  return new Date().toISOString();
}

function newId(prefix: string) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normaliseTasks(rows: unknown[]): Task[] {
  const seen = new Set<string>();
  return rows.map((row) => {
    const record = row as Partial<Task>;
    if (typeof record?.title !== "string" || !record.title.trim()) {
      throw new Error("Every task record needs a non-empty title.");
    }
    let id = typeof record.id === "string" && record.id ? record.id : newId("task");
    while (seen.has(id)) id = newId("task");
    seen.add(id);
    const stamp = typeof record.createdAt === "string" ? record.createdAt : nowIso();
    return {
      id,
      title: record.title.trim(),
      description: typeof record.description === "string" ? record.description : "",
      category: CATEGORIES.includes(record.category as Category)
        ? (record.category as Category)
        : "Office",
      done: record.done === true,
      createdAt: stamp,
      updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : stamp,
    };
  });
}

function normaliseWorkouts(rows: unknown[]): Workout[] {
  const seen = new Set<string>();
  return rows.map((row) => {
    const record = row as Partial<Workout>;
    if (typeof record?.title !== "string" || !record.title.trim()) {
      throw new Error("Every workout record needs a non-empty title.");
    }
    if (typeof record.date !== "string" || !isValidDateKey(record.date)) {
      throw new Error("Every workout record needs a valid YYYY-MM-DD date.");
    }
    let id = typeof record.id === "string" && record.id ? record.id : newId("fit");
    while (seen.has(id)) id = newId("fit");
    seen.add(id);
    const stamp = typeof record.createdAt === "string" ? record.createdAt : nowIso();
    const exercises = Array.isArray(record.exercises)
      ? record.exercises
          .filter((ex) => typeof ex?.name === "string" && ex.name.trim())
          .map((ex) => ({
            id: typeof ex.id === "string" && ex.id ? ex.id : newId("ex"),
            name: ex.name.trim(),
            done: ex.done === true,
          }))
      : [];
    return {
      id,
      title: record.title.trim(),
      date: record.date,
      notes: typeof record.notes === "string" ? record.notes : "",
      exercises,
      createdAt: stamp,
      updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : stamp,
    };
  });
}

function normaliseMetrics(rows: unknown[]): DayMetrics[] {
  const byDate = new Map<string, DayMetrics>();
  for (const row of rows) {
    const record = row as Partial<DayMetrics>;
    if (typeof record?.date !== "string" || !isValidDateKey(record.date)) {
      throw new Error("Every metric record needs a valid YYYY-MM-DD date.");
    }
    const weightKg =
      typeof record.weightKg === "number" && Number.isFinite(record.weightKg) && record.weightKg > 0
        ? Math.round(record.weightKg * 10) / 10
        : null;
    const steps =
      typeof record.steps === "number" && Number.isFinite(record.steps) && record.steps >= 0
        ? Math.round(record.steps)
        : null;
    byDate.set(record.date, {
      date: record.date,
      weightKg,
      steps,
      updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : nowIso(),
    });
  }
  return Array.from(byDate.values());
}

function normaliseReminders(rows: unknown[]): Reminder[] {
  const seen = new Set<string>();
  return rows.map((row) => {
    const record = row as Partial<Reminder>;
    if (typeof record?.title !== "string" || !record.title.trim()) {
      throw new Error("Every reminder record needs a non-empty title.");
    }
    let id = typeof record.id === "string" && record.id ? record.id : newId("rem");
    while (seen.has(id)) id = newId("rem");
    seen.add(id);
    const stamp = typeof record.createdAt === "string" ? record.createdAt : nowIso();
    const repeat =
      record.repeat === "hourly" ||
      record.repeat === "daily" ||
      record.repeat === "weekly" ||
      record.repeat === "interval"
        ? record.repeat
        : "once";
    return {
      id,
      title: record.title.trim(),
      nextAt: typeof record.nextAt === "string" ? record.nextAt : nowIso(),
      repeat,
      intervalMinutes:
        typeof record.intervalMinutes === "number" ? record.intervalMinutes : undefined,
      enabled: record.enabled !== false,
      lastFiredAt: typeof record.lastFiredAt === "string" ? record.lastFiredAt : undefined,
      createdAt: stamp,
      updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : stamp,
    };
  });
}

function normaliseExpenses(rows: unknown[]): Expense[] {
  const seen = new Set<string>();
  return rows.map((row) => {
    const record = row as Partial<Expense>;
    const amount = Number(record?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Every expense record needs a positive amount.");
    }
    let id = typeof record.id === "string" && record.id ? record.id : newId("exp");
    while (seen.has(id)) id = newId("exp");
    seen.add(id);
    const stamp = typeof record.createdAt === "string" ? record.createdAt : nowIso();
    return {
      id,
      amount: Math.round(amount * 100) / 100,
      merchant:
        typeof record.merchant === "string" && record.merchant.trim()
          ? record.merchant.trim()
          : "Expense",
      category: EXPENSE_CATEGORIES.includes(record.category as ExpenseCategory)
        ? (record.category as ExpenseCategory)
        : "Other",
      date:
        typeof record.date === "string" && isValidDateKey(record.date)
          ? record.date
          : stamp.slice(0, 10),
      source:
        record.source === "hdfc" ||
        record.source === "gpay" ||
        record.source === "import"
          ? record.source
          : "manual",
      kind: record.kind === "credit" ? "credit" : "debit",
      note: typeof record.note === "string" ? record.note : "",
      refId: typeof record.refId === "string" ? record.refId : undefined,
      createdAt: stamp,
      updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : stamp,
    };
  });
}

type ImportPayload = {
  tasks?: Task[];
  workouts?: Workout[];
  metrics?: DayMetrics[];
  reminders?: Reminder[];
  expenses?: Expense[];
};

/** Accepts a full backup or a bare array for `activeTable`. */
function parseImport(text: string, activeTable: TableName): ImportPayload {
  const parsed: unknown = JSON.parse(text);
  if (Array.isArray(parsed)) {
    if (activeTable === "tasks") return { tasks: normaliseTasks(parsed) };
    if (activeTable === "workouts") return { workouts: normaliseWorkouts(parsed) };
    if (activeTable === "reminders") return { reminders: normaliseReminders(parsed) };
    if (activeTable === "expenses") return { expenses: normaliseExpenses(parsed) };
    return { metrics: normaliseMetrics(parsed) };
  }

  if (parsed && typeof parsed === "object") {
    const obj = parsed as {
      tasks?: unknown;
      workouts?: unknown;
      metrics?: unknown;
      reminders?: unknown;
      expenses?: unknown;
    };
    const result: ImportPayload = {};
    if (Array.isArray(obj.tasks)) result.tasks = normaliseTasks(obj.tasks);
    if (Array.isArray(obj.workouts)) result.workouts = normaliseWorkouts(obj.workouts);
    if (Array.isArray(obj.metrics)) result.metrics = normaliseMetrics(obj.metrics);
    if (Array.isArray(obj.reminders)) result.reminders = normaliseReminders(obj.reminders);
    if (Array.isArray(obj.expenses)) result.expenses = normaliseExpenses(obj.expenses);
    if (
      result.tasks ||
      result.workouts ||
      result.metrics ||
      result.reminders ||
      result.expenses
    ) {
      return result;
    }
  }

  throw new Error(
    "Expected a JSON array for the active table or an object with tasks/workouts/metrics/reminders/expenses arrays.",
  );
}

export function AdminView() {
  const {
    tasks,
    addTask,
    updateTask,
    toggleTask,
    deleteTask,
    replaceTasks,
    hydrated: tasksHydrated,
    storageError: taskStorageError,
  } = useTasks();
  const {
    workouts,
    metrics,
    deleteWorkout,
    deleteMetric,
    replaceWorkouts,
    replaceMetrics,
    hydrated: fitnessHydrated,
    storageError: fitnessStorageError,
  } = useFitness();
  const {
    reminders,
    deleteReminder,
    replaceReminders,
    hydrated: remindersHydrated,
    storageError: reminderStorageError,
  } = useReminders();
  const {
    expenses,
    deleteExpense,
    replaceExpenses,
    hydrated: expensesHydrated,
    storageError: expenseStorageError,
  } = useExpenses();

  const [activeTable, setActiveTable] = useState<TableName>("tasks");
  const [rawId, setRawId] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [usage, setUsage] = useState<string>("—");
  const [creating, setCreating] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const hydrated =
    tasksHydrated && fitnessHydrated && remindersHydrated && expensesHydrated;
  const storageError =
    taskStorageError || fitnessStorageError || reminderStorageError || expenseStorageError;

  const meta = useMemo(() => {
    const table = db.tables.find((entry) => entry.name === activeTable);
    return {
      name: db.name,
      version: db.verno,
      table: table?.name ?? activeTable,
      keyPath: String(table?.schema.primKey.keyPath ?? "id"),
      indexes: (table?.schema.indexes ?? []).map((index) => index.name),
    };
  }, [activeTable]);

  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const estimate = await navigator.storage?.estimate?.();
        if (!active || !estimate?.usage) return;
        setUsage(`${(estimate.usage / 1024).toFixed(1)} KB`);
      } catch {
        if (active) setUsage("unavailable");
      }
    }
    void read();
    return () => {
      active = false;
    };
  }, [tasks.length, workouts.length, metrics.length, reminders.length, expenses.length]);

  const done = tasks.filter((task) => task.done).length;
  const sortedTasks = useMemo(
    () => [...tasks].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [tasks],
  );

  const rowCounts: Record<TableName, number> = {
    tasks: tasks.length,
    workouts: workouts.length,
    metrics: metrics.length,
    reminders: reminders.length,
    expenses: expenses.length,
  };
  const activeCount = rowCounts[activeTable];

  const rawRecord = useMemo(() => {
    if (!rawId) return undefined;
    if (activeTable === "tasks") return tasks.find((task) => task.id === rawId);
    if (activeTable === "workouts") return workouts.find((workout) => workout.id === rawId);
    if (activeTable === "reminders") return reminders.find((rem) => rem.id === rawId);
    if (activeTable === "expenses") return expenses.find((exp) => exp.id === rawId);
    return metrics.find((metric) => metric.date === rawId);
  }, [rawId, activeTable, tasks, workouts, metrics, reminders, expenses]);

  function selectTable(next: TableName) {
    setActiveTable(next);
    setRawId(null);
    setCreating(false);
  }

  function exportAllJson() {
    const payload = { tasks, workouts, metrics, reminders, expenses };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `daily-backup-${nowIso().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    const total =
      tasks.length + workouts.length + metrics.length + reminders.length + expenses.length;
    setStatus(`Exported ${total} record${total === 1 ? "" : "s"} across all tables.`);
  }

  async function importFile(file: File) {
    try {
      const payload = parseImport(await file.text(), activeTable);
      const updated: string[] = [];
      if (payload.tasks) {
        await replaceTasks(payload.tasks);
        updated.push(`${payload.tasks.length} tasks`);
      }
      if (payload.workouts) {
        await replaceWorkouts(payload.workouts);
        updated.push(`${payload.workouts.length} workouts`);
      }
      if (payload.metrics) {
        await replaceMetrics(payload.metrics);
        updated.push(`${payload.metrics.length} metrics`);
      }
      if (payload.reminders) {
        await replaceReminders(payload.reminders);
        updated.push(`${payload.reminders.length} reminders`);
      }
      if (payload.expenses) {
        await replaceExpenses(payload.expenses);
        updated.push(`${payload.expenses.length} expenses`);
      }
      setStatus(`Imported ${updated.join(", ")}.`);
      setRawId(null);
    } catch (error) {
      setStatus(`Import failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }

  async function clearActiveTable() {
    if (
      !window.confirm(
        `Delete all ${activeCount} record${activeCount === 1 ? "" : "s"} in "${activeTable}"? This cannot be undone.`,
      )
    ) {
      return;
    }
    try {
      if (activeTable === "tasks") await replaceTasks([]);
      else if (activeTable === "workouts") await replaceWorkouts([]);
      else if (activeTable === "reminders") await replaceReminders([]);
      else if (activeTable === "expenses") await replaceExpenses([]);
      else await replaceMetrics([]);
      setRawId(null);
      setStatus(`Cleared "${activeTable}" table.`);
    } catch (error) {
      setStatus(`Clear failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }

  async function signOut() {
    try {
      await fetch("/api/admin-auth", { method: "DELETE" });
    } finally {
      window.location.href = "/";
    }
  }

  function handleCreateTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    if (!title) return;
    const created = addTask({
      title,
      description: String(form.get("description") ?? ""),
      category: String(form.get("category") ?? "Office") as Category,
    });
    if (form.get("done") === "on") toggleTask(created.id);
    setCreating(false);
    setStatus("Task record added.");
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
            <Database className="size-3.5" />
            Admin
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
            IndexedDB console
          </h1>
          <p className="mt-1 text-sm text-muted">
            Full read and write access to every table in this browser&apos;s database.
          </p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          {activeTable === "tasks" ? (
            <button
              type="button"
              onClick={() => setCreating((value) => !value)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-canvas transition-opacity hover:opacity-90 sm:flex-none"
            >
              <Plus className="size-4" strokeWidth={2.5} />
              Add task
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void signOut()}
            title="Sign out of the admin console"
            className={toolbarButton}
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      </header>

      {storageError ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300"
        >
          {storageError}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Database tables">
        {TABLES.map((entry) => {
          const active = activeTable === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectTable(entry.id)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "border-accent bg-accent-soft text-white"
                  : "border-line bg-panel text-muted hover:bg-panel-2 hover:text-slate-200"
              }`}
            >
              <span>{entry.label}</span>
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[11px] tabular-nums">
                {rowCounts[entry.id]}
              </span>
            </button>
          );
        })}
      </div>

      <section className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Database" value={meta.name} />
        <Fact label="Version" value={String(meta.version)} />
        <Fact label="Table · key" value={`${meta.table} · ${meta.keyPath}`} />
        <Fact label="Indexes" value={meta.indexes.length ? meta.indexes.join(", ") : "none"} />
        <Fact label="Table rows" value={hydrated ? String(activeCount) : "loading…"} />
        <Fact label="Tasks (open / done)" value={`${tasks.length - done} / ${done}`} />
        <Fact label="Fitness (workouts / days)" value={`${workouts.length} / ${metrics.length}`} />
        <Fact label="Storage used" value={usage} />
      </section>

      <section className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-panel p-3">
        <button type="button" onClick={exportAllJson} className={toolbarButton}>
          <Download className="size-4" /> Export backup JSON
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className={toolbarButton}
        >
          <Upload className="size-4" /> Import JSON
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importFile(file);
            event.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={clearActiveTable}
          className="inline-flex items-center gap-2 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-400 transition-colors hover:bg-rose-500/10"
        >
          <Trash2 className="size-4" /> Clear {activeTable}
        </button>
        {status ? <span className="text-xs text-muted">{status}</span> : null}
      </section>

      {creating && activeTable === "tasks" ? (
        <form
          onSubmit={handleCreateTask}
          className="grid gap-3 rounded-xl border border-line bg-panel p-4 sm:grid-cols-[1fr_1fr_auto_auto]"
        >
          <input name="title" placeholder="Title" required className={fieldClass} />
          <input name="description" placeholder="Description" className={fieldClass} />
          <select name="category" defaultValue="Office" className={fieldClass}>
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-muted">
              <input type="checkbox" name="done" className="accent-accent" /> done
            </label>
            <button
              type="submit"
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-canvas hover:opacity-90"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="rounded-lg px-2 py-1.5 text-xs text-muted hover:text-slate-200"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      <section className="overflow-hidden rounded-xl border border-line bg-panel">
        <div className="flex items-center justify-between border-b border-line px-3 py-2 text-xs text-muted">
          <span>
            {meta.table} · {activeCount} rows
          </span>
          {activeTable === "tasks" ? (
            <span className="hidden sm:inline">Edit a field, then press Tab or click away to save</span>
          ) : null}
        </div>

        {activeTable === "tasks" ? (
          sortedTasks.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted">No records in this table.</p>
          ) : (
            <ul className="divide-y divide-line">
              {sortedTasks.map((task) => (
                <li
                  key={task.id}
                  className="grid gap-2 px-3 py-3 lg:grid-cols-[1.4fr_1.4fr_auto_auto_auto] lg:items-center"
                >
                  <input
                    defaultValue={task.title}
                    key={`${task.id}-${task.updatedAt}-title`}
                    onBlur={(event) => {
                      const title = event.target.value.trim();
                      if (!title) {
                        event.target.value = task.title;
                        return;
                      }
                      if (title !== task.title) {
                        updateTask(task.id, {
                          title,
                          description: task.description,
                          category: task.category,
                        });
                      }
                    }}
                    className={fieldClass}
                    aria-label="Title"
                  />
                  <input
                    defaultValue={task.description}
                    key={`${task.id}-${task.updatedAt}-description`}
                    onBlur={(event) => {
                      if (event.target.value === task.description) return;
                      updateTask(task.id, {
                        title: task.title,
                        description: event.target.value,
                        category: task.category,
                      });
                    }}
                    placeholder="—"
                    className={fieldClass}
                    aria-label="Description"
                  />
                  <select
                    value={task.category}
                    onChange={(event) =>
                      updateTask(task.id, {
                        title: task.title,
                        description: task.description,
                        category: event.target.value as Category,
                      })
                    }
                    className={`${fieldClass} lg:w-32`}
                    aria-label="Category"
                  >
                    {CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs text-muted">
                      <input
                        type="checkbox"
                        checked={task.done}
                        onChange={() => toggleTask(task.id)}
                        className="accent-accent"
                      />
                      done
                    </label>
                    <span className={`size-1.5 rounded-full ${CATEGORY_DOT[task.category]}`} />
                  </div>

                  <RowActions
                    isRawOpen={rawId === task.id}
                    label={task.title}
                    onToggleRaw={() => setRawId((current) => (current === task.id ? null : task.id))}
                    onDelete={() => {
                      if (window.confirm(`Delete "${task.title}"?`)) {
                        deleteTask(task.id);
                        if (rawId === task.id) setRawId(null);
                        setStatus("Task record deleted.");
                      }
                    }}
                  />

                  {rawId === task.id && rawRecord ? (
                    <pre className="col-span-full overflow-x-auto rounded-lg bg-canvas p-3 text-[11px] leading-relaxed text-muted">
                      {JSON.stringify(rawRecord, null, 2)}
                    </pre>
                  ) : null}
                </li>
              ))}
            </ul>
          )
        ) : activeTable === "workouts" ? (
          workouts.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted">No records in this table.</p>
          ) : (
            <ul className="divide-y divide-line">
              {workouts.map((workout) => {
                const completed = workout.exercises.filter((ex) => ex.done).length;
                return (
                  <li
                    key={workout.id}
                    className="grid gap-2 px-3 py-3 sm:grid-cols-[1fr_auto_auto] sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-100">{workout.title}</p>
                      <p className="text-xs text-muted">
                        {formatDateKey(workout.date)} ({workout.date}) · {completed}/
                        {workout.exercises.length} exercises
                      </p>
                    </div>
                    <div className="text-xs text-muted">
                      {workout.notes ? <span className="line-clamp-1">{workout.notes}</span> : "—"}
                    </div>
                    <RowActions
                      isRawOpen={rawId === workout.id}
                      label={workout.title}
                      onToggleRaw={() =>
                        setRawId((current) => (current === workout.id ? null : workout.id))
                      }
                      onDelete={() => {
                        if (window.confirm(`Delete "${workout.title}"?`)) {
                          deleteWorkout(workout.id);
                          if (rawId === workout.id) setRawId(null);
                          setStatus("Workout record deleted.");
                        }
                      }}
                    />
                    {rawId === workout.id && rawRecord ? (
                      <pre className="col-span-full overflow-x-auto rounded-lg bg-canvas p-3 text-[11px] leading-relaxed text-muted">
                        {JSON.stringify(rawRecord, null, 2)}
                      </pre>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )
        ) : activeTable === "metrics" ? (
          metrics.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted">No records in this table.</p>
          ) : (
            <ul className="divide-y divide-line">
              {metrics.map((metric) => (
                <li
                  key={metric.date}
                  className="grid gap-2 px-3 py-3 sm:grid-cols-[1.2fr_1fr_1fr_auto] sm:items-center"
                >
                  <span className="text-sm font-medium text-slate-100">
                    {formatDateKey(metric.date)}{" "}
                    <span className="text-xs font-normal text-muted">({metric.date})</span>
                  </span>
                  <span className="text-xs tabular-nums text-slate-300">
                    {metric.weightKg != null ? `${metric.weightKg} kg` : "—"}
                  </span>
                  <span className="text-xs tabular-nums text-slate-300">
                    {metric.steps != null ? `${metric.steps.toLocaleString()} steps` : "—"}
                  </span>
                  <RowActions
                    isRawOpen={rawId === metric.date}
                    label={metric.date}
                    onToggleRaw={() =>
                      setRawId((current) => (current === metric.date ? null : metric.date))
                    }
                    onDelete={() => {
                      if (window.confirm(`Delete metrics for "${metric.date}"?`)) {
                        deleteMetric(metric.date);
                        if (rawId === metric.date) setRawId(null);
                        setStatus("Metric record deleted.");
                      }
                    }}
                  />
                  {rawId === metric.date && rawRecord ? (
                    <pre className="col-span-full overflow-x-auto rounded-lg bg-canvas p-3 text-[11px] leading-relaxed text-muted">
                      {JSON.stringify(rawRecord, null, 2)}
                    </pre>
                  ) : null}
                </li>
              ))}
            </ul>
          )
        ) : activeTable === "reminders" ? (
          reminders.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted">No records in this table.</p>
          ) : (
            <ul className="divide-y divide-line">
              {reminders.map((reminder) => (
                <li
                  key={reminder.id}
                  className="grid gap-2 px-3 py-3 sm:grid-cols-[1.4fr_1fr_auto] sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-100">{reminder.title}</p>
                    <p className="text-xs text-muted">
                      {formatReminderTime(reminder.nextAt)} · {formatRepeatLabel(reminder)}
                    </p>
                  </div>
                  <span className="text-xs text-muted">
                    {reminder.enabled ? "Active" : "Paused"}
                  </span>
                  <RowActions
                    isRawOpen={rawId === reminder.id}
                    label={reminder.title}
                    onToggleRaw={() =>
                      setRawId((current) => (current === reminder.id ? null : reminder.id))
                    }
                    onDelete={() => {
                      if (window.confirm(`Delete reminder "${reminder.title}"?`)) {
                        deleteReminder(reminder.id);
                        if (rawId === reminder.id) setRawId(null);
                        setStatus("Reminder record deleted.");
                      }
                    }}
                  />
                  {rawId === reminder.id && rawRecord ? (
                    <pre className="col-span-full overflow-x-auto rounded-lg bg-canvas p-3 text-[11px] leading-relaxed text-muted">
                      {JSON.stringify(rawRecord, null, 2)}
                    </pre>
                  ) : null}
                </li>
              ))}
            </ul>
          )
        ) : expenses.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted">No records in this table.</p>
        ) : (
          <ul className="divide-y divide-line">
            {expenses.map((expense) => (
              <li
                key={expense.id}
                className="grid gap-2 px-3 py-3 sm:grid-cols-[1.4fr_1fr_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-100">
                    {expense.merchant} · {formatInr(expense.amount)}
                  </p>
                  <p className="text-xs text-muted">
                    {expense.date} · {expense.category} · {expense.source.toUpperCase()}
                  </p>
                </div>
                <span className="text-xs text-muted">
                  {expense.kind === "credit" ? "Credit" : "Debit"}
                </span>
                <RowActions
                  isRawOpen={rawId === expense.id}
                  label={expense.merchant}
                  onToggleRaw={() =>
                    setRawId((current) => (current === expense.id ? null : expense.id))
                  }
                  onDelete={() => {
                    if (window.confirm(`Delete expense "${expense.merchant}"?`)) {
                      deleteExpense(expense.id);
                      if (rawId === expense.id) setRawId(null);
                      setStatus("Expense record deleted.");
                    }
                  }}
                />
                {rawId === expense.id && rawRecord ? (
                  <pre className="col-span-full overflow-x-auto rounded-lg bg-canvas p-3 text-[11px] leading-relaxed text-muted">
                    {JSON.stringify(rawRecord, null, 2)}
                  </pre>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="flex items-start gap-2 text-xs text-muted">
        <X className="mt-0.5 size-3.5 shrink-0" />
        This page is local-only: it reads and writes the IndexedDB of the browser you open
        it in, so records on another device or browser are not visible here.
      </p>
    </div>
  );
}

function RowActions({
  isRawOpen,
  label,
  onToggleRaw,
  onDelete,
}: {
  isRawOpen: boolean;
  label: string;
  onToggleRaw: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-1">
      <button
        type="button"
        onClick={onToggleRaw}
        className="rounded-md px-2 py-1 text-[11px] text-muted transition-colors hover:bg-panel-2 hover:text-slate-100"
        aria-label={`Raw record for "${label}"`}
      >
        {isRawOpen ? "hide json" : "json"}
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="rounded-md p-1.5 text-muted transition-colors hover:bg-panel-2 hover:text-rose-400"
        aria-label={`Delete "${label}"`}
      >
        <Trash2 className="size-4" />
      </button>
    </div>
  );
}

const fieldClass =
  "w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-sm outline-none placeholder:text-muted/60 focus:border-accent";

const toolbarButton =
  "inline-flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-panel-2";

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-panel px-3 py-2">
      <p className="text-[11px] uppercase tracking-wider text-muted">{label}</p>
      <p className="mt-0.5 truncate font-medium text-slate-100" title={value}>
        {value}
      </p>
    </div>
  );
}
