import { parseExpenseText } from "@/lib/expense-parser";
import { dateKey, isValidDateKey } from "@/lib/fitness";
import { formatReminderTime, formatRepeatLabel } from "@/lib/notifications";
import {
  CATEGORIES,
  type Category,
  type ExpenseCategory,
  type ExpenseKind,
  type ExpenseSource,
  type Reminder,
  type ReminderRepeat,
  type Task,
  type Workout,
} from "@/lib/types";

export type ParsedTaskIntent = {
  kind: "task";
  raw: string;
  title: string;
  description: string;
  category: Category;
  categoryConfidence: "explicit" | "matched" | "default";
};

export type ParsedMetricIntent = {
  kind: "metric";
  raw: string;
  date: string;
  weightKg: number | null;
  steps: number | null;
  note?: string;
};

export type ParsedWorkoutIntent = {
  kind: "workout";
  raw: string;
  title: string;
  date: string;
  exercises: string[];
  notes: string;
};

export type ParsedReminderIntent = {
  kind: "reminder";
  raw: string;
  title: string;
  nextAt: string;
  repeat: ReminderRepeat;
  intervalMinutes?: number;
  scheduleLabel: string;
};

export type ParsedExpenseIntent = {
  kind: "expense";
  raw: string;
  amount: number;
  merchant: string;
  category: ExpenseCategory;
  date: string;
  source: ExpenseSource;
  expenseKind: ExpenseKind;
  note: string;
  refId?: string;
};

export type ParsedCompleteIntent = {
  kind: "complete";
  raw: string;
  query: string;
};

export type ParsedIntent =
  | ParsedTaskIntent
  | ParsedMetricIntent
  | ParsedWorkoutIntent
  | ParsedReminderIntent
  | ParsedExpenseIntent
  | ParsedCompleteIntent;

const CATEGORY_KEYWORDS: Record<Category, RegExp[]> = {
  Office: [
    /\b(office|work|meeting|standup|sync|client|boss|manager|colleague|team|email|slack|deck|slides|presentation|report|review|pr|pull request|deploy|deployment|bug|ticket|jira|linear|sprint|deadline|project|proposal|interview|roadmap|release|code|api|database|quarterly|q[1-4]|kpi|okr)\b/i,
  ],
  Finance: [
    /\b(pay|paid|bill|bills|rent|mortgage|tax|taxes|invoice|bank|transfer|upi|salary|budget|expense|expenses|insurance|loan|emi|credit card|debit|invest|investment|sip|mutual fund|stock|stocks|portfolio|fee|subscription|refund|electricity|water bill|gas bill|wifi bill|recharge)\b/i,
  ],
  Health: [
    /\b(doctor|dentist|clinic|hospital|checkup|medicine|meds|pill|pills|vitamin|vitamins|supplement|protein|creatine|hydrate|sleep|therapy|physio|eye test|blood test|vaccine|prescription|meditate|meditation|health|appointment|water)\b/i,
  ],
  Family: [
    /\b(mom|mum|mother|dad|father|parents|sister|brother|wife|husband|partner|spouse|kid|kids|child|children|son|daughter|baby|family|grandma|grandpa|aunt|uncle|cousin|birthday|anniversary|school|tuition|daycare|ptm)\b/i,
  ],
  Home: [
    /\b(home|house|apartment|flat|room|kitchen|bathroom|bedroom|garage|balcony|garden|lawn|grocery|groceries|milk|bread|eggs|veggies|vegetables|fruits|supermarket|clean|cleaning|laundry|wash|dishes|vacuum|mop|trash|garbage|repair|plumber|electrician|carpenter|furniture|bulb|filter|parcel|package|delivery|cook|cooking)\b/i,
  ],
  Personal: [
    /\b(read|reading|book|books|journal|write|learn|learning|course|study|practice|guitar|piano|music|movie|podcast|game|travel|trip|flight|hotel|pack|packing|passport|visa|haircut|salon|gift|friend|friends|coffee|hobby|resume|cv)\b/i,
  ],
};

