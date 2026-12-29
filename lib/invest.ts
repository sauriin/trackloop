import { formatTime12, todayDateKey, type Task } from "@/lib/tasks";

export const INVESTMENT_CATEGORIES = [
  "Mutual Fund",
  "Bank RD",
  "Index Fund",
  "Liquid Fund",
  "Stock / ETF",
  "Other",
] as const;

export type Investment = {
  id: string;
  name: string;
  /** Asset / SIP category e.g. "Bank RD", "Mutual Fund", "Index Fund". */
  category: string;
  /** Day of month (1..31) when the 1-month interval triggers. */
  dayOfMonth: number;
  /** Reminder / accrual time in 24h HH:MM, e.g. "09:00". */
  time: string;
  /** Monthly contribution amount in INR. */
  amount?: number | null;
  /** First month (`YYYY-MM`) to start auto-accruing installments. */
  startMonth?: string | null;
  /** When true, stops accruing future monthly installments. */
  paused?: boolean;
  /** List of `YYYY-MM` months intentionally skipped by the user. */
  skippedMonths?: string[];
  /** Latest `YYYY-MM` recorded as invested. */
  lastPaidMonth?: string | null;
  /** Latest user-updated current portfolio value in INR (optional). */
  currentValue?: number | null;
  /** ISO timestamp when `currentValue` was last updated. */
  valueUpdatedAt?: string | null;
  createdAt: string;
};

export type InvestmentLog = {
  id: string;
  investmentId: string;
  /** `YYYY-MM` month this payment counts toward. */
  month: string;
  /** Amount invested in INR (`>= 0`). */
  amount: number;
  note?: string | null;
  paidAt: string;
};

export const INVEST_TASK_PREFIX = "invest:";

