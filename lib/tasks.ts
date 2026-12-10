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

export function nowInTimeZone(timeZone: string, overrideAt?: string | null): Date {
  if (overrideAt && process.env.NODE_ENV === "development") {
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(
      overrideAt.trim(),
    );
    if (match) {
      const [, y, m, d, hh, min] = match;
      return new Date(
        Number(y),
        Number(m) - 1,
        Number(d),
        Number(hh ?? "0") % 24,
        Number(min ?? "0"),
        0,
      );
    }
  }

  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(new Date());

    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
    return new Date(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour") % 24,
      get("minute"),
      get("second"),
    );
  } catch {
    return new Date();
  }
}

export const DOOMSDAY_TARGET_DATE = "2026-12-17";
export const DOOMSDAY_TARGET_TIME = "06:50";

const EVENT_STORAGE_KEY = "trackloop.special_events.v2";
const LEGACY_EVENT_STORAGE_KEY = "trackloop.special_event.v1";

export type SpecialEventConfig = {
  id: string;
  title: string;
  targetDate: string;
  targetTime: string;
  imageDataUrl: string | null;
  updatedAt: string;
};

export const DEFAULT_SPECIAL_EVENT: SpecialEventConfig = {
  id: "primary",
  title: "DOOMSDAY IS COMING",
  targetDate: DOOMSDAY_TARGET_DATE,
  targetTime: DOOMSDAY_TARGET_TIME,
  imageDataUrl: null,
  updatedAt: "2026-12-09T00:00:00.000Z",
};

export type DoomsdayCountdown = {
  months: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isShowTime: boolean;
  title: string;
  subline: string;
};

export function formatEventSubline(
  event: Pick<SpecialEventConfig, "title" | "targetDate" | "targetTime">,
): string {
  const [y, m, d] = event.targetDate.split("-").map(Number);
  const parsed = new Date(y || 2026, (m || 1) - 1, d || 1);
  const dateLabel = Number.isNaN(parsed.getTime())
    ? event.targetDate
    : parsed
        .toLocaleDateString("en-US", { month: "short", day: "numeric" })
        .toUpperCase();
  const timeLabel = formatTime12(event.targetTime).toUpperCase();
  return `${dateLabel}${timeLabel ? ` · ${timeLabel}` : ""}`;
}

function addCalendarMonthsUtc(
  year: number,
  monthIndex: number,
  day: number,
  hours: number,
  minutes: number,
  seconds: number,
  deltaMonths: number,
): number {
  const totalMonths = year * 12 + monthIndex + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12;
  const maxDayInMonth = new Date(Date.UTC(nextYear, nextMonth + 1, 0)).getUTCDate();
  return Date.UTC(
    nextYear,
    nextMonth,
    Math.min(day, maxDayInMonth),
    hours,
    minutes,
    seconds,
  );
}

/**
 * Computes live Months, Days, Hours, Minutes, Seconds countdown to an event.
 */
