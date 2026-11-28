/**
 * Tracks user activity timestamps in localStorage so inactivity nudges only
 * fire when the user actually hasn't added or updated anything recently.
 */

export const ACTIVITY_EVENT = "daily:activity";
const STORAGE_KEY = "daily.nudges.v1";

export type NudgeSettings = {
  nudgesEnabled: boolean;
  /** Minutes of inactivity before sending an update nudge. */
  inactivityMinutes: number;
  /** ISO timestamp of the latest create/update/toggle action. */
  lastActivityAt: string;
  /** ISO timestamp of the latest inactivity nudge fired. */
  lastNudgeAt?: string;
};

export function defaultNudgeSettings(now = new Date()): NudgeSettings {
  return {
    nudgesEnabled: true,
    inactivityMinutes: 120,
    lastActivityAt: now.toISOString(),
  };
}

export function loadNudgeSettings(): NudgeSettings {
  if (typeof window === "undefined") return defaultNudgeSettings();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = defaultNudgeSettings();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<NudgeSettings>;
    return {
      nudgesEnabled: parsed.nudgesEnabled !== false,
      inactivityMinutes:
        typeof parsed.inactivityMinutes === "number" && parsed.inactivityMinutes >= 1
          ? parsed.inactivityMinutes
          : 120,
      lastActivityAt:
        typeof parsed.lastActivityAt === "string"
          ? parsed.lastActivityAt
          : new Date().toISOString(),
      lastNudgeAt:
        typeof parsed.lastNudgeAt === "string" ? parsed.lastNudgeAt : undefined,
    };
  } catch {
    return defaultNudgeSettings();
  }
}

export function saveNudgeSettings(settings: NudgeSettings) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors in private mode.
  }
}

/** Updates `lastActivityAt` and notifies listeners in the same tab. */
export function touchActivity(at = new Date().toISOString()) {
  if (typeof window === "undefined") return;
  const current = loadNudgeSettings();
  const next: NudgeSettings = { ...current, lastActivityAt: at };
  saveNudgeSettings(next);
  window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT, { detail: next }));
}