export function currentMonthKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function nextMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  if (m >= 12) return `${y + 1}-01`;
  return `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function effectiveDayForMonth(
  dayOfMonth: number,
  year: number,
  monthIndex: number,
): number {
  const maxDay = new Date(year, monthIndex + 1, 0).getDate();
  return Math.max(1, Math.min(Math.round(dayOfMonth), maxDay));
}

export function sipDateForYearMonth(
  dayOfMonth: number,
  year: number,
  monthIndex: number,
): string {
  const day = effectiveDayForMonth(dayOfMonth, year, monthIndex);
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function sipDateForMonth(inv: Pick<Investment, "dayOfMonth">, now = new Date()): string {
  return sipDateForYearMonth(inv.dayOfMonth, now.getFullYear(), now.getMonth());
}

/**
 * Picks the default Start Month (`YYYY-MM`) when creating a new recurring SIP:
 * - Current month if this month's scheduled day is still today or later
 * - Next month if this month's scheduled day already passed
 */
export function defaultStartMonthForDay(dayOfMonth: number, now = new Date()): string {
  const thisMonthDate = sipDateForMonth({ dayOfMonth }, now);
  const todayKey = todayDateKey(now);
  const thisMonth = currentMonthKey(now);
  return thisMonthDate >= todayKey ? thisMonth : nextMonthKey(thisMonth);
}

export function resolveStartMonth(inv: Pick<Investment, "dayOfMonth" | "startMonth" | "createdAt">): string {
  if (inv.startMonth && /^\d{4}-\d{2}$/.test(inv.startMonth)) {
    return inv.startMonth;
  }
  const created = new Date(inv.createdAt);
  const base = Number.isNaN(created.getTime()) ? new Date() : created;
  return defaultStartMonthForDay(inv.dayOfMonth, base);
}

export function isPaidForMonth(inv: Pick<Investment, "lastPaidMonth">, now = new Date()): boolean {
  return inv.lastPaidMonth === currentMonthKey(now);
}

export function isSkippedForMonth(inv: Pick<Investment, "skippedMonths">, monthKey: string): boolean {
  return Array.isArray(inv.skippedMonths) && inv.skippedMonths.includes(monthKey);
}

function nowTimeHHMM(now: Date): string {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/**
 * Computes any missed or newly due monthly installments from `startMonth` up through `now`
 * for active (`!paused`) investments with `amount > 0`, using deterministic IDs `auto:<id>:<YYYY-MM>`.
 */
export function computePendingAutoInstallments(
  investments: Investment[],
  existingLogs: InvestmentLog[],
  now = new Date(),
): InvestmentLog[] {
  const currentMonth = currentMonthKey(now);
  const todayKey = todayDateKey(now);
  const nowHHMM = nowTimeHHMM(now);

  const existingMonthsByInv = new Map<string, Set<string>>();
  for (const log of existingLogs) {
    const set = existingMonthsByInv.get(log.investmentId) ?? new Set<string>();
    set.add(log.month);
    existingMonthsByInv.set(log.investmentId, set);
  }

  const pending: InvestmentLog[] = [];

  for (const inv of investments) {
    if (inv.paused) continue;
    const amt = typeof inv.amount === "number" ? Math.round(inv.amount) : 0;
    if (!Number.isFinite(amt) || amt <= 0) continue;

    const skipped = new Set(inv.skippedMonths ?? []);
    const loggedMonths = existingMonthsByInv.get(inv.id) ?? new Set<string>();
    let cursor = resolveStartMonth(inv);
    let safety = 0;

    while (cursor <= currentMonth && safety < 120) {
      safety += 1;
      if (!skipped.has(cursor) && !loggedMonths.has(cursor)) {
        const [y, m] = cursor.split("-").map(Number);
        if (y && m) {
          const schedDate = sipDateForYearMonth(inv.dayOfMonth, y, m - 1);
          const schedTime = /^\d{2}:\d{2}$/.test(inv.time) ? inv.time : "09:00";
          const arrived =
            schedDate < todayKey ||
            (schedDate === todayKey && schedTime <= nowHHMM);

          if (arrived) {
            pending.push({
              id: `auto:${inv.id}:${cursor}`,
              investmentId: inv.id,
              month: cursor,
              amount: amt,
              note: "Auto 1-month SIP",
              paidAt: `${schedDate}T${schedTime}:00`,
            });
            loggedMonths.add(cursor);
          }
        }
      }
      cursor = nextMonthKey(cursor);
    }
  }

  return pending;
}

export function getInvestmentMonthlyStatus(
  inv: Investment,
  now = new Date(),
  logs?: InvestmentLog[],
): "paused" | "skipped" | "paid" | "due_today" | "upcoming" {
  if (inv.paused) return "paused";
  const monthKey = currentMonthKey(now);
  if (isSkippedForMonth(inv, monthKey)) return "skipped";

  const hasCurrentLog = logs
    ? logs.some((l) => l.investmentId === inv.id && l.month === monthKey)
    : isPaidForMonth(inv, now);
  if (hasCurrentLog || isPaidForMonth(inv, now)) return "paid";

  const sipDate = sipDateForMonth(inv, now);
  const todayKey = todayDateKey(now);
  if (sipDate === todayKey) return "due_today";
  return "upcoming";
}

export function getNextSipOccurrence(
  inv: Pick<Investment, "dayOfMonth" | "lastPaidMonth" | "skippedMonths" | "startMonth" | "createdAt">,
  now = new Date(),
): { dateKey: string; label: string; daysUntil: number } {
  const y = now.getFullYear();
  const m = now.getMonth();
  const todayKey = todayDateKey(now);
  const thisMonthKey = currentMonthKey(now);
  const startMonth = resolveStartMonth(inv);
  const thisMonthDate = sipDateForMonth(inv, now);

  let targetY = y;
  let targetM = m;
  let targetD = effectiveDayForMonth(inv.dayOfMonth, y, m);

  if (startMonth > thisMonthKey) {
    const [sy, sm] = startMonth.split("-").map(Number);
    if (sy && sm) {
      targetY = sy;
      targetM = sm - 1;
      targetD = effectiveDayForMonth(inv.dayOfMonth, targetY, targetM);
    }
  } else if (
    isPaidForMonth(inv, now) ||
    isSkippedForMonth(inv, thisMonthKey) ||
    thisMonthDate < todayKey
  ) {
    targetM = m + 1;
    if (targetM > 11) {
      targetM = 0;
      targetY += 1;
    }
    targetD = effectiveDayForMonth(inv.dayOfMonth, targetY, targetM);
  }

  const dateKey = `${targetY}-${String(targetM + 1).padStart(2, "0")}-${String(targetD).padStart(2, "0")}`;
  const todayUtc = Date.UTC(y, m, now.getDate());
  const targetUtc = Date.UTC(targetY, targetM, targetD);
  const daysUntil = Math.max(0, Math.round((targetUtc - todayUtc) / 86_400_000));

  const label = new Date(targetY, targetM, targetD).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

  return { dateKey, label, daysUntil };
}

export function formatInrAmount(amount?: number | null): string {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return "";
  }
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function formatOrdinalDay(day: number): string {
  const d = Math.max(1, Math.min(31, Math.round(day)));
  const mod100 = d % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${d}th`;
  switch (d % 10) {
    case 1:
      return `${d}st`;
    case 2:
      return `${d}nd`;
    case 3:
      return `${d}rd`;
    default:
      return `${d}th`;
  }
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

export function computeInvestmentTotals(
  investments: Investment[],
  logs: InvestmentLog[],
) {
  const byInvestment = new Map<string, { invested: number; count: number; months: Set<string> }>();
  let totalInvested = 0;

  for (const log of logs) {
    const amt = Math.max(0, Math.round(log.amount || 0));
    totalInvested += amt;
    const prev = byInvestment.get(log.investmentId) ?? {
      invested: 0,
      count: 0,
      months: new Set<string>(),
    };
    prev.invested += amt;
    prev.count += 1;
    prev.months.add(log.month);
    byInvestment.set(log.investmentId, prev);
  }

  let totalCurrentValue = 0;
  let totalInvestedOnValued = 0;
  let valuedCount = 0;

  for (const inv of investments) {
    if (
      typeof inv.currentValue === "number" &&
      Number.isFinite(inv.currentValue) &&
      inv.currentValue >= 0
    ) {
      valuedCount += 1;
      totalCurrentValue += inv.currentValue;
      totalInvestedOnValued += byInvestment.get(inv.id)?.invested ?? 0;
    }
  }

  return {
    byInvestment,
    totalInvested,
    valuedCount,
    totalCurrentValue,
    totalGainLoss: valuedCount > 0 ? totalCurrentValue - totalInvestedOnValued : null,
  };
}

