import { dateKey } from "@/lib/fitness";
import type { DayMetrics, Reminder, Task, Workout } from "@/lib/types";

export type NotificationPermissionState = NotificationPermission | "unsupported";

export function getNotificationPermission(): NotificationPermissionState {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  if (Notification.permission === "granted") return "granted";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

let swRegistration: ServiceWorkerRegistration | null = null;

export async function registerNotificationWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  if (swRegistration) return swRegistration;
  try {
    swRegistration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    return swRegistration;
  } catch {
    return null;
  }
}

export async function showBrowserNotification({
  title,
  body,
  tag,
  url = "/",
}: {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  try {
    const reg = await registerNotificationWorker();
    if (reg?.active) {
      await reg.showNotification(title, {
        body,
        tag,
        data: { url },
      });
      return true;
    }
  } catch {
    // Fall back to standard Notification API below.
  }

  try {
    const notification = new Notification(title, { body, tag });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

/** Computes the next future fire timestamp for a repeating reminder. */
export function computeNextOccurrence(reminder: Reminder, now = new Date()): string | null {
  const base = new Date(reminder.nextAt);
  const target = Number.isNaN(base.getTime()) ? new Date(now) : new Date(base);

  if (reminder.repeat === "once") return null;

  const stepMs =
    reminder.repeat === "hourly"
      ? 60 * 60_000
      : reminder.repeat === "interval"
        ? Math.max(1, reminder.intervalMinutes ?? 60) * 60_000
        : null;

  if (stepMs !== null) {
    while (target.getTime() <= now.getTime()) {
      target.setTime(target.getTime() + stepMs);
    }
    return target.toISOString();
  }

  if (reminder.repeat === "daily") {
    while (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1);
    }
    return target.toISOString();
  }

  if (reminder.repeat === "weekly") {
    while (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 7);
    }
    return target.toISOString();
  }

  return null;
}

export function formatReminderTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";

  const today = dateKey(new Date());
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = dateKey(tomorrowDate);
  const itemKey = dateKey(date);

  const timeStr = date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });

  if (itemKey === today) return `Today, ${timeStr}`;
  if (itemKey === tomorrow) return `Tomorrow, ${timeStr}`;
  return `${date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  })}, ${timeStr}`;
}

export function formatRepeatLabel(reminder: Pick<Reminder, "repeat" | "intervalMinutes">): string {
  if (reminder.repeat === "once") return "One-time";
  if (reminder.repeat === "hourly") return "Every hour";
  if (reminder.repeat === "daily") return "Daily";
  if (reminder.repeat === "weekly") return "Weekly";
  const mins = reminder.intervalMinutes ?? 60;
  if (mins % 60 === 0) {
    const hrs = mins / 60;
    return hrs === 1 ? "Every hour" : `Every ${hrs} hours`;
  }
  return `Every ${mins} mins`;
}

export function formatIdleDuration(minutes: number): string {
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

export function buildInactivityNudge({
  tasks,
  workouts,
  metrics,
  inactiveMinutes,
}: {
  tasks: Task[];
  workouts: Workout[];
  metrics: DayMetrics[];
  inactiveMinutes: number;
}): { title: string; body: string } {
  const today = dateKey();
  const openTasks = tasks.filter((task) => !task.done);
  const todayMetric = metrics.find((metric) => metric.date === today);
  const todayWorkout = workouts.find((workout) => workout.date === today);
  const openExercises = todayWorkout
    ? todayWorkout.exercises.filter((ex) => !ex.done).length
    : 0;

  const hints: string[] = [];
  if (openTasks.length > 0) {
    hints.push(
      `${openTasks.length} open task${openTasks.length === 1 ? "" : "s"} (e.g. "${openTasks[0].title}")`,
    );
  }
  if (!todayMetric || (todayMetric.steps == null && todayMetric.weightKg == null)) {
    hints.push("weight & steps aren't logged today");
  } else if (todayMetric.steps == null) {
    hints.push("today's steps aren't logged yet");
  }
  if (openExercises > 0) {
    hints.push(`${openExercises} workout exercise${openExercises === 1 ? "" : "s"} left`);
  }

  const idleText = formatIdleDuration(Math.round(inactiveMinutes));
  const title = `Inactive for ${idleText} — quick update?`;
  const body =
    hints.length > 0
      ? `You have ${hints.join(" · ")}.`
      : "Drop a quick note, task, workout, or steps update to stay on track.";

  return { title, body };
}
