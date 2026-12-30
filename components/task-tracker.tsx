"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Check,
  Clock,
  Copy,
  Landmark,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  Receipt,
  Smartphone,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import {
  buildSipNotificationSummary,
  type Investment,
  type InvestmentLog,
} from "@/lib/invest";
import {
  defaultTimeValue,
  formatTime12,
  formatTimelineLabel,
  groupTasksForDay,
  isOverdue,
  loadTasks,
  saveTasks,
  todayDateKey,
  type Task,
  type TaskType,
} from "@/lib/tasks";

type WallpaperTone = "white" | "black";

function newId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

type TaskFieldsProps = {
  idPrefix: string;
  title: string;
  type: TaskType;
  date: string;
  time: string;
  error: string;
  autoFocus?: boolean;
  onTitleChange: (next: string) => void;
  onTypeChange: (next: TaskType) => void;
  onDateChange: (next: string) => void;
  onTimeChange: (next: string) => void;
};

/** Shared 3-field inputs used by both the create form and inline task editor. */
function TaskFields({
  idPrefix,
  title,
  type,
  date,
  time,
  error,
  autoFocus,
  onTitleChange,
  onTypeChange,
  onDateChange,
  onTimeChange,
}: TaskFieldsProps) {
  return (
    <>
      <div className="space-y-1.5">
        <label htmlFor={`${idPrefix}-title`} className="text-xs font-medium text-zinc-600">
          Task
        </label>
        <input
          id={`${idPrefix}-title`}
          type="text"
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          placeholder="What needs to be done?"
          autoFocus={autoFocus}
          className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 outline-none placeholder:text-zinc-400 focus:border-zinc-950"
        />
      </div>

      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-zinc-600">Type</span>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Task type">
          <button
            type="button"
            role="radio"
            aria-checked={type === "general"}
            onClick={() => onTypeChange("general")}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              type === "general"
                ? "border-zinc-950 bg-zinc-950 text-white"
                : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-950"
            }`}
          >
            General
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={type === "timeline"}
            onClick={() => onTypeChange("timeline")}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              type === "timeline"
                ? "border-zinc-950 bg-zinc-950 text-white"
                : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-950"
            }`}
          >
            Timeline
          </button>
        </div>
      </div>

      {type === "timeline" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor={`${idPrefix}-date`}
              className="flex items-center gap-1.5 text-xs font-medium text-zinc-600"
            >
              <Calendar className="size-3.5 text-zinc-500" /> Date
            </label>
            <input
              id={`${idPrefix}-date`}
              type="date"
              required
              value={date}
              onChange={(event) => onDateChange(event.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 outline-none focus:border-zinc-950"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={`${idPrefix}-time`}
              className="flex items-center gap-1.5 text-xs font-medium text-zinc-600"
            >
              <Clock className="size-3.5 text-zinc-500" /> Time
            </label>
            <input
              id={`${idPrefix}-time`}
              type="time"
              required
              value={time}
              onChange={(event) => onTimeChange(event.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 outline-none focus:border-zinc-950"
            />
          </div>
        </div>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-600"
        >
          {error}
        </p>
      ) : null}
    </>
  );
}

export function TaskTracker() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [investmentLogs, setInvestmentLogs] = useState<InvestmentLog[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  // Form fields: 1. Task, 2. Type (General | Timeline), 3. Date & Time (when Timeline)
  const [title, setTitle] = useState("");
  const [type, setType] = useState<TaskType>("general");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [error, setError] = useState("");
  const [syncWarning, setSyncWarning] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Inline edit state for open tasks
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editType, setEditType] = useState<TaskType>("general");
  const [editDate, setEditDate] = useState("");
  const [editTime, setEditTime] = useState("");
  const [editError, setEditError] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  // Auto-updating wallpaper URL & full-screen wallpaper mode
  const [autoSetupOpen, setAutoSetupOpen] = useState(false);
  const [wallpaperOnly, setWallpaperOnly] = useState(false);
  const [wpTone, setWpTone] = useState<WallpaperTone>("white");
  const [wpVersion, setWpVersion] = useState(0);
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const current = new Date();
    const local = loadTasks();
    setTasks(local);
    setNow(current);
    setDate(todayDateKey(current));
    setTime(defaultTimeValue(current));
    setOrigin(window.location.origin);

    async function syncFromServer() {
      try {
        const [taskRes, investRes] = await Promise.all([
          fetch("/api/tasks", { cache: "no-store" }),
          fetch("/api/invest", { cache: "no-store" }),
        ]);

        if (active && investRes.ok) {
          const invPayload = (await investRes.json()) as {
            investments?: Investment[];
            logs?: InvestmentLog[];
          };
          if (Array.isArray(invPayload.investments)) {
            const logsArr = Array.isArray(invPayload.logs) ? invPayload.logs : [];
            setInvestments(invPayload.investments);
            setInvestmentLogs(logsArr);
          }
        }

        if (!taskRes.ok) return;
        const payload = (await taskRes.json()) as {
          tasks?: Task[];
          ephemeralStorage?: boolean;
        };
        const serverTasks = Array.isArray(payload.tasks) ? payload.tasks : [];
        if (!active) return;

        if (payload.ephemeralStorage) {
          setSyncWarning(
            "Vercel temporary storage detected (DATABASE_URL not set) — tasks and events will reset until Postgres is connected.",
          );
        }

        if (serverTasks.length > 0) {
          setTasks(serverTasks);
          saveTasks(serverTasks);
        } else if (local.length > 0) {
          void fetch("/api/tasks", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ tasks: local }),
          }).catch(() => undefined);
        }
      } catch {
        // Keep localStorage state if offline.
      } finally {
        if (active) {
          setHydrated(true);
          setWpVersion((v) => v + 1);
        }
      }
    }

    void syncFromServer();

    // Update clock & Today highlight automatically on day change / focus.
    const tick = () => setNow(new Date());
    const interval = window.setInterval(tick, 30_000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  async function commit(next: Task[]) {
    setTasks(next);
    saveTasks(next);
    try {
      const res = await fetch("/api/tasks", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tasks: next }),
      });
      if (!res.ok) {
        setSyncWarning("Could not sync with server — changes saved locally only.");
        return;
      }
      const payload = (await res.json().catch(() => null)) as {
        ephemeralStorage?: boolean;
      } | null;
      setSyncWarning(
        payload?.ephemeralStorage
          ? "Vercel temporary storage detected (DATABASE_URL not set) — tasks and events will reset until Postgres is connected."
          : "",
      );
      setWpVersion((v) => v + 1);
    } catch {
      setSyncWarning("Offline — changes saved locally only.");
    }
  }

  function handleSelectType(nextType: TaskType) {
    setType(nextType);
    if (nextType === "timeline") {
      if (!date) setDate(todayDateKey(now ?? new Date()));
      if (!time) setTime(defaultTimeValue(now ?? new Date()));
    }
    if (error) setError("");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Enter a task.");
      return;
    }

    if (type === "timeline" && (!date || !time)) {
      setError("Select date and time for a timeline task.");
      return;
    }

    const task: Task = {
      id: newId(),
      title: cleanTitle,
      type,
      date: type === "timeline" ? date : undefined,
      time: type === "timeline" ? time : undefined,
      done: false,
      createdAt: new Date().toISOString(),
    };

    setSubmitting(true);
    setError("");
    try {
      await commit([task, ...tasks]);
      setTitle("");
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(task: Task) {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditType(task.type);
    setEditDate(task.date || todayDateKey(now ?? new Date()));
    setEditTime(task.time || defaultTimeValue(now ?? new Date()));
    setEditError("");
  }

  function cancelEdit() {
    setEditingId(null);
    setEditError("");
  }

  function handleSelectEditType(nextType: TaskType) {
    setEditType(nextType);
    if (nextType === "timeline") {
      if (!editDate) setEditDate(todayDateKey(now ?? new Date()));
      if (!editTime) setEditTime(defaultTimeValue(now ?? new Date()));
    }
    if (editError) setEditError("");
  }

  async function handleSaveEdit(event: React.FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    if (editSaving) return;
    const cleanTitle = editTitle.trim();
    if (!cleanTitle) {
      setEditError("Enter a task.");
      return;
    }

    if (editType === "timeline" && (!editDate || !editTime)) {
      setEditError("Select date and time for a timeline task.");
      return;
    }

    setEditSaving(true);
    setEditError("");
    try {
      await commit(
        tasks.map((task) =>
          task.id === id
            ? {
                ...task,
                title: cleanTitle,
                type: editType,
                date: editType === "timeline" ? editDate : undefined,
                time: editType === "timeline" ? editTime : undefined,
              }
            : task,
        ),
      );
      setEditingId(null);
    } finally {
      setEditSaving(false);
    }
  }

  function toggleTask(id: string) {
    const target = tasks.find((task) => task.id === id);
    if (!target || target.done) return;
    if (editingId === id) cancelEdit();
    void commit(
      tasks.map((task) => (task.id === id ? { ...task, done: true } : task)),
    );
  }

  function deleteTask(id: string) {
    if (editingId === id) cancelEdit();
    void commit(tasks.filter((task) => task.id !== id));
  }

  function renderRowActions(task: Task, dark = false) {
    if (wallpaperOnly) return null;
    const btnClass = dark
      ? "rounded-lg p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
      : "rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-950";
    return (
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={() => startEdit(task)}
          aria-label={`Edit "${task.title}"`}
          className={btnClass}
        >
          <Pencil className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() => deleteTask(task.id)}
          aria-label={`Delete "${task.title}"`}
          className={btnClass}
        >
          <Trash2 className="size-4" />
        </button>
      </div>
    );
  }

  function renderEditForm(task: Task) {
    return (
      <form
        onSubmit={(event) => void handleSaveEdit(event, task.id)}
        className="w-full space-y-3 rounded-2xl border border-zinc-950 bg-white p-3.5 text-zinc-950 shadow-sm sm:p-4"
      >
        <TaskFields
          idPrefix={`edit-${task.id}`}
          title={editTitle}
          type={editType}
          date={editDate}
          time={editTime}
          error={editError}
          autoFocus
          onTitleChange={(next) => {
            setEditTitle(next);
            if (editError) setEditError("");
          }}
          onTypeChange={handleSelectEditType}
          onDateChange={(next) => {
            setEditDate(next);
            if (editError) setEditError("");
          }}
          onTimeChange={(next) => {
            setEditTime(next);
            if (editError) setEditError("");
          }}
        />
        <div className="flex items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={editSaving}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-3 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {editSaving ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                Saving…
              </>
            ) : (
              "Save"
            )}
          </button>
          <button
            type="button"
            onClick={cancelEdit}
            disabled={editSaving}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 disabled:opacity-50"
          >
            <X className="size-3.5" />
            Cancel
          </button>
        </div>
      </form>
    );
  }

  const activeNow = now ?? new Date();
  const sipSummary = useMemo(
    () => buildSipNotificationSummary(investments, activeNow, investmentLogs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [investments, investmentLogs, now],
  );
  const { today, timeline, general, done } = useMemo(
    () => groupTasksForDay(tasks, activeNow),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, now],
  );

  const dateHeader = now
    ? now.toLocaleDateString(undefined, {
        weekday: "long",
        month: "short",
        day: "numeric",
      })
    : "";

  const timeHeader = now
    ? now.toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

  const openCount = today.length + timeline.length + general.length;
  const wallpaperUrl = `${origin}/api/wallpaper?size=phone&tone=${wpTone}`;
  const previewSrc = `/api/wallpaper?size=phone&tone=${wpTone}&v=${wpVersion}`;

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(wallpaperUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure.
    }
  }

  return (
    <div className="space-y-6">
      {/* Minimal B&W Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500">
            {hydrated ? `${dateHeader} · ${timeHeader}` : "Today"}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-950">
            Tasks
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            {hydrated ? `${openCount} open · ${done.length} done` : "Loading…"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            href="/expenses"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:text-zinc-950"
          >
            <Receipt className="size-3.5" />
            Expenses
          </Link>

          <Link
            href="/invest"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:text-zinc-950"
          >
            <Landmark className="size-3.5" />
            Invest
          </Link>

          <Link
            href="/event"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:text-zinc-950"
          >
            <Timer className="size-3.5" />
            Special Event
          </Link>

          {process.env.NODE_ENV === "development" ? (
            <Link
              href="/lock-screen"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:text-zinc-950"
            >
              <Lock className="size-3.5" />
              Lock Screen
            </Link>
          ) : null}

          <button
            type="button"
            onClick={() => setAutoSetupOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              autoSetupOpen
                ? "border-zinc-950 bg-zinc-950 text-white"
                : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-950"
            }`}
          >
            <Smartphone className="size-3.5" />
            Auto Lock-Screen
          </button>

          <button
            type="button"
            onClick={() => setWallpaperOnly((v) => !v)}
            title={wallpaperOnly ? "Show add form" : "Full wallpaper view"}
            aria-label={wallpaperOnly ? "Show add form" : "Full wallpaper view"}
            className={`grid size-8 place-items-center rounded-lg border transition-colors ${
              wallpaperOnly
                ? "border-zinc-950 bg-zinc-950 text-white"
                : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-950"
            }`}
          >
            {wallpaperOnly ? (
              <Minimize2 className="size-3.5" />
            ) : (
              <Maximize2 className="size-3.5" />
            )}
          </button>
        </div>
      </header>

      {syncWarning ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-600"
        >
          {syncWarning}
        </p>
      ) : null}

      {hydrated && !wallpaperOnly && sipSummary.hasDue ? (
        <Link
          href="/invest"
          className="flex items-center justify-between gap-2 rounded-xl border border-zinc-950 bg-zinc-950 px-3.5 py-2.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
        >
          <span className="truncate">{sipSummary.title}</span>
          <span className="shrink-0 text-zinc-300">View →</span>
        </Link>
      ) : null}

      {/* Live Wallpaper URL & Preview */}
      {autoSetupOpen ? (
        <section className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950">
              Auto-updating live wallpaper URL
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-zinc-600">
              This URL renders a fresh PNG image automatically whenever you add a task and
              every day at midnight with Today&apos;s tasks highlighted at the top. Set it{" "}
              <strong className="text-zinc-950">once</strong> on your phone—no daily
              downloading needed.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600">
              <Smartphone className="size-3.5" />
              Phone Lock-Screen (1080×2400)
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWpTone("white")}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  wpTone === "white"
                    ? "border-zinc-950 bg-zinc-950 text-white"
                    : "border-zinc-200 bg-white text-zinc-600"
                }`}
              >
                White
              </button>
              <button
                type="button"
                onClick={() => setWpTone("black")}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  wpTone === "black"
                    ? "border-zinc-950 bg-zinc-950 text-white"
                    : "border-zinc-200 bg-white text-zinc-600"
                }`}
              >
                Black
              </button>
            </div>
          </div>

          {/* Live URL + Copy */}
          <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2">
            <code className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-900">
              {wallpaperUrl}
            </code>
            <button
              type="button"
              onClick={() => void copyUrl()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-950 px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
              {copied ? "Copied" : "Copy URL"}
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white p-2">
            <img
              src={previewSrc}
              alt="Live server wallpaper preview"
              className="mx-auto max-h-96 rounded-lg border border-zinc-200 object-contain"
            />
          </div>
        </section>
      ) : null}

      {/* Small 3-field form (hidden in Full Wallpaper view) */}
      {!wallpaperOnly ? (
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5"
        >
          <TaskFields
            idPrefix="task"
            title={title}
            type={type}
            date={date}
            time={time}
            error={error}
            autoFocus
            onTitleChange={(next) => {
              setTitle(next);
              if (error) setError("");
            }}
            onTypeChange={handleSelectType}
            onDateChange={(next) => {
              setDate(next);
              if (error) setError("");
            }}
            onTimeChange={(next) => {
              setTime(next);
              if (error) setError("");
            }}
          />

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Submitting…
              </>
            ) : (
              <>
                <Plus className="size-4" strokeWidth={2.5} />
                Submit
              </>
            )}
          </button>
        </form>
      ) : null}

      {/* LIVE WALLPAPER BOARD */}
      {hydrated ? (
        <div className="space-y-5">
          {/* 1. TODAY HIGHLIGHT AT THE TOP */}
          {today.length > 0 ? (
            <section
              aria-label="Today highlight"
              className="rounded-2xl bg-zinc-950 p-4 text-white shadow-sm sm:p-5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-2.5">
                <span className="text-[11px] font-bold uppercase tracking-widest text-zinc-300">
                  Today · {today.length} due
                </span>
                <span className="text-[11px] text-zinc-400">Priority</span>
              </div>

              <ul className="mt-3 divide-y divide-white/10">
                {today.map((task) => {
                  const overdue = isOverdue(task, activeNow);
                  if (editingId === task.id && !wallpaperOnly) {
                    return (
                      <li key={task.id} className="py-2.5 first:pt-0 last:pb-0">
                        {renderEditForm(task)}
                      </li>
                    );
                  }
                  return (
                    <li
                      key={task.id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={task.done}
                          aria-label={`Mark "${task.title}" as done`}
                          onClick={() => toggleTask(task.id)}
                          className="grid size-5 shrink-0 place-items-center rounded-md border border-white/40 bg-transparent text-transparent transition-colors hover:border-white"
                        >
                          <Check className="size-3.5" strokeWidth={3} />
                        </button>
                        <p className="min-w-0 flex-1 break-words text-sm font-semibold text-white">
                          {task.title}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                            overdue
                              ? "bg-red-600 text-white"
                              : "border border-white/25 text-zinc-200"
                          }`}
                        >
                          <Clock className="size-3" />
                          {formatTime12(task.time)}
                        </span>
                        {renderRowActions(task, true)}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {/* 2. UPCOMING / OTHER TIMELINE TASKS */}
          {timeline.length > 0 ? (
            <section className="space-y-2">
              <h2 className="px-1 text-[11px] font-bold uppercase tracking-widest text-zinc-500">
                Timeline
              </h2>
              <ul className="space-y-2">
                {timeline.map((task) => {
                  const overdue = isOverdue(task, activeNow);
                  if (editingId === task.id && !wallpaperOnly) {
                    return <li key={task.id}>{renderEditForm(task)}</li>;
                  }
                  return (
                    <li
                      key={task.id}
                      className="flex items-start justify-between gap-3 rounded-2xl border border-zinc-200 bg-white px-3.5 py-3 transition-colors hover:border-zinc-400 sm:px-4"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={task.done}
                          aria-label={`Mark "${task.title}" as done`}
                          onClick={() => toggleTask(task.id)}
                          className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border border-zinc-300 bg-white text-transparent transition-colors hover:border-zinc-950"
                        >
                          <Check className="size-3.5" strokeWidth={3} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-medium text-zinc-950">
                            {task.title}
                          </p>
                          <span
                            className={`mt-1.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                              overdue
                                ? "border-red-600 bg-red-600 text-white"
                                : "border-zinc-200 bg-zinc-100 text-zinc-700"
                            }`}
                          >
                            <Clock className="size-3" />
                            {formatTimelineLabel(task.date, task.time, activeNow)}
                          </span>
                        </div>
                      </div>

                      {renderRowActions(task)}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {/* 3. GENERAL TASKS */}
          {general.length > 0 ? (
            <section className="space-y-2">
              <h2 className="px-1 text-[11px] font-bold uppercase tracking-widest text-zinc-500">
                General
              </h2>
              <ul className="space-y-2">
                {general.map((task) =>
                  editingId === task.id && !wallpaperOnly ? (
                    <li key={task.id}>{renderEditForm(task)}</li>
                  ) : (
                    <li
                      key={task.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white px-3.5 py-3 transition-colors hover:border-zinc-400 sm:px-4"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={task.done}
                          aria-label={`Mark "${task.title}" as done`}
                          onClick={() => toggleTask(task.id)}
                          className="grid size-5 shrink-0 place-items-center rounded-md border border-zinc-300 bg-white text-transparent transition-colors hover:border-zinc-950"
                        >
                          <Check className="size-3.5" strokeWidth={3} />
                        </button>
                        <p className="min-w-0 flex-1 break-words text-sm font-medium text-zinc-950">
                          {task.title}
                        </p>
                      </div>

                      {renderRowActions(task)}
                    </li>
                  ),
                )}
              </ul>
            </section>
          ) : null}

          {/* Empty State */}
          {today.length === 0 && timeline.length === 0 && general.length === 0 && done.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-10 text-center text-xs text-zinc-500">
              No tasks yet. Add one above.
            </p>
          ) : null}

          {/* 4. DONE (History) */}
          {done.length > 0 && !wallpaperOnly ? (
            <section className="space-y-2 pt-2">
              <h2 className="px-1 text-[11px] font-bold uppercase tracking-widest text-zinc-400">
                Done ({done.length})
              </h2>
              <ul className="space-y-1.5">
                {done.map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 opacity-60 sm:px-4"
                  >
                    <span
                      aria-hidden="true"
                      className="grid size-5 shrink-0 place-items-center rounded-md border border-zinc-950 bg-zinc-950 text-white"
                    >
                      <Check className="size-3.5" strokeWidth={3} />
                    </span>
                    <p className="min-w-0 flex-1 truncate text-sm text-zinc-500 line-through">
                      {task.title}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