export function buildSipNotificationSummary(
  investments: Investment[],
  now = new Date(),
  logs: InvestmentLog[] = [],
) {
  const todayKey = todayDateKey(now);
  const monthKey = currentMonthKey(now);
  const totals = computeInvestmentTotals(investments, logs);

  const todayItems: Array<{
    inv: Investment;
    autoAddedToday: boolean;
    status: ReturnType<typeof getInvestmentMonthlyStatus>;
  }> = [];

  for (const inv of investments) {
    if (inv.paused || isSkippedForMonth(inv, monthKey)) continue;
    const startMonth = resolveStartMonth(inv);
    if (startMonth > monthKey) continue;

    const schedDate = sipDateForMonth(inv, now);
    if (schedDate !== todayKey) continue;

    const autoAddedToday = logs.some(
      (l) => l.investmentId === inv.id && l.month === monthKey,
    );
    todayItems.push({
      inv,
      autoAddedToday,
      status: getInvestmentMonthlyStatus(inv, now, logs),
    });
  }

  const todayTotalAmount = todayItems.reduce(
    (acc, item) => acc + Math.max(0, item.inv.amount ?? 0),
    0,
  );
  const autoCount = todayItems.filter((item) => item.autoAddedToday).length;
  const hasDue = todayItems.length > 0;

  const title = hasDue
    ? autoCount > 0
      ? `Today is SIP Day · ${formatInrAmount(todayTotalAmount) || `${autoCount} SIP`} added`
      : todayItems.length === 1
        ? `Today is SIP Day · ${todayItems[0].inv.name}`
        : `Today is SIP Day (${todayItems.length} scheduled)`
    : "No SIP scheduled today";

  const message = hasDue
    ? `${todayItems
        .map((item) => {
          const amt = formatInrAmount(item.inv.amount);
          const tag = item.autoAddedToday
            ? "Added"
            : formatTime12(item.inv.time) || "Scheduled";
          return `${item.inv.name}${amt ? ` (${amt})` : ""} · ${tag}`;
        })
        .join(" | ")}${
        totals.totalInvested > 0
          ? ` | Total Invested: ${formatInrAmount(totals.totalInvested)}`
          : ""
      }`
    : totals.totalInvested > 0
      ? `Total Invested so far: ${formatInrAmount(totals.totalInvested)}.`
      : "Your recurring SIPs update automatically on each monthly SIP date.";

  const upcomingCandidates = investments
    .filter((inv) => !inv.paused)
    .map((inv) => ({
      inv,
      occ: getNextSipOccurrence(inv, now),
    }))
    .sort((a, b) => a.occ.daysUntil - b.occ.daysUntil);

  const nextSip =
    upcomingCandidates.length > 0
      ? {
          id: upcomingCandidates[0].inv.id,
          name: upcomingCandidates[0].inv.name,
          category: upcomingCandidates[0].inv.category,
          amount: upcomingCandidates[0].inv.amount ?? null,
          dateKey: upcomingCandidates[0].occ.dateKey,
          label: upcomingCandidates[0].occ.label,
          daysUntil: upcomingCandidates[0].occ.daysUntil,
        }
      : null;

  return {
    hasDue,
    count: todayItems.length,
    dueTodayCount: todayItems.length,
    autoUpdatedTodayCount: autoCount,
    todayTotalAmount,
    totalInvested: totals.totalInvested,
    title,
    message,
    month: monthKey,
    date: todayKey,
    nextSip,
    items: todayItems.map(({ inv, autoAddedToday, status }) => ({
      id: inv.id,
      name: inv.name,
      category: inv.category,
      dayOfMonth: inv.dayOfMonth,
      time: inv.time,
      amount: inv.amount ?? null,
      autoAddedToday,
      status,
    })),
  };
}

// Unused legacy helpers kept exported safely only if referenced, avoiding breaks.
export function investmentToVirtualTask(_inv: Investment, _now = new Date()): Task | null {
  return null;
}

export function mergeTasksWithDueInvestments(
  tasks: Task[],
  _investments: Investment[],
  _now = new Date(),
): Task[] {
  return tasks;
}

export function isVirtualInvestmentTaskId(id: string): boolean {
  return id.startsWith(INVEST_TASK_PREFIX);
}

export function extractInvestmentIdFromTaskId(id: string): string {
  return id.startsWith(INVEST_TASK_PREFIX) ? id.slice(INVEST_TASK_PREFIX.length) : id;
}
