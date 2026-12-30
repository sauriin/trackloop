"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Download,
  Eye,
  ImagePlus,
  Landmark,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  formatEventSubline,
  formatTime12,
  formatTimelineLabel,
  getEventCountdown,
  groupTasksForDay,
  isOverdue,
  loadSpecialEvents,
  loadTasks,
  pickActiveSpecialEvent,
  saveSpecialEvents,
  saveTasks,
  sortSpecialEvents,
  type SpecialEventConfig,
  type Task,
} from "@/lib/tasks";

/** Resizes/compresses an uploaded image client-side into a compact JPEG data URL. */
async function compressImageFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file.");
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not decode the selected image."));
    el.src = rawDataUrl;
  });

  const maxSide = 1800;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return rawDataUrl;

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  return canvas.toDataURL("image/jpeg", 0.86);
}

function formatTwoDigits(value: number): string {
  const s = String(value).padStart(2, "0");
  return `${s[0]} ${s[1]}`;
}

export function DoomsdayView() {
  const [events, setEvents] = useState<SpecialEventConfig[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [tasksHydrated, setTasksHydrated] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  const [wallpaperOnly, setWallpaperOnly] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);

  // Queue + Add/Edit Event drawer state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDate, setDraftDate] = useState("2026-12-25");
  const [draftTime, setDraftTime] = useState("00:00");
  const [draftImage, setDraftImage] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    const localEvents = loadSpecialEvents();
    const localTasks = loadTasks();
    setEvents(localEvents);
    setTasks(localTasks);
    setNow(new Date());

    async function syncFromServer() {
      try {
        const [eventRes, taskRes] = await Promise.all([
          fetch("/api/event", { cache: "no-store" }),
          fetch("/api/tasks", { cache: "no-store" }),
        ]);

        if (active && eventRes.ok) {
          const payload = (await eventRes.json()) as {
            events?: SpecialEventConfig[];
            ephemeralStorage?: boolean;
          };
          if (payload.ephemeralStorage) {
            setStorageWarning(
              "Vercel temporary storage detected (DATABASE_URL not set) — events and tasks will reset until Postgres is connected.",
            );
          }
          if (Array.isArray(payload.events)) {
            const sorted = sortSpecialEvents(payload.events);
            setEvents(sorted);
            saveSpecialEvents(sorted);
          }
        }

        if (active && taskRes.ok) {
          const taskPayload = (await taskRes.json()) as { tasks?: Task[] };
          if (Array.isArray(taskPayload.tasks)) {
            setTasks(taskPayload.tasks);
            saveTasks(taskPayload.tasks);
          }
        }
      } catch {
        // Keep localStorage fallback if offline.
      } finally {
        if (active) setTasksHydrated(true);
      }
    }

    void syncFromServer();

    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  function markTaskDone(id: string) {
    const target = tasks.find((t) => t.id === id);
    if (!target || target.done) return;
    const next = tasks.map((t) => (t.id === id ? { ...t, done: true } : t));
    setTasks(next);
    saveTasks(next);
    void fetch("/api/tasks", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tasks: next }),
    }).catch(() => undefined);
  }

  function startNewEventDraft() {
    setEditingId(null);
    setDraftTitle("");
    setDraftDate("2026-12-25");
    setDraftTime("00:00");
    setDraftImage(null);
    setError("");
  }

  function startEditEvent(ev: SpecialEventConfig) {
    setEditingId(ev.id);
    setDraftTitle(ev.title);
    setDraftDate(ev.targetDate);
    setDraftTime(ev.targetTime);
    setDraftImage(ev.imageDataUrl);
    setError("");
    setEditorOpen(true);
  }

  function openPanel() {
    if (!editingId) {
      startNewEventDraft();
    }
    setEditorOpen(true);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    try {
      const compressed = await compressImageFile(file);
      setDraftImage(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process image.");
    } finally {
      e.target.value = "";
    }
  }

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;

    const cleanTitle = draftTitle.trim();
    if (!cleanTitle) {
      setError("Enter an event name.");
      return;
    }
    if (!draftDate || !draftTime) {
      setError("Select date and time for the event.");
      return;
    }

    const id =
      editingId ??
      (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `ev_${Date.now()}`);

    const nextEvent: SpecialEventConfig = {
      id,
      title: cleanTitle,
      targetDate: draftDate,
      targetTime: draftTime,
      imageDataUrl: draftImage,
      updatedAt: new Date().toISOString(),
    };

    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/event", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(nextEvent),
      });
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        setError(errPayload?.error || "Could not save special event.");
        return;
      }
      const payload = (await res.json()) as {
        events?: SpecialEventConfig[];
        ephemeralStorage?: boolean;
      };
      if (payload.ephemeralStorage) {
        setStorageWarning(
          "Vercel temporary storage detected (DATABASE_URL not set) — events and tasks will reset until Postgres is connected.",
        );
      }
      const nextList = sortSpecialEvents(
        Array.isArray(payload.events)
          ? payload.events
          : [...events.filter((item) => item.id !== id), nextEvent],
      );
      setEvents(nextList);
      saveSpecialEvents(nextList);
      startNewEventDraft();
    } catch {
      const nextList = sortSpecialEvents([
        ...events.filter((item) => item.id !== id),
        nextEvent,
      ]);
      setEvents(nextList);
      saveSpecialEvents(nextList);
      setError("Saved locally — could not reach server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (saving || deletingId) return;
    if (previewId === id) setPreviewId(null);
    if (editingId === id) startNewEventDraft();

    setDeletingId(id);
    setError("");
    try {
      const res = await fetch(`/api/event?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        const payload = (await res.json()) as { events?: SpecialEventConfig[] };
        const nextList = sortSpecialEvents(
          Array.isArray(payload.events) ? payload.events : [],
        );
        setEvents(nextList);
        saveSpecialEvents(nextList);
        return;
      }
      setError("Could not delete special event on server.");
    } catch {
      const nextList = sortSpecialEvents(events.filter((ev) => ev.id !== id));
      setEvents(nextList);
      saveSpecialEvents(nextList);
    } finally {
      setDeletingId(null);
    }
  }

  const activeNow = now ?? new Date();
  const { today, timeline, general } = useMemo(
    () => groupTasksForDay(tasks, activeNow),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, now],
  );
  const hasOpenTasks =
    tasksHydrated && (today.length > 0 || timeline.length > 0 || general.length > 0);

  const selection = useMemo(
    () => pickActiveSpecialEvent(events, now ?? new Date(), previewId),
    [events, now, previewId],
  );
  const activeEvent = selection.active;
  const liveEvent = useMemo(
    () => pickActiveSpecialEvent(events, now ?? new Date(), null).active,
    [events, now],
  );

  const activeImageSrc =
    editorOpen && draftImage ? draftImage : activeEvent?.imageDataUrl || null;
  const countdown = activeEvent && now ? getEventCountdown(activeEvent, now) : null;
  const units = countdown
    ? [
        { label: "MONTHS", value: countdown.months },
        { label: "DAYS", value: countdown.days },
        { label: "HOURS", value: countdown.hours },
        { label: "MINUTES", value: countdown.minutes },
        { label: "SECONDS", value: countdown.seconds },
      ]
    : [];

  const headline = (countdown?.title || activeEvent?.title || "").toUpperCase();
  const wallpaperHref = previewId
    ? `/api/event/wallpaper?size=phone&tz=Asia/Kolkata&id=${encodeURIComponent(previewId)}&v=${encodeURIComponent(activeEvent?.updatedAt ?? "0")}`
    : `/api/event/wallpaper?size=phone&tz=Asia/Kolkata&v=${encodeURIComponent(activeEvent?.updatedAt ?? "0")}`;

  return (
    <main className="relative min-h-dvh w-full overflow-hidden bg-[#09090b] text-white select-none">
      {/* Custom Uploaded Wallpaper for Active (or Previewed) Special Event */}
      {activeImageSrc ? (
        <img
          src={activeImageSrc}
          alt={activeEvent?.title || "Special Event Wallpaper"}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top"
        />
      ) : null}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-black/25 to-black/85"
      />

      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 px-4 py-6">
        {/* Top Controls */}
        <header className="relative z-20 flex flex-wrap items-center justify-between gap-2">
          {!wallpaperOnly ? (
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/55 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur-md transition-colors hover:border-white/45 hover:text-white"
            >
              <ArrowLeft className="size-3.5" />
              Tasks
            </Link>
          ) : null}

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {!wallpaperOnly ? (
              <>
                <Link
                  href="/expenses"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/55 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur-md transition-colors hover:border-white/45 hover:text-white"
                >
                  <Receipt className="size-3.5" />
                  Expenses
                </Link>

                <Link
                  href="/invest"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/55 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur-md transition-colors hover:border-white/45 hover:text-white"
                >
                  <Landmark className="size-3.5" />
                  Invest
                </Link>

                {previewId ? (
                  <button
                    type="button"
                    onClick={() => setPreviewId(null)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/50 bg-amber-950/70 px-3 py-1.5 text-xs font-medium text-amber-100 backdrop-blur-md hover:border-amber-200"
                  >
                    Back to live
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => (editorOpen ? setEditorOpen(false) : openPanel())}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium backdrop-blur-md transition-colors ${
                    editorOpen
                      ? "border-white bg-white text-zinc-950"
                      : "border-white/20 bg-black/55 text-white/90 hover:border-white/45 hover:text-white"
                  }`}
                >
                  <ImagePlus className="size-3.5" />
                  Events ({events.length})
                </button>

                <a
                  href={wallpaperHref}
                  download="event-wallpaper.png"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/55 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur-md transition-colors hover:border-white/45 hover:text-white"
                >
                  <Download className="size-3.5" />
                  Save Wallpaper
                </a>

                {process.env.NODE_ENV === "development" ? (
                  <Link
                    href="/lock-screen"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/55 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur-md transition-colors hover:border-white/45 hover:text-white"
                  >
                    <Lock className="size-3.5" />
                    Test Lock Screen
                  </Link>
                ) : null}
              </>
            ) : null}

            <button
              type="button"
              onClick={() => setWallpaperOnly((v) => !v)}
              title={wallpaperOnly ? "Show controls" : "Fullscreen wallpaper"}
              aria-label={wallpaperOnly ? "Show controls" : "Fullscreen wallpaper"}
              className="grid size-8 place-items-center rounded-xl border border-white/20 bg-black/55 text-white/90 backdrop-blur-md transition-colors hover:border-white/45 hover:text-white"
            >
              {wallpaperOnly ? (
                <Minimize2 className="size-3.5" />
              ) : (
                <Maximize2 className="size-3.5" />
              )}
            </button>
          </div>
        </header>

        {/* Storage warning banner if deployed without Postgres */}
        {storageWarning && !wallpaperOnly ? (
          <p
            role="alert"
            className="rounded-2xl border border-red-400/50 bg-red-950/85 px-3.5 py-2.5 text-xs font-medium text-red-200 backdrop-blur-md"
          >
            {storageWarning}
          </p>
        ) : null}

        {/* Events Queue + Upload Drawer */}
        {editorOpen && !wallpaperOnly ? (
          <div
            aria-label="Special events queue and uploader"
            className="mx-auto max-h-[76dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-3xl border border-white/20 bg-black/85 p-5 shadow-2xl backdrop-blur-md"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Special Events Queue
                </h2>
                <p className="text-[11px] text-zinc-400">
                  Auto-switches to the next event when the current one ends.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Close events panel"
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Queued Events List */}
            {events.length > 0 ? (
              <ul className="space-y-2">
                {events.map((ev) => {
                  const isLive = liveEvent?.id === ev.id;
                  const isUpcoming = selection.upcomingIds.has(ev.id);
                  const isPreviewing = previewId === ev.id;
                  return (
                    <li
                      key={ev.id}
                      className={`flex items-center gap-3 rounded-2xl border p-2.5 ${
                        isLive || isPreviewing
                          ? "border-white/45 bg-white/10"
                          : "border-white/15 bg-white/5"
                      }`}
                    >
                      {ev.imageDataUrl ? (
                        <img
                          src={ev.imageDataUrl}
                          alt={ev.title}
                          className="h-12 w-9 shrink-0 rounded-lg border border-white/15 object-cover"
                        />
                      ) : (
                        <div className="grid h-12 w-9 shrink-0 place-items-center rounded-lg border border-white/15 bg-zinc-900 text-zinc-500">
                          <ImagePlus className="size-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-semibold text-white">
                            {ev.title}
                          </p>
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                              isLive
                                ? "bg-white text-zinc-950"
                                : isUpcoming
                                  ? "border border-white/25 text-zinc-200"
                                  : "border border-zinc-600 text-zinc-400"
                            }`}
                          >
                            {isLive ? "Active" : isUpcoming ? "Queued" : "Ended"}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-zinc-400">
                          {formatEventSubline(ev)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewId((cur) => (cur === ev.id ? null : ev.id));
                            setEditorOpen(false);
                          }}
                          aria-label={`Preview "${ev.title}"`}
                          title="Preview wallpaper"
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                        >
                          <Eye className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditEvent(ev)}
                          aria-label={`Edit "${ev.title}"`}
                          title="Edit event"
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === ev.id}
                          onClick={() => void handleDelete(ev.id)}
                          aria-label={`Delete "${ev.title}"`}
                          title="Delete event"
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-red-400 disabled:opacity-50"
                        >
                          {deletingId === ev.id ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="size-3.5" />
                          )}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="rounded-2xl border border-dashed border-white/15 bg-white/5 px-3 py-4 text-center text-xs text-zinc-400">
                No special events yet. Add one below.
              </p>
            )}

            {/* Add / Edit Form */}
            <form
              onSubmit={(e) => void handleSave(e)}
              aria-label="Add or edit special event wallpaper"
              className="space-y-3 border-t border-white/15 pt-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  {editingId ? "Edit Event" : "Add Next Event"}
                </h3>
                {editingId ? (
                  <button
                    type="button"
                    onClick={startNewEventDraft}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 hover:text-white"
                  >
                    <Plus className="size-3" />
                    New event
                  </button>
                ) : null}
              </div>

              {/* Image Upload Box */}
              <div className="flex items-center gap-3 rounded-2xl border border-dashed border-white/25 bg-white/5 p-3">
                {draftImage ? (
                  <img
                    src={draftImage}
                    alt="Draft wallpaper preview"
                    className="h-14 w-10 shrink-0 rounded-lg border border-white/15 object-cover"
                  />
                ) : (
                  <div className="grid h-14 w-10 shrink-0 place-items-center rounded-lg border border-white/15 bg-zinc-900 text-zinc-500">
                    <ImagePlus className="size-4" />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <input
                    ref={fileInputRef}
                    id="event-wallpaper-upload"
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleFileChange(e)}
                    className="sr-only"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="event-wallpaper-upload"
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 transition-opacity hover:opacity-90"
                    >
                      <ImagePlus className="size-3.5" />
                      {draftImage ? "Change image" : "Upload image"}
                    </label>

                    {draftImage ? (
                      <button
                        type="button"
                        onClick={() => setDraftImage(null)}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/20 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/40 hover:text-white"
                      >
                        <RotateCcw className="size-3" />
                        Remove image
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="event-title"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Special Event
                </label>
                <input
                  id="event-title"
                  type="text"
                  value={draftTitle}
                  onChange={(e) => {
                    setDraftTitle(e.target.value);
                    if (error) setError("");
                  }}
                  placeholder="e.g. MERRY CHRISTMAS"
                  className="w-full rounded-xl border border-white/20 bg-black/60 px-3 py-2 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="event-date"
                    className="flex items-center gap-1.5 text-xs font-medium text-zinc-300"
                  >
                    <Calendar className="size-3.5" /> Date
                  </label>
                  <input
                    id="event-date"
                    type="date"
                    required
                    value={draftDate}
                    onChange={(e) => {
                      setDraftDate(e.target.value);
                      if (error) setError("");
                    }}
                    className="w-full rounded-xl border border-white/20 bg-black/60 px-3 py-2 text-sm text-white outline-none focus:border-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="event-time"
                    className="flex items-center gap-1.5 text-xs font-medium text-zinc-300"
                  >
                    <Clock className="size-3.5" /> Time
                  </label>
                  <input
                    id="event-time"
                    type="time"
                    required
                    value={draftTime}
                    onChange={(e) => {
                      setDraftTime(e.target.value);
                      if (error) setError("");
                    }}
                    className="w-full rounded-xl border border-white/20 bg-black/60 px-3 py-2 text-sm text-white outline-none focus:border-white"
                  />
                </div>
              </div>

              {error ? (
                <p
                  role="alert"
                  className="rounded-xl border border-red-400/40 bg-red-950/70 px-3 py-2 text-xs font-medium text-red-300"
                >
                  {error}
                </p>
              ) : null}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      Saving…
                    </>
                  ) : editingId ? (
                    "Save Changes"
                  ) : (
                    "Add Event"
                  )}
                </button>
                {editingId ? (
                  <button
                    type="button"
                    onClick={startNewEventDraft}
                    disabled={saving}
                    className="rounded-xl border border-white/20 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-white/40 hover:text-white"
                  >
                    Cancel
                  </button>
                ) : null}
              </div>
            </form>
          </div>
        ) : null}

        {/* TOP: Regular Daily Tasks in same B&W layout */}
        {hasOpenTasks ? (
          <section
            aria-label="Regular tasks"
            className="mx-auto w-full max-w-xl space-y-4 text-left"
          >
            {today.length > 0 ? (
              <div className="rounded-2xl bg-zinc-950/90 p-4 text-white shadow-sm backdrop-blur-md sm:p-5">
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
                            onClick={() => markTaskDone(task.id)}
                            className="grid size-5 shrink-0 place-items-center rounded-md border border-white/40 bg-transparent text-transparent transition-colors hover:border-white"
                          >
                            <Check className="size-3.5" strokeWidth={3} />
                          </button>
                          <span className="min-w-0 flex-1 break-words text-sm font-semibold text-white">
                            {task.title}
                          </span>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                            overdue
                              ? "bg-red-600 text-white"
                              : "border border-white/25 text-zinc-200"
                          }`}
                        >
                          <Clock className="size-3" />
                          {formatTime12(task.time)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {timeline.length > 0 ? (
              <div className="space-y-2">
                <h2 className="px-1 text-[11px] font-bold uppercase tracking-widest text-white/75 drop-shadow">
                  Timeline
                </h2>
                <ul className="space-y-2">
                  {timeline.map((task) => {
                    const overdue = isOverdue(task, activeNow);
                    return (
                      <li
                        key={task.id}
                        className="flex items-start gap-3 rounded-2xl border border-zinc-200 bg-white/95 px-3.5 py-3 text-zinc-950 backdrop-blur-md sm:px-4"
                      >
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={task.done}
                          aria-label={`Mark "${task.title}" as done`}
                          onClick={() => markTaskDone(task.id)}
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
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {general.length > 0 ? (
              <div className="space-y-2">
                <h2 className="px-1 text-[11px] font-bold uppercase tracking-widest text-white/75 drop-shadow">
                  General
                </h2>
                <ul className="space-y-2">
                  {general.map((task) => (
                    <li
                      key={task.id}
                      className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white/95 px-3.5 py-3 text-zinc-950 backdrop-blur-md sm:px-4"
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={task.done}
                        aria-label={`Mark "${task.title}" as done`}
                        onClick={() => markTaskDone(task.id)}
                        className="grid size-5 shrink-0 place-items-center rounded-md border border-zinc-300 bg-white text-transparent transition-colors hover:border-zinc-950"
                      >
                        <Check className="size-3.5" strokeWidth={3} />
                      </button>
                      <span className="min-w-0 flex-1 break-words text-sm font-medium text-zinc-950">
                        {task.title}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* BOTTOM: Cinematic Borderless Floating Countdown OR empty prompt */}
        {activeEvent ? (
          <section
            aria-label="Special event live countdown"
            className="mt-auto flex w-full flex-col items-center pb-20 text-center sm:pb-24"
          >
            <h1 className="text-base font-bold uppercase tracking-[0.26em] text-white drop-shadow-[0_2px_14px_rgba(0,0,0,0.9)] sm:text-2xl sm:tracking-[0.3em]">
              {headline}
            </h1>

            <div className="mt-4 flex items-start justify-center gap-2 sm:mt-5 sm:gap-5">
              {units.map((unit, idx) => (
                <React.Fragment key={unit.label}>
                  <div className="flex flex-col items-center">
                    <span className="whitespace-nowrap text-2xl font-normal tracking-[0.12em] tabular-nums text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.95)] sm:text-5xl md:text-6xl">
                      {now ? formatTwoDigits(unit.value) : "- -"}
                    </span>
                    <span className="mt-2 text-[8px] font-semibold uppercase tracking-[0.22em] text-white/85 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] sm:mt-3 sm:text-[11px] sm:tracking-[0.28em]">
                      {unit.label}
                    </span>
                  </div>

                  {idx < units.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className="pt-0.5 text-xl font-light text-white/90 drop-shadow-[0_4px_20px_rgba(0,0,0,0.95)] sm:text-4xl md:text-5xl"
                    >
                      :
                    </span>
                  ) : null}
                </React.Fragment>
              ))}
            </div>

            {!wallpaperOnly && selection.nextUpcoming ? (
              <p className="mt-5 text-[10px] font-medium uppercase tracking-[0.2em] text-white/60 drop-shadow">
                Next: {selection.nextUpcoming.title} ·{" "}
                {formatEventSubline(selection.nextUpcoming)}
              </p>
            ) : null}
          </section>
        ) : !wallpaperOnly && !editorOpen && tasksHydrated ? (
          <section
            aria-label="No active special event"
            className="mt-auto flex w-full flex-col items-center pb-20 text-center"
          >
            <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-black/65 p-5 backdrop-blur-md">
              <p className="text-sm font-semibold text-white">
                {events.length > 0 ? "Special event ended" : "No special event yet"}
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                {events.length > 0
                  ? "No upcoming event is queued — add a new one or update an existing event."
                  : "Add your own event image, title, date, and countdown time."}
              </p>
              <button
                type="button"
                onClick={openPanel}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:opacity-90"
              >
                <Plus className="size-3.5" />
                {events.length > 0 ? "Manage Events" : "Add Special Event"}
              </button>
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