const WORKOUT_PREFIX_RE = /^(workout|gym|training|session|lift)\s*[:\-–]\s*/i;
const WORKOUT_KEYWORDS_RE =
  /\b(workout|gym|push day|pull day|leg day|upper body|lower body|full body|chest day|back day|arm day|shoulder day|cardio|hiit|crossfit|pilates|yoga|cycling|swim|swimming|treadmill|jog|jogging|running|run\s+\d+\s*(k|km|mi|min|mins|minutes))\b/i;
const SETS_REPS_RE = /\b\d+\s*[x×]\s*\d+\b|\b\d+\s*sets?\b/i;
const EXERCISE_HINTS_RE =
  /\b(bench|squat|squats|deadlift|deadlifts|overhead press|ohp|pull[\s-]?ups?|push[\s-]?ups?|chin[\s-]?ups?|rows?|curls?|dips|lunges|plank|crunches|lat pulldown|leg press|rdl|calf raises?|lateral raises?|tricep|bicep|shoulder press|incline|flys|flies|burpees|kettlebell|stretching|warm[\s-]?up|cool[\s-]?down)\b/i;

const COMPLETE_PREFIX_RE =
  /^(done|finished|finish|complete|completed|tick|check off|checked|mark done)\s*[:\-–]?\s+(.+)$/i;

const REMINDER_PREFIX_RE =
  /^(?:remind\s+me(?:\s+to)?|reminder|alert\s+me(?:\s+to)?|ping\s+me(?:\s+to)?)\s*[:\-–]?\s*/i;

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

export function inferCategory(text: string): {
  category: Category;
  confidence: "explicit" | "matched" | "default";
  cleanedText: string;
} {
  for (const category of CATEGORIES) {
    const tagRe = new RegExp(`(?:^|\\s)#${category.toLowerCase()}\\b`, "i");
    if (tagRe.test(text)) {
      return {
        category,
        confidence: "explicit",
        cleanedText: text.replace(tagRe, " ").replace(/\s{2,}/g, " ").trim(),
      };
    }
  }

  let bestCategory: Category = "Personal";
  let bestScore = 0;

  for (const category of CATEGORIES) {
    let score = 0;
    for (const pattern of CATEGORY_KEYWORDS[category]) {
      const matches = text.match(new RegExp(pattern.source, "gi"));
      if (matches) score += matches.length;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = category;
    }
  }

  return {
    category: bestCategory,
    confidence: bestScore > 0 ? "matched" : "default",
    cleanedText: text.trim(),
  };
}

function extractDateAndStrip(text: string, now = new Date()): {
  date: string;
  explicitDate: boolean;
  stripped: string;
} {
  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch && isValidDateKey(isoMatch[1])) {
    return {
      date: isoMatch[1],
      explicitDate: true,
      stripped: text.replace(isoMatch[0], " ").replace(/\s{2,}/g, " ").trim(),
    };
  }

  if (/\byesterday\b/i.test(text)) {
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    return {
      date: dateKey(yesterday),
      explicitDate: true,
      stripped: text.replace(/\byesterday\b/i, " ").replace(/\s{2,}/g, " ").trim(),
    };
  }

  if (/\btoday\b/i.test(text)) {
    return {
      date: dateKey(now),
      explicitDate: true,
      stripped: text.replace(/\btoday\b/i, " ").replace(/\s{2,}/g, " ").trim(),
    };
  }

  return {
    date: dateKey(now),
    explicitDate: false,
    stripped: text.trim(),
  };
}

