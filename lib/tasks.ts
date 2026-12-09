export type TaskType = "general" | "timeline";

export type Task = {
  id: string;
  title: string;
  type: TaskType;
  /** `YYYY-MM-DD`, present when `type === "timeline"`. */
  date?: string;
  /** `HH:MM`, present when `type === "timeline"`. */
  time?: string;
  done: boolean;
  createdAt: string;
};

const STORAGE_KEY = "trackloop.tasks.v1";

export function todayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function defaultTimeValue(now = new Date()): string {
  const next = new Date(now.getTime() + 60 * 60_000);
  const hh = String(next.getHours()).padStart(2, "0");
  return `${hh}:00`;
}

export function formatTime12(time?: string): string {
  if (!time) return "";
  const [hh, mm] = time.split(":").map(Number);
  const sample = new Date(2026, 0, 1, hh ?? 0, mm ?? 0);
  return sample.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatTimelineLabel(date?: string, time?: string, now = new Date()): string {
  if (!date) return "";
  const [y, m, d] = date.split("-").map(Number);
  const parsed = new Date(y, (m ?? 1) - 1, d ?? 1);
  if (Number.isNaN(parsed.getTime())) return date;

  const today = todayDateKey(now);
  const tomorrowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrow = todayDateKey(tomorrowDate);

  const dayLabel =
    date === today
      ? "Today"
      : date === tomorrow
        ? "Tomorrow"
        : parsed.toLocaleDateString(undefined, {
            weekday: "short",
            month: "short",
            day: "numeric",
          });

  if (!time) return dayLabel;
  return `${dayLabel} · ${formatTime12(time)}`;
}

export function isDueToday(task: Task, now = new Date()): boolean {
  return !task.done && task.type === "timeline" && task.date === todayDateKey(now);
}

export function isOverdue(task: Task, now = new Date()): boolean {
  if (task.done || task.type !== "timeline" || !task.date) return false;
  const [y, m, d] = task.date.split("-").map(Number);
  const [hh, mm] = (task.time || "23:59").split(":").map(Number);
  const due = new Date(y, (m ?? 1) - 1, d ?? 1, hh ?? 23, mm ?? 59);
  return due.getTime() < now.getTime();
}

function compareTimeline(a: Task, b: Task): number {
  const aStamp = `${a.date ?? ""}T${a.time ?? "23:59"}`;
  const bStamp = `${b.date ?? ""}T${b.time ?? "23:59"}`;
  const cmp = aStamp.localeCompare(bStamp);
  if (cmp !== 0) return cmp;
  return b.createdAt.localeCompare(a.createdAt);
}

/**
 * Splits tasks into daily buckets so tasks due today ALWAYS sit at the very top:
 * 1. `today` (timeline tasks scheduled for today)
 * 2. `timeline` (overdue or upcoming timeline tasks)
 * 3. `general` (open general tasks)
 * 4. `done` (completed tasks)
 */
export function groupTasksForDay(tasks: Task[], now = new Date()) {
  const todayKey = todayDateKey(now);

  const today: Task[] = [];
  const timeline: Task[] = [];
  const general: Task[] = [];
  const done: Task[] = [];

  for (const task of tasks) {
    if (task.done) {
      done.push(task);
    } else if (task.type === "timeline" && task.date === todayKey) {
      today.push(task);
    } else if (task.type === "timeline") {
      timeline.push(task);
    } else {
      general.push(task);
    }
  }

  today.sort(compareTimeline);
  timeline.sort(compareTimeline);
  general.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  done.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { today, timeline, general, done };
}

export function loadTasks(): Task[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Task[]) : [];
  } catch {
    return [];
  }
}

export function saveTasks(tasks: Task[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    // Ignore storage errors in private mode.
  }
}

export const DOOMSDAY_TARGET_DATE = "2026-12-17";
export const DOOMSDAY_TARGET_TIME = "06:50";

export type DoomsdayCountdown = {
  active: boolean;
  daysLeft: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isShowTime: boolean;
  headline: string;
  subline: string;
};

/**
 * Returns live Doomsday countdown (Days, Hr, Min, Sec) to Dec 17, 2026 6:50 AM.
 * Stays active through Dec 17 and switches back to B&W automatically on Dec 18.
 */
export function getDoomsdayCountdown(now = new Date()): DoomsdayCountdown {
  const [ty, tm, td] = DOOMSDAY_TARGET_DATE.split("-").map(Number);
  const [th, tmin] = DOOMSDAY_TARGET_TIME.split(":").map(Number);

  const showDayUtc = Date.UTC(ty ?? 2026, (tm ?? 12) - 1, td ?? 17);
  const currentDayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.round((showDayUtc - currentDayUtc) / 86_400_000);
  const active = daysLeft >= 0;

  const targetUtc = Date.UTC(
    ty ?? 2026,
    (tm ?? 12) - 1,
    td ?? 17,
    th ?? 6,
    tmin ?? 50,
    0,
  );
  const currentUtc = Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
  );
  const totalSeconds = Math.max(0, Math.floor((targetUtc - currentUtc) / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const isShowTime = totalSeconds === 0;

  const pad = (n: number) => String(n).padStart(2, "0");
  const headline = isShowTime
    ? "SHOWTIME · DEC 17 · 6:50 AM"
    : `${pad(days)}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;

  return {
    active,
    daysLeft,
    days,
    hours,
    minutes,
    seconds,
    isShowTime,
    headline,
    subline: "AVENGERS: DOOMSDAY · DEC 17 · 6:50 AM",
  };
}
