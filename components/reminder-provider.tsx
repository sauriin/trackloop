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
import { useFitness } from "@/components/fitness-provider";
import { useTasks } from "@/components/task-provider";
import {
  ACTIVITY_EVENT,
  loadNudgeSettings,
  saveNudgeSettings,
  touchActivity,
  type NudgeSettings,
} from "@/lib/activity";
import { db } from "@/lib/db";
import {
  buildInactivityNudge,
  computeNextOccurrence,
  formatRepeatLabel,
  getNotificationPermission,
  registerNotificationWorker,
  requestNotificationPermission,
  showBrowserNotification,
  type NotificationPermissionState,
} from "@/lib/notifications";
import type { Reminder, ReminderDraft, ReminderRepeat } from "@/lib/types";

export type DueAlert = {
  id: string;
  reminderId: string;
  title: string;
  firedAt: string;
  repeat: ReminderRepeat;
};

export type ActiveNudge = {
  title: string;
  body: string;
  triggeredAt: string;
};

type ReminderContextValue = {
  reminders: Reminder[];
  dueAlerts: DueAlert[];
  activeNudge: ActiveNudge | null;
  nudgeSettings: NudgeSettings;
  permission: NotificationPermissionState;
  hydrated: boolean;
  storageError: string;
  clearStorageError: () => void;
  addReminder: (draft: ReminderDraft) => Reminder;
  patchReminder: (
    id: string,
    patch: Partial<Pick<Reminder, "title" | "nextAt" | "repeat" | "intervalMinutes" | "enabled">>,
  ) => void;
  toggleReminder: (id: string) => void;
  snoozeReminder: (id: string, minutes: number) => void;
  deleteReminder: (id: string) => void;
  restoreReminder: (reminder: Reminder) => void;
  replaceReminders: (next: Reminder[]) => Promise<void>;
  dismissAlert: (alertId: string) => void;
  dismissNudge: () => void;
  snoozeNudge: (minutes: number) => void;
  updateNudgeSettings: (
    patch: Partial<Pick<NudgeSettings, "nudgesEnabled" | "inactivityMinutes">>,
  ) => void;
  enableNotifications: () => Promise<NotificationPermissionState>;
  sendTestReminder: () => Promise<void>;
  sendTestNudge: () => Promise<void>;
};

const ReminderContext = createContext<ReminderContextValue | null>(null);

