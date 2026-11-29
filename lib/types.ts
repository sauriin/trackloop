export const CATEGORIES = [
  "Office",
  "Home",
  "Family",
  "Personal",
  "Health",
  "Finance",
] as const;

export type Category = (typeof CATEGORIES)[number];

export type Task = {
  id: string;
  title: string;
  description: string;
  category: Category;
  done: boolean;
  createdAt: string;
  updatedAt: string;
};

export type TaskDraft = {
  title: string;
  description: string;
  category: Category;
};

export type Exercise = {
  id: string;
  name: string;
  done: boolean;
};

export type Workout = {
  id: string;
  title: string;
  /** Local calendar day, `YYYY-MM-DD`. */
  date: string;
  notes: string;
  exercises: Exercise[];
  createdAt: string;
  updatedAt: string;
};

export type ExerciseDraft = {
  id: string;
  name: string;
};

export type WorkoutDraft = {
  title: string;
  date: string;
  notes: string;
  exercises: ExerciseDraft[];
};

/** One row per day for weight and steps. */
export type DayMetrics = {
  /** Local calendar day, `YYYY-MM-DD` (primary key). */
  date: string;
  weightKg: number | null;
  steps: number | null;
  updatedAt: string;
};

export type ReminderRepeat = "once" | "hourly" | "daily" | "weekly" | "interval";

export type Reminder = {
  id: string;
  title: string;
  /** ISO timestamp for when this reminder should next fire. */
  nextAt: string;
  repeat: ReminderRepeat;
  /** Used when `repeat === "interval"`. */
  intervalMinutes?: number;
  enabled: boolean;
  lastFiredAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type ReminderDraft = {
  title: string;
  nextAt: string;
  repeat: ReminderRepeat;
  intervalMinutes?: number;
};

export const EXPENSE_CATEGORIES = [
  "Food",
  "Transport",
  "Shopping",
  "Bills",
  "Health",
  "Entertainment",
  "Transfer",
  "Other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type ExpenseSource = "hdfc" | "gpay" | "manual" | "import";
export type ExpenseKind = "debit" | "credit";

export type Expense = {
  id: string;
  amount: number;
  merchant: string;
  category: ExpenseCategory;
  /** Local calendar day, `YYYY-MM-DD`. */
  date: string;
  source: ExpenseSource;
  kind: ExpenseKind;
  note: string;
  /** External or content fingerprint used to avoid duplicate ingestion. */
  refId?: string;
  createdAt: string;
  updatedAt: string;
};

export type ExpenseDraft = {
  amount: number;
  merchant: string;
  category: ExpenseCategory;
  date: string;
  source?: ExpenseSource;
  kind?: ExpenseKind;
  note?: string;
  refId?: string;
};

export const EXPENSE_CATEGORY_DOT: Record<ExpenseCategory, string> = {
  Food: "bg-[#fb7185]",
  Transport: "bg-[#38bdf8]",
  Shopping: "bg-[#c084fc]",
  Bills: "bg-[#fbbf24]",
  Health: "bg-[#2dd4bf]",
  Entertainment: "bg-[#f472b6]",
  Transfer: "bg-[#94a3b8]",
  Other: "bg-[#64748b]",
};

export const CATEGORY_DOT: Record<Category, string> = {
  Office: "bg-[#6d7cff]",
  Home: "bg-[#34d399]",
  Family: "bg-[#f472b6]",
  Personal: "bg-[#fbbf24]",
  Health: "bg-[#22d3ee]",
  Finance: "bg-[#a78bfa]",
};