export function getEventCountdown(
  event: Pick<SpecialEventConfig, "title" | "targetDate" | "targetTime">,
  now = new Date(),
): DoomsdayCountdown {
  const [ty, tm, td] = event.targetDate.split("-").map(Number);
  const [th, tmin] = event.targetTime.split(":").map(Number);

  const targetUtc = Date.UTC(
    ty || 2026,
    (tm || 12) - 1,
    td || 17,
    Number.isFinite(th) ? th : 0,
    Number.isFinite(tmin) ? tmin : 0,
    0,
  );

  const cy = now.getFullYear();
  const cm = now.getMonth();
  const cd = now.getDate();
  const ch = now.getHours();
  const cmin = now.getMinutes();
  const cs = now.getSeconds();
  const currentUtc = Date.UTC(cy, cm, cd, ch, cmin, cs);

  const title = (event.title || "SPECIAL EVENT").trim().toUpperCase();
  const subline = formatEventSubline(event);

  if (currentUtc >= targetUtc) {
    return {
      months: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isShowTime: true,
      title,
      subline,
    };
  }

  let months = Math.max(0, ((ty || 2026) - cy) * 12 + ((tm || 12) - 1 - cm));
  let cursorUtc = addCalendarMonthsUtc(cy, cm, cd, ch, cmin, cs, months);
  if (cursorUtc > targetUtc && months > 0) {
    months -= 1;
    cursorUtc = addCalendarMonthsUtc(cy, cm, cd, ch, cmin, cs, months);
  }

  const totalSeconds = Math.max(0, Math.floor((targetUtc - cursorUtc) / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;

  return {
    months,
    days,
    hours,
    minutes,
    seconds,
    isShowTime: false,
    title,
    subline,
  };
}

export function getDoomsdayCountdown(now = new Date()): DoomsdayCountdown {
  return getEventCountdown(DEFAULT_SPECIAL_EVENT, now);
}

export function eventTargetUtc(
  event: Pick<SpecialEventConfig, "targetDate" | "targetTime">,
): number {
  const [ty, tm, td] = event.targetDate.split("-").map(Number);
  const [th, tmin] = event.targetTime.split(":").map(Number);
  return Date.UTC(
    ty || 2026,
    (tm || 12) - 1,
    td || 17,
    Number.isFinite(th) ? th : 0,
    Number.isFinite(tmin) ? tmin : 0,
    0,
  );
}

export function sortSpecialEvents(events: SpecialEventConfig[]): SpecialEventConfig[] {
  return [...events].sort((a, b) => {
    const diff = eventTargetUtc(a) - eventTargetUtc(b);
    if (diff !== 0) return diff;
    return a.updatedAt.localeCompare(b.updatedAt);
  });
}

/**
 * Picks the soonest upcoming event (where target > now) so once an event
 * finishes it automatically transitions to the next queued event.
 */
export function pickActiveSpecialEvent(
  events: SpecialEventConfig[],
  now = new Date(),
  previewId?: string | null,
): {
  active: SpecialEventConfig;
  nextUpcoming: SpecialEventConfig | null;
  upcomingIds: Set<string>;
} {
  const sorted = sortSpecialEvents(events.length > 0 ? events : [DEFAULT_SPECIAL_EVENT]);
  const currentUtc = Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
  );

  const upcoming = sorted.filter((ev) => eventTargetUtc(ev) > currentUtc);
  const upcomingIds = new Set(upcoming.map((ev) => ev.id));

  const previewMatch = previewId
    ? sorted.find((ev) => ev.id === previewId)
    : undefined;

  if (previewMatch) {
    const afterPreview = upcoming.find((ev) => ev.id !== previewMatch.id) ?? null;
    return { active: previewMatch, nextUpcoming: afterPreview, upcomingIds };
  }

  const active = upcoming[0] ?? sorted[sorted.length - 1];
  const nextUpcoming = upcoming.length > 1 ? upcoming[1] : null;
  return { active, nextUpcoming, upcomingIds };
}

function sanitizeStoredEvent(raw: Partial<SpecialEventConfig>, fallbackId: string): SpecialEventConfig {
  return {
    id: typeof raw.id === "string" && raw.id.trim() ? raw.id : fallbackId,
    title: typeof raw.title === "string" && raw.title.trim() ? raw.title : DEFAULT_SPECIAL_EVENT.title,
    targetDate: typeof raw.targetDate === "string" && raw.targetDate ? raw.targetDate : DEFAULT_SPECIAL_EVENT.targetDate,
    targetTime: typeof raw.targetTime === "string" && raw.targetTime ? raw.targetTime : DEFAULT_SPECIAL_EVENT.targetTime,
    imageDataUrl: typeof raw.imageDataUrl === "string" && raw.imageDataUrl.startsWith("data:image/") ? raw.imageDataUrl : null,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : DEFAULT_SPECIAL_EVENT.updatedAt,
  };
}

export function loadSpecialEvents(): SpecialEventConfig[] {
  if (typeof window === "undefined") return [DEFAULT_SPECIAL_EVENT];
  try {
    const rawList = window.localStorage.getItem(EVENT_STORAGE_KEY);
    if (rawList) {
      const parsed: unknown = JSON.parse(rawList);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return sortSpecialEvents(
          parsed.map((item, idx) =>
            sanitizeStoredEvent((item ?? {}) as Partial<SpecialEventConfig>, `event_${idx}`),
          ),
        );
      }
    }

    const legacy = window.localStorage.getItem(LEGACY_EVENT_STORAGE_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as Partial<SpecialEventConfig>;
      return [sanitizeStoredEvent(parsed, "primary")];
    }
    return [DEFAULT_SPECIAL_EVENT];
  } catch {
    return [DEFAULT_SPECIAL_EVENT];
  }
}

export function saveSpecialEvents(events: SpecialEventConfig[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(EVENT_STORAGE_KEY, JSON.stringify(events));
  } catch {
    // Ignore storage errors if quota exceeded.
  }
}