function capitalizeFirst(text: string): string {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function parseTimeClock(text: string): {
  hour: number;
  minute: number;
  matchedText: string;
} | null {
  // 12-hour: `at 6pm`, `at 6:30 pm`, `8:00am`, `6 pm`
  const ampm = text.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (ampm) {
    let hour = Number(ampm[1]);
    const minute = Number(ampm[2] ?? "0");
    const period = ampm[3].toLowerCase();
    if (hour >= 1 && hour <= 12 && minute >= 0 && minute <= 59) {
      if (period === "pm" && hour < 12) hour += 12;
      if (period === "am" && hour === 12) hour = 0;
      return { hour, minute, matchedText: ampm[0] };
    }
  }

  // 24-hour with explicit `at` or `:` (e.g. `at 18:30`, `at 9:00`)
  const h24 = text.match(/\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i);
  if (h24) {
    return {
      hour: Number(h24[1]),
      minute: Number(h24[2]),
      matchedText: h24[0],
    };
  }

  return null;
}

function parseReminderIntent(raw: string, now = new Date()): ParsedReminderIntent | null {
  const hasPrefix = REMINDER_PREFIX_RE.test(raw);
  let body = raw.replace(REMINDER_PREFIX_RE, "").trim();

  // Check interval: `every 2 hours`, `every 30 mins`, `every hour`, `hourly`
  const everyInterval = body.match(
    /\bevery\s+(\d+)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\b/i,
  );
  const hourlyWord = /\b(?:every\s+hour|hourly)\b/i.test(body);

  // Check relative: `in 30 mins`, `in 2 hours`, `in 45m`, `in 1h`
  const inRelative = body.match(
    /\bin\s+(\d+)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\b/i,
  );

  // Check recurring daily/weekly
  const dailyWord = body.match(/\b(?:daily|every\s+day|everyday)\b/i);
  const morningEvening = body.match(/\bevery\s+(morning|evening|night)\b/i);
  const weeklyWord = body.match(
    /\b(?:weekly|every\s+week|every\s+(monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat|sunday|sun))\b/i,
  );

  const tomorrowWord = body.match(/\btomorrow\b/i);
  const todayWord = body.match(/\btoday\b/i);
  const clock = parseTimeClock(body);

  const hasTimingCue = Boolean(
    everyInterval ||
      hourlyWord ||
      inRelative ||
      dailyWord ||
      morningEvening ||
      weeklyWord ||
      clock,
  );

  if (!hasPrefix && !hasTimingCue) return null;

  // Avoid catching workouts (`30 mins run`) or metrics (`8500 steps yesterday`)
  if (!hasPrefix && (WORKOUT_KEYWORDS_RE.test(raw) || SETS_REPS_RE.test(raw))) {
    return null;
  }

  let repeat: ReminderRepeat = "once";
  let intervalMinutes: number | undefined;
  const target = new Date(now);
  target.setSeconds(0, 0);

  if (everyInterval) {
    const amount = Math.max(1, Number(everyInterval[1]));
    const isHours = /^h/i.test(everyInterval[2]);
    intervalMinutes = isHours ? amount * 60 : amount;
    repeat = intervalMinutes === 60 ? "hourly" : "interval";
    target.setTime(now.getTime() + intervalMinutes * 60_000);
    body = body.replace(everyInterval[0], " ");
  } else if (hourlyWord) {
    repeat = "hourly";
    target.setTime(now.getTime() + 60 * 60_000);
    body = body.replace(/\b(?:every\s+hour|hourly)\b/i, " ");
  } else if (inRelative) {
    const amount = Math.max(1, Number(inRelative[1]));
    const isHours = /^h/i.test(inRelative[2]);
    const mins = isHours ? amount * 60 : amount;
    target.setTime(now.getTime() + mins * 60_000);
    body = body.replace(inRelative[0], " ");
  } else {
    if (dailyWord) {
      repeat = "daily";
      body = body.replace(dailyWord[0], " ");
    } else if (morningEvening) {
      repeat = "daily";
      const part = morningEvening[1].toLowerCase();
      if (!clock) {
        target.setHours(part === "morning" ? 8 : part === "evening" ? 18 : 21, 0, 0, 0);
      }
      body = body.replace(morningEvening[0], " ");
    } else if (weeklyWord) {
      repeat = "weekly";
      const dayToken = weeklyWord[1]?.toLowerCase();
      if (dayToken && dayToken in WEEKDAYS) {
        const desiredDay = WEEKDAYS[dayToken];
        const delta = (desiredDay - target.getDay() + 7) % 7;
        target.setDate(target.getDate() + delta);
      }
      body = body.replace(weeklyWord[0], " ");
    }

    if (clock) {
      target.setHours(clock.hour, clock.minute, 0, 0);
      body = body.replace(clock.matchedText, " ");
    } else if (!morningEvening) {
      // Default time if user wrote `remind me tomorrow` or `daily` without clock
      if (tomorrowWord || weeklyWord || dailyWord) {
        target.setHours(9, 0, 0, 0);
      } else {
        target.setTime(now.getTime() + 60 * 60_000);
      }
    }

    if (tomorrowWord) {
      target.setDate(now.getDate() + 1);
      body = body.replace(tomorrowWord[0], " ");
    } else if (todayWord) {
      body = body.replace(todayWord[0], " ");
    } else if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + (repeat === "weekly" ? 7 : 1));
    }
  }

  // Clean leading connector words like `to ` or `about ` after stripping phrases
  const cleanTitle = body
    .replace(/\s{2,}/g, " ")
    .replace(/^(?:to|about|that)\s+/i, "")
    .replace(/\s+(?:at|on|by)$/i, "")
    .trim();

  const title = capitalizeFirst(cleanTitle || raw.replace(REMINDER_PREFIX_RE, "").trim());
  if (!title) return null;

  const scheduleLabel =
    repeat === "once"
      ? formatReminderTime(target.toISOString())
      : `${formatRepeatLabel({ repeat, intervalMinutes })} · ${formatReminderTime(
          target.toISOString(),
        )}`;

  return {
    kind: "reminder",
    raw,
    title,
    nextAt: target.toISOString(),
    repeat,
    intervalMinutes,
    scheduleLabel,
  };
}