function newId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `rem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function sortReminders(items: Reminder[]) {
  return [...items].sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    return a.nextAt.localeCompare(b.nextAt);
  });
}

export function ReminderProvider({ children }: { children: React.ReactNode }) {
  const { tasks } = useTasks();
  const { workouts, metrics } = useFitness();

  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [dueAlerts, setDueAlerts] = useState<DueAlert[]>([]);
  const [activeNudge, setActiveNudge] = useState<ActiveNudge | null>(null);
  const [nudgeSettings, setNudgeSettings] = useState<NudgeSettings>(() =>
    loadNudgeSettings(),
  );
  const [permission, setPermission] = useState<NotificationPermissionState>("default");
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState("");

  const remindersRef = useRef<Reminder[]>(reminders);
  const nudgeSettingsRef = useRef<NudgeSettings>(nudgeSettings);
  const tasksRef = useRef(tasks);
  const workoutsRef = useRef(workouts);
  const metricsRef = useRef(metrics);

  tasksRef.current = tasks;
  workoutsRef.current = workouts;
  metricsRef.current = metrics;

  const reportWriteError = useCallback((error: unknown) => {
    console.warn("Could not save reminder", error);
    setStorageError("Could not save reminder changes to browser storage.");
  }, []);

  const clearStorageError = useCallback(() => {
    setStorageError("");
  }, []);

  // Load reminders + notification permission on mount.
  useEffect(() => {
    let active = true;
    setPermission(getNotificationPermission());
    setNudgeSettings(loadNudgeSettings());
    nudgeSettingsRef.current = loadNudgeSettings();
    if (getNotificationPermission() === "granted") {
      void registerNotificationWorker();
    }

    async function load() {
      try {
        const stored = await db.reminders.toArray();
        if (!active) return;
        remindersRef.current = sortReminders(stored);
        setReminders(remindersRef.current);
      } catch (error) {
        console.warn("Could not open reminder storage", error);
        if (active) setStorageError("Could not open browser reminder storage.");
      } finally {
        if (active) setHydrated(true);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, []);

  // Listen for activity updates from TaskProvider / FitnessProvider / ReminderProvider.
  useEffect(() => {
    function onActivity(event: Event) {
      const detail = (event as CustomEvent<NudgeSettings>).detail;
      if (detail) {
        nudgeSettingsRef.current = detail;
        setNudgeSettings(detail);
        setActiveNudge(null);
      }
    }
    window.addEventListener(ACTIVITY_EVENT, onActivity);
    return () => window.removeEventListener(ACTIVITY_EVENT, onActivity);
  }, []);

  const checkDueAndInactivity = useCallback(() => {
    if (!hydrated) return;

    const now = new Date();
    const nowMs = now.getTime();
    const nowIso = now.toISOString();

    // 1. Due reminders
    let changed = false;
    const newlyDue: Reminder[] = [];
    const nextList = remindersRef.current.map((item) => {
      if (!item.enabled) return item;
      const fireMs = Date.parse(item.nextAt);
      if (!Number.isFinite(fireMs) || fireMs > nowMs) return item;

      changed = true;
      newlyDue.push(item);

      const nextOccurrence = computeNextOccurrence(item, now);
      const updated: Reminder = {
        ...item,
        enabled: nextOccurrence !== null,
        nextAt: nextOccurrence ?? item.nextAt,
        lastFiredAt: nowIso,
        updatedAt: nowIso,
      };
      void db.reminders.put(updated).catch(reportWriteError);
      return updated;
    });

    if (changed) {
      remindersRef.current = sortReminders(nextList);
      setReminders(remindersRef.current);
      setDueAlerts((prev) => [
        ...newlyDue.map((rem) => ({
          id: `${rem.id}_${nowMs}`,
          reminderId: rem.id,
          title: rem.title,
          firedAt: nowIso,
          repeat: rem.repeat,
        })),
        ...prev,
      ]);

      for (const rem of newlyDue) {
        void showBrowserNotification({
          title: `Reminder: ${rem.title}`,
          body:
            rem.repeat === "once"
              ? "Scheduled reminder — tap to open Daily."
              : `${formatRepeatLabel(rem)} reminder — tap to update.`,
          tag: `reminder-${rem.id}`,
          url: "/",
        });
      }
    }

    // 2. Inactivity nudge
    const settings = nudgeSettingsRef.current;
    if (settings.nudgesEnabled) {
      const lastActivityMs = Date.parse(settings.lastActivityAt);
      const lastNudgeMs = settings.lastNudgeAt ? Date.parse(settings.lastNudgeAt) : 0;
      const thresholdMs = settings.inactivityMinutes * 60_000;

      if (
        Number.isFinite(lastActivityMs) &&
        nowMs - lastActivityMs >= thresholdMs &&
        nowMs - lastNudgeMs >= thresholdMs
      ) {
        const inactiveMinutes = (nowMs - lastActivityMs) / 60_000;
        const nudge = buildInactivityNudge({
          tasks: tasksRef.current,
          workouts: workoutsRef.current,
          metrics: metricsRef.current,
          inactiveMinutes,
        });

        const updatedSettings: NudgeSettings = {
          ...settings,
          lastNudgeAt: nowIso,
        };
        nudgeSettingsRef.current = updatedSettings;
        setNudgeSettings(updatedSettings);
        saveNudgeSettings(updatedSettings);

        setActiveNudge({
          title: nudge.title,
          body: nudge.body,
          triggeredAt: nowIso,
        });

        void showBrowserNotification({
          title: nudge.title,
          body: nudge.body,
          tag: "daily-inactivity-nudge",
          url: "/",
        });
      }
    }
  }, [hydrated, reportWriteError]);

  // Run reminder + inactivity ticker every 15s and whenever the tab wakes up.
  useEffect(() => {
    if (!hydrated) return;
    checkDueAndInactivity();

    const interval = window.setInterval(checkDueAndInactivity, 15_000);
    const onWake = () => checkDueAndInactivity();
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [hydrated, checkDueAndInactivity]);

  const addReminder = useCallback(
    (draft: ReminderDraft) => {
      const now = new Date().toISOString();
      const reminder: Reminder = {
        id: newId(),
        title: draft.title.trim(),
        nextAt: draft.nextAt,
        repeat: draft.repeat,
        intervalMinutes: draft.intervalMinutes,
        enabled: true,
        createdAt: now,
        updatedAt: now,
      };
      remindersRef.current = sortReminders([reminder, ...remindersRef.current]);
      setReminders(remindersRef.current);
      touchActivity(now);
      void db.reminders.add(reminder).catch(reportWriteError);
      return reminder;
    },
    [reportWriteError],
  );

  const patchReminder = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<Reminder, "title" | "nextAt" | "repeat" | "intervalMinutes" | "enabled">
      >,
    ) => {
      const existing = remindersRef.current.find((item) => item.id === id);
      if (!existing) return;

      const now = new Date().toISOString();
      const updated: Reminder = {
        ...existing,
        ...patch,
        title:
          patch.title !== undefined ? patch.title.trim() || existing.title : existing.title,
        updatedAt: now,
      };

      remindersRef.current = sortReminders(
        remindersRef.current.map((item) => (item.id === id ? updated : item)),
      );
      setReminders(remindersRef.current);
      touchActivity(now);
      void db.reminders.put(updated).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const toggleReminder = useCallback(
    (id: string) => {
      const existing = remindersRef.current.find((item) => item.id === id);
      if (!existing) return;

      const now = new Date();
      const nextEnabled = !existing.enabled;
      let nextAt = existing.nextAt;
      if (nextEnabled && Date.parse(nextAt) <= now.getTime()) {
        nextAt =
          computeNextOccurrence(existing, now) ??
          new Date(now.getTime() + 60 * 60_000).toISOString();
      }

      const updated: Reminder = {
        ...existing,
        enabled: nextEnabled,
        nextAt,
        updatedAt: now.toISOString(),
      };
      remindersRef.current = sortReminders(
        remindersRef.current.map((item) => (item.id === id ? updated : item)),
      );
      setReminders(remindersRef.current);
      touchActivity(now.toISOString());
      void db.reminders.put(updated).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const snoozeReminder = useCallback(
    (id: string, minutes: number) => {
      const existing = remindersRef.current.find((item) => item.id === id);
      if (!existing) return;
      const now = new Date();
      const snoozedAt = new Date(now.getTime() + minutes * 60_000).toISOString();
      const updated: Reminder = {
        ...existing,
        enabled: true,
        nextAt: snoozedAt,
        updatedAt: now.toISOString(),
      };
      remindersRef.current = sortReminders(
        remindersRef.current.map((item) => (item.id === id ? updated : item)),
      );
      setReminders(remindersRef.current);
      setDueAlerts((prev) => prev.filter((alert) => alert.reminderId !== id));
      touchActivity(now.toISOString());
      void db.reminders.put(updated).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const deleteReminder = useCallback(
    (id: string) => {
      remindersRef.current = remindersRef.current.filter((item) => item.id !== id);
      setReminders(remindersRef.current);
      setDueAlerts((prev) => prev.filter((alert) => alert.reminderId !== id));
      void db.reminders.delete(id).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const restoreReminder = useCallback(
    (reminder: Reminder) => {
      const without = remindersRef.current.filter((item) => item.id !== reminder.id);
      remindersRef.current = sortReminders([reminder, ...without]);
      setReminders(remindersRef.current);
      void db.reminders.put(reminder).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const replaceReminders = useCallback(async (next: Reminder[]) => {
    await db.reminders.clear();
    if (next.length > 0) await db.reminders.bulkAdd(next);
    remindersRef.current = sortReminders(next);
    setReminders(remindersRef.current);
  }, []);

  const dismissAlert = useCallback((alertId: string) => {
    setDueAlerts((prev) => prev.filter((alert) => alert.id !== alertId));
  }, []);

  const dismissNudge = useCallback(() => {
    setActiveNudge(null);
  }, []);

  const snoozeNudge = useCallback((minutes: number) => {
    const now = new Date();
    const current = nudgeSettingsRef.current;
    // Set lastNudgeAt so the next nudge won't fire for at least `minutes`
    const syntheticLastNudge = new Date(
      now.getTime() - current.inactivityMinutes * 60_000 + minutes * 60_000,
    ).toISOString();
    const updated: NudgeSettings = {
      ...current,
      lastNudgeAt: syntheticLastNudge,
    };
    nudgeSettingsRef.current = updated;
    setNudgeSettings(updated);
    saveNudgeSettings(updated);
    setActiveNudge(null);
  }, []);

  const updateNudgeSettings = useCallback(
    (patch: Partial<Pick<NudgeSettings, "nudgesEnabled" | "inactivityMinutes">>) => {
      const next: NudgeSettings = {
        ...nudgeSettingsRef.current,
        ...patch,
      };
      nudgeSettingsRef.current = next;
      setNudgeSettings(next);
      saveNudgeSettings(next);
    },
    [],
  );

  const enableNotifications = useCallback(async () => {
    const next = await requestNotificationPermission();
    setPermission(next);
    if (next === "granted") {
      await registerNotificationWorker();
    }
    return next;
  }, []);

  const sendTestReminder = useCallback(async () => {
    const nowIso = new Date().toISOString();
    if (permission !== "granted") {
      await enableNotifications();
    }
    setDueAlerts((prev) => [
      {
        id: `test_${Date.now()}`,
        reminderId: "test",
        title: "Sample reminder — stay hydrated & log progress",
        firedAt: nowIso,
        repeat: "once",
      },
      ...prev,
    ]);
    await showBrowserNotification({
      title: "Reminder: Stay hydrated & log progress",
      body: "Notifications are working! Reminders will alert you right here.",
      tag: "daily-test-reminder",
      url: "/reminders",
    });
  }, [permission, enableNotifications]);

  const sendTestNudge = useCallback(async () => {
    if (permission !== "granted") {
      await enableNotifications();
    }
    const lastMs = Date.parse(nudgeSettingsRef.current.lastActivityAt);
    const mins = Number.isFinite(lastMs)
      ? Math.max(1, Math.round((Date.now() - lastMs) / 60_000))
      : nudgeSettingsRef.current.inactivityMinutes;
    const nudge = buildInactivityNudge({
      tasks: tasksRef.current,
      workouts: workoutsRef.current,
      metrics: metricsRef.current,
      inactiveMinutes: mins,
    });
    setActiveNudge({
      title: nudge.title,
      body: nudge.body,
      triggeredAt: new Date().toISOString(),
    });
    await showBrowserNotification({
      title: nudge.title,
      body: nudge.body,
      tag: "daily-test-nudge",
      url: "/",
    });
  }, [permission, enableNotifications]);

  const value = useMemo<ReminderContextValue>(
    () => ({
      reminders,
      dueAlerts,
      activeNudge,
      nudgeSettings,
      permission,
      hydrated,
      storageError,
      clearStorageError,
      addReminder,
      patchReminder,
      toggleReminder,
      snoozeReminder,
      deleteReminder,
      restoreReminder,
      replaceReminders,
      dismissAlert,
      dismissNudge,
      snoozeNudge,
      updateNudgeSettings,
      enableNotifications,
      sendTestReminder,
      sendTestNudge,
    }),
    [
      reminders,
      dueAlerts,
      activeNudge,
      nudgeSettings,
      permission,
      hydrated,
      storageError,
      clearStorageError,
      addReminder,
      patchReminder,
      toggleReminder,
      snoozeReminder,
      deleteReminder,
      restoreReminder,
      replaceReminders,
      dismissAlert,
      dismissNudge,
      snoozeNudge,
      updateNudgeSettings,
      enableNotifications,
      sendTestReminder,
      sendTestNudge,
    ],
  );

  return (
    <ReminderContext.Provider value={value}>{children}</ReminderContext.Provider>
  );
}

export function useReminders() {
  const context = useContext(ReminderContext);
  if (!context) {
    throw new Error("useReminders must be used inside <ReminderProvider>");
  }
  return context;
}
