"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Check,
  Clock,
  Copy,
  Maximize2,
  Minimize2,
  Monitor,
  Plus,
  RefreshCw,
  Smartphone,
  Terminal,
  Trash2,
} from "lucide-react";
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

type WallpaperSize = "phone" | "desktop";
type WallpaperTone = "white" | "black";
type StorageMode = "postgres" | "sqlite-local" | "sqlite-tmp";

type AppLogEntry = {
  id: string;
  source: string;
  level: "info" | "error";
  message: string;
  meta?: string;
  createdAt: string;
};

function newId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function TaskTracker() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  // Form fields: 1. Task, 2. Type (General | Timeline), 3. Date & Time (when Timeline)
  const [title, setTitle] = useState("");
  const [type, setType] = useState<TaskType>("general");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [error, setError] = useState("");

  // Auto-updating wallpaper URL & full-screen wallpaper mode
  const [autoSetupOpen, setAutoSetupOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [logs, setLogs] = useState<AppLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [storageMode, setStorageMode] = useState<StorageMode | null>(null);
  const [logInput, setLogInput] = useState("");
  const [logSaving, setLogSaving] = useState(false);
  const [wallpaperOnly, setWallpaperOnly] = useState(false);
  const [wpSize, setWpSize] = useState<WallpaperSize>("phone");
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
        const res = await fetch("/api/tasks", { cache: "no-store" });
        if (!res.ok) return;
        const payload = (await res.json()) as { tasks?: Task[]; storage?: StorageMode };
        const serverTasks = Array.isArray(payload.tasks) ? payload.tasks : [];
        if (!active) return;
        if (payload.storage) setStorageMode(payload.storage);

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

  function commit(next: Task[]) {
    setTasks(next);
    saveTasks(next);
    void fetch("/api/tasks", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tasks: next }),
    })
      .then(() => setWpVersion((v) => v + 1))
      .catch(() => undefined);
  }

  function handleSelectType(nextType: TaskType) {
    setType(nextType);
    if (nextType === "timeline") {
      if (!date) setDate(todayDateKey(now ?? new Date()));
      if (!time) setTime(defaultTimeValue(now ?? new Date()));
    }
    if (error) setError("");
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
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

    commit([task, ...tasks]);
    setTitle("");
    setError("");
  }

  function toggleTask(id: string) {
    commit(
      tasks.map((task) => (task.id === id ? { ...task, done: !task.done } : task)),
    );
  }

  function deleteTask(id: string) {
    commit(tasks.filter((task) => task.id !== id));
  }

  function clearDone() {
    commit(tasks.filter((task) => !task.done));
  }

  const activeNow = now ?? new Date();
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
  const wallpaperUrl = `${origin}/api/wallpaper?size=${wpSize}&tone=${wpTone}`;
  const previewSrc = `/api/wallpaper?size=${wpSize}&tone=${wpTone}&preview=1&v=${wpVersion}`;
  const logsApiUrl = `${origin}/api/logs`;

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(wallpaperUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure.
    }
  }

  async function loadLogs() {
    setLogsLoading(true);
    try {
      const res = await fetch("/api/logs", { cache: "no-store" });
      if (!res.ok) return;
      const payload = (await res.json()) as {
        storage?: StorageMode;
        logs?: AppLogEntry[];
      };
      if (payload.storage) setStorageMode(payload.storage);
      if (Array.isArray(payload.logs)) setLogs(payload.logs);
    } catch {
      // Ignore offline error.
    } finally {
      setLogsLoading(false);
    }
  }

  async function submitLog(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = logInput.trim();
    if (!message || logSaving) return;
    setLogSaving(true);
    try {
      const res = await fetch("/api/logs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          source: "automate",
          level: "error",
          message,
        }),
      });
      if (res.ok) {
        setLogInput("");
        await loadLogs();
      }
    } finally {
      setLogSaving(false);
    }
  }

  async function clearLogs() {
    setLogsLoading(true);
    try {
      const res = await fetch("/api/logs", { method: "DELETE" });
      if (res.ok) setLogs([]);
    } finally {
      setLogsLoading(false);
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

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const next = !logsOpen;
              setLogsOpen(next);
              if (next) void loadLogs();
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              logsOpen
                ? "border-zinc-950 bg-zinc-950 text-white"
                : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-950"
            }`}
          >
            <Terminal className="size-3.5" />
            Logs
          </button>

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

      {/* Server & Automate Logs Panel */}
      {logsOpen ? (
        <section className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950">
                Wallpaper &amp; Device Logs
              </h2>
              <p className="mt-0.5 text-xs text-zinc-600">
                Storage:{" "}
                <strong className="text-zinc-950">
                  {storageMode === "postgres"
                    ? "Neon Postgres (shared)"
                    : storageMode === "sqlite-tmp"
                      ? "Vercel /tmp (ephemeral — connect Neon DATABASE_URL)"
                      : "Local SQLite"}
                </strong>
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void loadLogs()}
                disabled={logsLoading}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 disabled:opacity-50"
              >
                <RefreshCw className={`size-3 ${logsLoading ? "animate-spin" : ""}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => void clearLogs()}
                disabled={logsLoading || logs.length === 0}
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 disabled:opacity-40"
              >
                Clear
              </button>
            </div>
          </div>

          <form onSubmit={(e) => void submitLog(e)} className="flex gap-2">
            <input
              type="text"
              value={logInput}
              onChange={(e) => setLogInput(e.target.value)}
              placeholder="Paste Automate error or phone failure log…"
              className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none"
            />
            <button
              type="submit"
              disabled={logSaving || !logInput.trim()}
              className="shrink-0 rounded-xl bg-zinc-950 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-40"
            >
              {logSaving ? "Saving…" : "Save log"}
            </button>
          </form>

          <p className="text-[11px] text-zinc-500">
            Automate failures can also <code className="font-mono">POST</code> text directly to{" "}
            <code className="font-mono text-zinc-800">{logsApiUrl}</code>.
          </p>

          {logs.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-300 bg-white px-3 py-4 text-center text-xs text-zinc-500">
              No log entries yet. Hit /api/wallpaper or paste an Automate error above.
            </p>
          ) : (
            <ul className="max-h-64 space-y-1.5 overflow-y-auto">
              {logs.map((entry) => (
                <li
                  key={entry.id}
                  className={`rounded-xl border px-3 py-2 text-xs ${
                    entry.level === "error"
                      ? "border-zinc-950 bg-zinc-950 text-white"
                      : "border-zinc-200 bg-white text-zinc-900"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider opacity-70">
                    <span>
                      {entry.source} · {entry.level}
                    </span>
                    <span>
                      {new Date(entry.createdAt).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="mt-1 break-words font-mono text-[11px] leading-relaxed">
                    {entry.message}
                  </p>
                  {entry.meta ? (
                    <p className="mt-0.5 break-all font-mono text-[10px] opacity-70">
                      {entry.meta}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {/* Auto-Updating Lock-Screen Wallpaper URL & 1-Time Setup */}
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
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWpSize("phone")}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  wpSize === "phone"
                    ? "border-zinc-950 bg-zinc-950 text-white"
                    : "border-zinc-200 bg-white text-zinc-600"
                }`}
              >
                <Smartphone className="size-3.5" /> Phone
              </button>
              <button
                type="button"
                onClick={() => setWpSize("desktop")}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  wpSize === "desktop"
                    ? "border-zinc-950 bg-zinc-950 text-white"
                    : "border-zinc-200 bg-white text-zinc-600"
                }`}
              >
                <Monitor className="size-3.5" /> Desktop
              </button>
            </div>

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

          <div className="grid gap-3 text-xs text-zinc-600 sm:grid-cols-2">
            <div className="rounded-xl border border-zinc-200 bg-white p-3">
              <p className="font-semibold text-zinc-950">Android (1-time setup)</p>
              <p className="mt-1 leading-relaxed">
                In <strong>Automate</strong> (free on Play Store): Trigger{" "}
                <em>Time / Every 1h</em> → <strong>HTTP request (GET)</strong> to your
                deployed URL → save to <code className="font-mono">wallpaper.png</code> →{" "}
                <strong>Wallpaper lock screen set</strong>.
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-3">
              <p className="font-semibold text-zinc-950">iPhone (1-time setup)</p>
              <p className="mt-1 leading-relaxed">
                In <strong>Shortcuts → Automation</strong>: Daily at <em>6:00 AM</em> →{" "}
                <strong>Get Contents of URL</strong> (paste URL) →{" "}
                <strong>Set Wallpaper Photo (Lock Screen)</strong>.
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white p-2">
            <img
              src={previewSrc}
              alt="Live server wallpaper preview"
              className={`mx-auto rounded-lg border border-zinc-200 object-contain ${
                wpSize === "phone" ? "max-h-96" : "w-full"
              }`}
            />
          </div>
        </section>
      ) : null}

      {/* Small 3-field form (hidden in Full Wallpaper view) */}
      {!wallpaperOnly ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5"
        >
          {/* 1. Task */}
          <div className="space-y-1.5">
            <label htmlFor="task-input" className="text-xs font-medium text-zinc-600">
              1. Task
            </label>
            <input
              id="task-input"
              type="text"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (error) setError("");
              }}
              placeholder="What needs to be done?"
              autoFocus
              className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 outline-none placeholder:text-zinc-400 focus:border-zinc-950"
            />
          </div>

          {/* 2. Type: General and Timeline */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-zinc-600">2. Type</span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Task type">
              <button
                type="button"
                role="radio"
                aria-checked={type === "general"}
                onClick={() => handleSelectType("general")}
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
                onClick={() => handleSelectType("timeline")}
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

          {/* 3. Date & Time (only when Timeline is selected) */}
          {type === "timeline" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="task-date"
                  className="flex items-center gap-1.5 text-xs font-medium text-zinc-600"
                >
                  <Calendar className="size-3.5 text-zinc-500" /> Date
                </label>
                <input
                  id="task-date"
                  type="date"
                  required
                  value={date}
                  onChange={(event) => {
                    setDate(event.target.value);
                    if (error) setError("");
                  }}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 outline-none focus:border-zinc-950"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="task-time"
                  className="flex items-center gap-1.5 text-xs font-medium text-zinc-600"
                >
                  <Clock className="size-3.5 text-zinc-500" /> Time
                </label>
                <input
                  id="task-time"
                  type="time"
                  required
                  value={time}
                  onChange={(event) => {
                    setTime(event.target.value);
                    if (error) setError("");
                  }}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 outline-none focus:border-zinc-950"
                />
              </div>
            </div>
          ) : null}

          {error ? <p className="text-xs font-medium text-zinc-900">{error}</p> : null}

          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-85"
          >
            <Plus className="size-4" strokeWidth={2.5} />
            Add task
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
                              ? "bg-white text-zinc-950"
                              : "border border-white/25 text-zinc-200"
                          }`}
                        >
                          <Clock className="size-3" />
                          {formatTime12(task.time)}
                        </span>
                        {!wallpaperOnly ? (
                          <button
                            type="button"
                            onClick={() => deleteTask(task.id)}
                            aria-label={`Delete "${task.title}"`}
                            className="rounded-lg p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        ) : null}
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
                                ? "border-zinc-950 bg-zinc-950 text-white"
                                : "border-zinc-200 bg-zinc-100 text-zinc-700"
                            }`}
                          >
                            <Clock className="size-3" />
                            {formatTimelineLabel(task.date, task.time, activeNow)}
                          </span>
                        </div>
                      </div>

                      {!wallpaperOnly ? (
                        <button
                          type="button"
                          onClick={() => deleteTask(task.id)}
                          aria-label={`Delete "${task.title}"`}
                          className="shrink-0 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      ) : null}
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
                {general.map((task) => (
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

                    {!wallpaperOnly ? (
                      <button
                        type="button"
                        onClick={() => deleteTask(task.id)}
                        aria-label={`Delete "${task.title}"`}
                        className="shrink-0 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* Empty State */}
          {today.length === 0 && timeline.length === 0 && general.length === 0 && done.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-10 text-center text-xs text-zinc-500">
              No tasks yet. Add one above.
            </p>
          ) : null}

          {/* 4. DONE */}
          {done.length > 0 && !wallpaperOnly ? (
            <section className="space-y-2 pt-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
                  Done ({done.length})
                </h2>
                <button
                  type="button"
                  onClick={clearDone}
                  className="text-xs font-medium text-zinc-500 hover:text-zinc-950"
                >
                  Clear done
                </button>
              </div>
              <ul className="space-y-1.5">
                {done.map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 opacity-60 sm:px-4"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={task.done}
                        aria-label={`Mark "${task.title}" as open`}
                        onClick={() => toggleTask(task.id)}
                        className="grid size-5 shrink-0 place-items-center rounded-md border border-zinc-950 bg-zinc-950 text-white"
                      >
                        <Check className="size-3.5" strokeWidth={3} />
                      </button>
                      <p className="min-w-0 flex-1 truncate text-sm text-zinc-500 line-through">
                        {task.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteTask(task.id)}
                      aria-label={`Delete "${task.title}"`}
                      className="rounded-lg p-1 text-zinc-400 hover:text-zinc-950"
                    >
                      <Trash2 className="size-4" />
                    </button>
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