function parseMetricIntent(raw: string, now = new Date()): ParsedMetricIntent | null {
  const { date, stripped } = extractDateAndStrip(raw, now);

  let weightKg: number | null = null;
  let steps: number | null = null;
  let note: string | undefined;

  const kgUnitMatch = stripped.match(/(\d{2,3}(?:[.,]\d{1,2})?)\s*kgs?\b/i);
  const lbUnitMatch = stripped.match(/(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:lbs?|pounds?)\b/i);
  const weightLabelMatch = stripped.match(
    /\b(?:weight|wt|bw)\s*[:=]?\s*(\d{2,3}(?:[.,]\d{1,2})?)\b/i,
  );

  if (kgUnitMatch) {
    const value = Number(kgUnitMatch[1].replace(",", "."));
    if (Number.isFinite(value) && value >= 20 && value <= 350) {
      weightKg = Math.round(value * 10) / 10;
    }
  } else if (lbUnitMatch) {
    const lbs = Number(lbUnitMatch[1].replace(",", "."));
    if (Number.isFinite(lbs) && lbs >= 45 && lbs <= 770) {
      weightKg = Math.round(lbs * 0.45359237 * 10) / 10;
      note = `${lbs} lb → ${weightKg} kg`;
    }
  } else if (weightLabelMatch) {
    const value = Number(weightLabelMatch[1].replace(",", "."));
    if (Number.isFinite(value) && value >= 20 && value <= 350) {
      weightKg = Math.round(value * 10) / 10;
    }
  }

  const stepsSuffixed = stripped.match(
    /(\d{1,3}(?:,\d{3})+|\d+(?:[.,]\d+)?)(?:\s*(k))?\s*steps?\b/i,
  );
  const stepsPrefixed = stripped.match(
    /\b(?:steps?|walked)\s*[:=]?\s*(\d{1,3}(?:,\d{3})+|\d+(?:[.,]\d+)?)(?:\s*(k))?\b/i,
  );

  const stepsMatch = stepsSuffixed ?? stepsPrefixed;
  if (stepsMatch) {
    const rawNum = Number(stepsMatch[1].replace(/,/g, ""));
    const multiplier = stepsMatch[2] ? 1000 : 1;
    const value = Math.round(rawNum * multiplier);
    if (Number.isFinite(value) && (value >= 50 || Boolean(stepsPrefixed))) {
      steps = value;
    }
  }

  if (weightKg === null && steps === null) return null;

  if (
    /\b(buy|order|price|cost|sell|borrow|deliver|ship)\b/i.test(stripped) &&
    !/\b(weight|wt|steps?|walked)\b/i.test(stripped)
  ) {
    return null;
  }

  return {
    kind: "metric",
    raw,
    date,
    weightKg,
    steps,
    note,
  };
}

function splitExercises(text: string): string[] {
  return text
    .split(/[,;+•\n]+/)
    .map((part) => part.replace(/^[-*]\s*/, "").trim())
    .filter(Boolean);
}

function parseWorkoutIntent(raw: string, now = new Date()): ParsedWorkoutIntent | null {
  const hasPrefix = WORKOUT_PREFIX_RE.test(raw);
  const hasWorkoutKeyword = WORKOUT_KEYWORDS_RE.test(raw);
  const hasSetsReps = SETS_REPS_RE.test(raw);
  const hasExerciseHints = EXERCISE_HINTS_RE.test(raw);

  if (!hasPrefix && !hasSetsReps && !hasExerciseHints) {
    if (
      !hasWorkoutKeyword ||
      /\b(buy|order|cancel|pay|renew|membership|shoes|bag|clothes|clean|fix)\b/i.test(raw)
    ) {
      return null;
    }
  }

  const { date, stripped } = extractDateAndStrip(raw, now);
  let body = stripped.replace(WORKOUT_PREFIX_RE, "").trim();
  let notes = "";

  const noteSplit = body.split(/\s+\/\/\s+/);
  if (noteSplit.length > 1) {
    body = noteSplit[0].trim();
    notes = noteSplit.slice(1).join(" // ").trim();
  }

  let title = "Workout";
  let exercises: string[] = [];

  const colonIdx = body.indexOf(":");
  if (colonIdx > 0) {
    const left = body.slice(0, colonIdx).trim();
    const right = body.slice(colonIdx + 1).trim();
    title = capitalizeFirst(left);
    exercises = splitExercises(right);
  } else {
    const parts = splitExercises(body);
    if (parts.length > 1) {
      const first = parts[0];
      if (!SETS_REPS_RE.test(first) && WORKOUT_KEYWORDS_RE.test(first)) {
        title = capitalizeFirst(first);
        exercises = parts.slice(1);
      } else {
        title = hasWorkoutKeyword
          ? capitalizeFirst(body.match(WORKOUT_KEYWORDS_RE)?.[0] ?? "Workout")
          : "Strength workout";
        exercises = parts;
      }
    } else if (parts.length === 1) {
      title = capitalizeFirst(parts[0]);
      exercises = [parts[0]];
    }
  }

  if (exercises.length === 0) {
    exercises = [title];
  }

  return {
    kind: "workout",
    raw,
    title,
    date,
    exercises,
    notes,
  };
}

function parseTaskIntent(raw: string): ParsedTaskIntent {
  const { category, confidence, cleanedText } = inferCategory(raw);

  let title = cleanedText;
  let description = "";

  const noteMatch = cleanedText.match(/^(.+?)\s+(?:\/\/|note:)\s+(.+)$/i);
  const dashMatch = cleanedText.match(/^(.+?)\s+-\s+(.+)$/);

  if (noteMatch) {
    title = noteMatch[1].trim();
    description = noteMatch[2].trim();
  } else if (dashMatch) {
    title = dashMatch[1].trim();
    description = dashMatch[2].trim();
  }

  return {
    kind: "task",
    raw,
    title: capitalizeFirst(title),
    description,
    category,
    categoryConfidence: confidence,
  };
}

/** Parses a single natural line into its sensed intent. */
export function parseSmartLine(input: string, now = new Date()): ParsedIntent | null {
  const raw = input.trim();
  if (!raw) return null;

  const completeMatch = raw.match(COMPLETE_PREFIX_RE);
  if (completeMatch) {
    return {
      kind: "complete",
      raw,
      query: completeMatch[2].trim(),
    };
  }

  const metric = parseMetricIntent(raw, now);
  if (metric) return metric;

  const expense = parseExpenseText(raw, { now });
  if (expense) {
    return {
      kind: "expense",
      raw,
      amount: expense.amount,
      merchant: expense.merchant,
      category: expense.category,
      date: expense.date,
      source: expense.source ?? "manual",
      expenseKind: expense.kind ?? "debit",
      note: expense.note ?? "",
      refId: expense.refId,
    };
  }

  const reminder = parseReminderIntent(raw, now);
  if (reminder) return reminder;

  const workout = parseWorkoutIntent(raw, now);
  if (workout) return workout;

  return parseTaskIntent(raw);
}

/**
 * Parses one or more lines. Handles multi-line workout blocks as well as
 * pasting multiple independent tasks, reminders, or metrics at once.
 */
export function parseSmartInput(input: string, now = new Date()): ParsedIntent[] {
  const lines = input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];
  if (lines.length === 1) {
    const single = parseSmartLine(lines[0], now);
    return single ? [single] : [];
  }

  const first = lines[0];
  if (
    lines.length >= 2 &&
    (first.endsWith(":") || WORKOUT_PREFIX_RE.test(first) || WORKOUT_KEYWORDS_RE.test(first)) &&
    !REMINDER_PREFIX_RE.test(first) &&
    !parseMetricIntent(lines[1], now)
  ) {
    const combined = `${first.replace(/:$/, "")}: ${lines
      .slice(1)
      .map((line) => line.replace(/^[-*]\s*/, ""))
      .join(", ")}`;
    const workout = parseWorkoutIntent(combined, now);
    if (workout) return [workout];
  }

  const results: ParsedIntent[] = [];
  for (const line of lines) {
    const parsed = parseSmartLine(line, now);
    if (parsed) results.push(parsed);
  }
  return results;
}

export type CompleteMatch =
  | { target: "task"; task: Task }
  | { target: "exercise"; workout: Workout; exerciseId: string; exerciseName: string }
  | { target: "reminder"; reminder: Reminder };

/** Finds the best matching open task, workout exercise, or active reminder for `done ...`. */
export function findCompleteMatch(
  query: string,
  tasks: Task[],
  workouts: Workout[],
  reminders: Reminder[] = [],
): CompleteMatch | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;

  const openTasks = tasks.filter((task) => !task.done);
  const exactTask = openTasks.find((task) => task.title.toLowerCase() === needle);
  if (exactTask) return { target: "task", task: exactTask };

  const partialTask = openTasks.find((task) =>
    task.title.toLowerCase().includes(needle),
  );
  if (partialTask) return { target: "task", task: partialTask };

  for (const workout of workouts) {
    for (const ex of workout.exercises) {
      if (!ex.done && ex.name.toLowerCase().includes(needle)) {
        return {
          target: "exercise",
          workout,
          exerciseId: ex.id,
          exerciseName: ex.name,
        };
      }
    }
  }

  const activeReminders = reminders.filter((reminder) => reminder.enabled);
  const matchingReminder = activeReminders.find((reminder) =>
    reminder.title.toLowerCase().includes(needle),
  );
  if (matchingReminder) return { target: "reminder", reminder: matchingReminder };

  const words = needle.split(/\s+/).filter((word) => word.length >= 2);
  if (words.length > 0) {
    let bestTask: Task | null = null;
    let bestHits = 0;
    for (const task of openTasks) {
      const hay = `${task.title} ${task.description}`.toLowerCase();
      const hits = words.filter((word) => hay.includes(word)).length;
      if (hits > bestHits) {
        bestHits = hits;
        bestTask = task;
      }
    }
    if (bestTask && bestHits > 0) return { target: "task", task: bestTask };
  }

  return null;
}
