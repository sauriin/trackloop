"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Clock,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Receipt,
  RefreshCw,
  SkipForward,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import {
  INVESTMENT_CATEGORIES,
  buildSipNotificationSummary,
  computeInvestmentTotals,
  currentMonthKey,
  defaultStartMonthForDay,
  formatInrAmount,
  formatMonthLabel,
  formatOrdinalDay,
  getInvestmentMonthlyStatus,
  getNextSipOccurrence,
  resolveStartMonth,
  type Investment,
  type InvestmentLog,
} from "@/lib/invest";
import { formatTime12 } from "@/lib/tasks";

type UpdateMode = "value" | "topup";

export function InvestTracker() {
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [logs, setLogs] = useState<InvestmentLog[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  // Add / Edit form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>("Mutual Fund");
  const [dayOfMonth, setDayOfMonth] = useState("5");
  const [time, setTime] = useState("09:00");
  const [amount, setAmount] = useState("");
  const [startMonth, setStartMonth] = useState(() => defaultStartMonthForDay(5, new Date()));
  const [startMonthEdited, setStartMonthEdited] = useState(false);
  const [error, setError] = useState("");
  const [syncWarning, setSyncWarning] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Inline Value / Top-up update panel state
  const [updateId, setUpdateId] = useState<string | null>(null);
  const [updateMode, setUpdateMode] = useState<UpdateMode>("value");
  const [updateAmount, setUpdateAmount] = useState("");
  const [updateMonth, setUpdateMonth] = useState("");
  const [updateNote, setUpdateNote] = useState("");
  const [updateError, setUpdateError] = useState("");
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    let active = true;
    const current = new Date();
    setNow(current);
    setUpdateMonth(currentMonthKey(current));

    async function load() {
      try {
        const res = await fetch("/api/invest", { cache: "no-store" });
        if (!res.ok) return;
        const payload = (await res.json()) as {
          investments?: Investment[];
          logs?: InvestmentLog[];
          ephemeralStorage?: boolean;
        };
        if (!active) return;
        if (payload.ephemeralStorage) {
          setSyncWarning(
            "Vercel temporary storage detected (DATABASE_URL not set) — investments may reset until Postgres is connected.",
          );
        }
        const loadedInvs = Array.isArray(payload.investments) ? payload.investments : [];
        const loadedLogs = Array.isArray(payload.logs) ? payload.logs : [];
        setInvestments(loadedInvs);
        setLogs(loadedLogs);
      } catch {
        setSyncWarning("Could not load investments from server.");
      } finally {
        if (active) setHydrated(true);
      }
    }

    void load();
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  function applyServerState(
    payload: {
      investments?: Investment[];
      logs?: InvestmentLog[];
      ephemeralStorage?: boolean;
    } | null,
  ) {
    if (!payload) return;
    if (payload.ephemeralStorage) {
      setSyncWarning(
        "Vercel temporary storage detected (DATABASE_URL not set) — investments may reset until Postgres is connected.",
      );
    } else {
      setSyncWarning("");
    }
    if (Array.isArray(payload.investments)) {
      setInvestments(payload.investments);
    }
    if (Array.isArray(payload.logs)) {
      setLogs(payload.logs);
    }
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setCategory("Mutual Fund");
    setDayOfMonth("5");
    setTime("09:00");
    setAmount("");
    setStartMonth(defaultStartMonthForDay(5, now ?? new Date()));
    setStartMonthEdited(false);
    setError("");
  }

  function startEdit(inv: Investment) {
    setUpdateId(null);
    setEditingId(inv.id);
    setName(inv.name);
    setCategory(inv.category || "Mutual Fund");
    setDayOfMonth(String(inv.dayOfMonth));
    setTime(inv.time || "09:00");
    setAmount(inv.amount ? String(inv.amount) : "");
    setStartMonth(resolveStartMonth(inv));
    setStartMonthEdited(true);
    setError("");
  }

  function handleDayChange(nextDayRaw: string) {
    setDayOfMonth(nextDayRaw);
    if (!startMonthEdited) {
      const parsed = Number(nextDayRaw);
      if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 31) {
        setStartMonth(defaultStartMonthForDay(parsed, now ?? new Date()));
      }
    }
    if (error) setError("");
  }

  function openUpdatePanel(inv: Investment, mode: UpdateMode = "value") {
    if (updateId === inv.id && updateMode === mode) {
      setUpdateId(null);
      return;
    }
    setEditingId(null);
    setUpdateId(inv.id);
    setUpdateMode(mode);
    setUpdateMonth(currentMonthKey(now ?? new Date()));
    setUpdateAmount(
      mode === "value"
        ? inv.currentValue !== null && inv.currentValue !== undefined
          ? String(inv.currentValue)
          : ""
        : inv.amount
          ? String(inv.amount)
          : "",
    );
    setUpdateNote("");
    setUpdateError("");
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;

    const cleanName = name.trim();
    if (!cleanName) {
      setError("Enter an investment or SIP name.");
      return;
    }

    const parsedAmount = Math.round(Number(amount.trim()));
    if (!amount.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Enter a monthly amount greater than 0.");
      return;
    }

    const parsedDay = Number(dayOfMonth);
    if (!Number.isInteger(parsedDay) || parsedDay < 1 || parsedDay > 31) {
      setError("Day of month must be between 1 and 31.");
      return;
    }

    if (!/^\d{2}:\d{2}$/.test(time)) {
      setError("Select a valid reminder time.");
      return;
    }

    if (!/^\d{4}-\d{2}$/.test(startMonth)) {
      setError("Select a valid Start Month.");
      return;
    }

    const existing = editingId ? investments.find((item) => item.id === editingId) : undefined;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/invest", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: editingId ?? undefined,
          name: cleanName,
          category,
          dayOfMonth: parsedDay,
          time,
          amount: parsedAmount,
          startMonth,
          paused: existing?.paused ?? false,
          skippedMonths: existing?.skippedMonths ?? [],
          lastPaidMonth: existing?.lastPaidMonth ?? null,
          currentValue: existing?.currentValue ?? null,
          valueUpdatedAt: existing?.valueUpdatedAt ?? null,
          createdAt: existing?.createdAt,
        }),
      });
      const payload = (await res.json().catch(() => null)) as {
        investments?: Investment[];
        logs?: InvestmentLog[];
        error?: string;
        ephemeralStorage?: boolean;
      } | null;

      if (!res.ok) {
        setError(payload?.error || "Could not save investment.");
        return;
      }

      applyServerState(payload);
      resetForm();
    } catch {
      setError("Network error while saving investment.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveUpdate(e: React.FormEvent<HTMLFormElement>, inv: Investment) {
    e.preventDefault();
    if (updating) return;

    setUpdating(true);
    setUpdateError("");
    try {
      if (updateMode === "value") {
        const trimmed = updateAmount.trim();
        let nextVal: number | null = null;
        if (trimmed) {
          const parsed = Number(trimmed);
          if (!Number.isFinite(parsed) || parsed < 0) {
            setUpdateError("Enter a valid value (0 or more).");
            return;
          }
          nextVal = Math.round(parsed);
        }

        const res = await fetch("/api/invest", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: inv.id, currentValue: nextVal }),
        });
        const payload = (await res.json().catch(() => null)) as {
          investments?: Investment[];
          logs?: InvestmentLog[];
          error?: string;
          ephemeralStorage?: boolean;
        } | null;
        if (!res.ok) {
          setUpdateError(payload?.error || "Could not update value.");
          return;
        }
        applyServerState(payload);
        setUpdateId(null);
        return;
      }

      const parsedAmt = Math.round(Number(updateAmount.trim()));
      if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
        setUpdateError("Enter an amount greater than 0.");
        return;
      }
      const res = await fetch("/api/invest/logs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          investmentId: inv.id,
          month: updateMonth || currentMonthKey(now ?? new Date()),
          amount: parsedAmt,
          note: updateNote.trim() || "Extra / Top-up",
        }),
      });
      const payload = (await res.json().catch(() => null)) as {
        investments?: Investment[];
        logs?: InvestmentLog[];
        error?: string;
        ephemeralStorage?: boolean;
      } | null;
      if (!res.ok) {
        setUpdateError(payload?.error || "Could not record entry.");
        return;
      }
      applyServerState(payload);
      setUpdateId(null);
    } catch {
      setUpdateError("Network error while updating.");
    } finally {
      setUpdating(false);
    }
  }

  async function togglePaused(inv: Investment) {
    if (busyId) return;
    setBusyId(inv.id);
    try {
      const res = await fetch("/api/invest", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: inv.id, paused: !inv.paused }),
      });
      const payload = (await res.json().catch(() => null)) as {
        investments?: Investment[];
        logs?: InvestmentLog[];
        ephemeralStorage?: boolean;
      } | null;
      if (res.ok) applyServerState(payload);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleSkipCurrentMonth(inv: Investment, isSkipped: boolean) {
    if (busyId) return;
    const month = currentMonthKey(now ?? new Date());
    setBusyId(inv.id);
    try {
      const res = await fetch("/api/invest", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: inv.id, skipMonth: month, skip: !isSkipped }),
      });
      const payload = (await res.json().catch(() => null)) as {
        investments?: Investment[];
        logs?: InvestmentLog[];
        ephemeralStorage?: boolean;
      } | null;
      if (res.ok) applyServerState(payload);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    if (busyId) return;
    if (editingId === id) resetForm();
    if (updateId === id) setUpdateId(null);
    setBusyId(id);
    try {
      const res = await fetch(`/api/invest?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const payload = (await res.json().catch(() => null)) as {
        investments?: Investment[];
        logs?: InvestmentLog[];
        ephemeralStorage?: boolean;
      } | null;
      if (res.ok) applyServerState(payload);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteLog(logId: string) {
    if (busyId) return;
    setBusyId(logId);
    try {
      const res = await fetch(`/api/invest/logs?id=${encodeURIComponent(logId)}`, {
        method: "DELETE",
      });
      const payload = (await res.json().catch(() => null)) as {
        investments?: Investment[];
        logs?: InvestmentLog[];
        ephemeralStorage?: boolean;
      } | null;
      if (res.ok) applyServerState(payload);
    } finally {
      setBusyId(null);
    }
  }

  const activeNow = now ?? new Date();
  const monthKey = currentMonthKey(activeNow);
  const monthLabel = activeNow.toLocaleDateString(undefined, { month: "short" });
  const summary = useMemo(
    () => buildSipNotificationSummary(investments, activeNow, logs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [investments, logs, now],
  );
  const totals = useMemo(
    () => computeInvestmentTotals(investments, logs),
    [investments, logs],
  );

  const activeMonthlyPlan = useMemo(
    () =>
      investments
        .filter((inv) => !inv.paused)
        .reduce((acc, inv) => acc + (inv.amount ?? 0), 0),
    [investments],
  );
  const activeCount = useMemo(
    () => investments.filter((inv) => !inv.paused).length,
    [investments],
  );

  const nameById = useMemo(
    () => new Map(investments.map((inv) => [inv.id, inv.name])),
    [investments],
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-950"
          >
            <ArrowLeft className="size-3.5" />
            Tasks
          </Link>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-zinc-950">
            Investments
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            {hydrated
              ? `${activeCount} active SIP${activeCount === 1 ? "" : "s"}${
                  activeMonthlyPlan > 0 ? ` · ${formatInrAmount(activeMonthlyPlan)}/mo auto` : ""
                }`
              : "Loading…"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            href="/expenses"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950"
          >
            <Receipt className="size-3.5" />
            Expenses
          </Link>

          <Link
            href="/event"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950"
          >
            <Timer className="size-3.5" />
            Special Event
          </Link>
        </div>
      </header>

      {syncWarning ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-600"
        >
          {syncWarning}
        </p>
      ) : null}

      {/* Summary Cards */}
      {hydrated && (investments.length > 0 || logs.length > 0) ? (
        <section
          aria-label="Investment totals"
          className="grid grid-cols-3 gap-2"
        >
          <div className="rounded-2xl border border-zinc-200 bg-white p-3">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Monthly Auto
            </span>
            <p className="mt-1 text-sm font-bold tabular-nums text-zinc-950">
              {formatInrAmount(activeMonthlyPlan) || "₹0"}
            </p>
            <span className="text-[11px] text-zinc-500">
              {activeCount} active
            </span>
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-3">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Total Invested
            </span>
            <p className="mt-1 text-sm font-bold tabular-nums text-zinc-950">
              {formatInrAmount(totals.totalInvested) || "₹0"}
            </p>
            <span className="text-[11px] text-zinc-500">
              {logs.length} {logs.length === 1 ? "installment" : "installments"}
            </span>
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-3">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Current Value
            </span>
            <p className="mt-1 text-sm font-bold tabular-nums text-zinc-950">
              {totals.valuedCount > 0
                ? formatInrAmount(totals.totalCurrentValue) || "₹0"
                : "—"}
            </p>
            <span
              className={`text-[11px] font-medium ${
                totals.totalGainLoss === null
                  ? "text-zinc-500"
                  : totals.totalGainLoss >= 0
                    ? "text-zinc-900"
                    : "text-red-600"
              }`}
            >
              {totals.totalGainLoss === null
                ? "Tap Update"
                : `${totals.totalGainLoss >= 0 ? "+" : "-"}${formatInrAmount(Math.abs(totals.totalGainLoss)) || "₹0"}`}
            </span>
          </div>
        </section>
      ) : null}

      {/* TODAY IS SIP DAY BANNER */}
      {hydrated && summary.hasDue ? (
        <section
          aria-label="Today's SIP updates"
          className="rounded-2xl bg-zinc-950 p-4 text-white shadow-sm sm:p-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-2.5">
            <span className="text-[11px] font-bold uppercase tracking-widest text-zinc-300">
              {summary.title}
            </span>
            <span className="text-[11px] text-zinc-400">Auto-tracked</span>
          </div>

          <ul className="mt-3 divide-y divide-white/10">
            {summary.items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold text-white">
                    {item.name}
                    {item.amount ? (
                      <span className="ml-1.5 text-zinc-300">
                        ({formatInrAmount(item.amount)})
                      </span>
                    ) : null}
                  </p>
                  <span className="text-[11px] text-zinc-400">
                    {item.category} · {formatOrdinalDay(item.dayOfMonth)} · {formatTime12(item.time)}
                  </span>
                </div>

                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    item.autoAddedToday
                      ? "bg-white text-zinc-950"
                      : "border border-white/25 text-zinc-200"
                  }`}
                >
                  {item.autoAddedToday ? "Auto-added" : "Scheduled"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Add / Edit Recurring Investment Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5"
      >
        <div className="space-y-1.5">
          <label htmlFor="sip-name" className="text-xs font-medium text-zinc-600">
            Investment Name
          </label>
          <input
            id="sip-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError("");
            }}
            placeholder="e.g. Bank RD – Home savings"
            className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 outline-none placeholder:text-zinc-400 focus:border-zinc-950"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sip-category" className="block text-xs font-medium text-zinc-600">
            Type of Investment
          </label>
          <select
            id="sip-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 outline-none focus:border-zinc-950"
          >
            {INVESTMENT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1.5">
            <label htmlFor="sip-amount" className="block text-xs font-medium text-zinc-600">
              Monthly Amount (₹)
            </label>
            <input
              id="sip-amount"
              type="number"
              min={1}
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g. 5000"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 outline-none placeholder:text-zinc-400 focus:border-zinc-950"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sip-day" className="block text-xs font-medium text-zinc-600">
              Monthly Day (1–31)
            </label>
            <input
              id="sip-day"
              type="number"
              min={1}
              max={31}
              value={dayOfMonth}
              onChange={(e) => handleDayChange(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 outline-none focus:border-zinc-950"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1.5">
            <label htmlFor="sip-time" className="block text-xs font-medium text-zinc-600">
              Update Time
            </label>
            <input
              id="sip-time"
              type="time"
              value={time}
              onChange={(e) => {
                setTime(e.target.value);
                if (error) setError("");
              }}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 outline-none focus:border-zinc-950"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sip-start-month" className="block text-xs font-medium text-zinc-600">
              Start Month
            </label>
            <input
              id="sip-start-month"
              type="month"
              value={startMonth}
              onChange={(e) => {
                setStartMonth(e.target.value);
                setStartMonthEdited(true);
                if (error) setError("");
              }}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 outline-none focus:border-zinc-950"
            />
          </div>
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-600"
          >
            {error}
          </p>
        ) : null}

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Saving…
              </>
            ) : editingId ? (
              "Save Changes"
            ) : (
              <>
                <Plus className="size-4" strokeWidth={2.5} />
                Add Auto SIP
              </>
            )}
          </button>

          {editingId ? (
            <button
              type="button"
              onClick={resetForm}
              disabled={saving}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-xs font-medium text-zinc-700 hover:border-zinc-400"
            >
              <X className="size-3.5" />
              Cancel
            </button>
          ) : null}
        </div>
      </form>

      {/* Auto Monthly Investments List */}
      {hydrated ? (
        <section className="space-y-2">
          <h2 className="px-1 text-[11px] font-bold uppercase tracking-widest text-zinc-500">
            Auto Monthly Schedule
          </h2>
          {investments.length > 0 ? (
            <ul className="space-y-2">
              {investments.map((inv) => {
                const status = getInvestmentMonthlyStatus(inv, activeNow, logs);
                const nextOcc = getNextSipOccurrence(inv, activeNow);
                const fundStat = totals.byInvestment.get(inv.id);
                const fundInvested = fundStat?.invested ?? 0;
                const hasVal =
                  typeof inv.currentValue === "number" && Number.isFinite(inv.currentValue);
                const diff = hasVal ? (inv.currentValue ?? 0) - fundInvested : null;
                const isUpdateOpen = updateId === inv.id;
                const isSkipped = status === "skipped";

                return (
                  <li
                    key={inv.id}
                    className={`space-y-3 rounded-2xl border px-3.5 py-3 sm:px-4 ${
                      inv.paused
                        ? "border-zinc-200 bg-zinc-50 opacity-75"
                        : "border-zinc-200 bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="break-words text-sm font-semibold text-zinc-950">
                            {inv.name}
                          </p>
                          <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-700">
                            {inv.category}
                          </span>
                        </div>

                        <p className="mt-0.5 text-xs font-medium text-zinc-600">
                          {formatInrAmount(inv.amount) || "₹0"} / month · Starts{" "}
                          {formatMonthLabel(resolveStartMonth(inv))}
                        </p>

                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                              status === "due_today"
                                ? "border-zinc-950 bg-zinc-950 text-white"
                                : "border-zinc-200 bg-zinc-100 text-zinc-700"
                            }`}
                          >
                            <Clock className="size-3" />
                            Every {formatOrdinalDay(inv.dayOfMonth)} · {formatTime12(inv.time)}
                          </span>

                          {inv.paused ? (
                            <span className="rounded-full border border-zinc-300 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-600">
                              Paused
                            </span>
                          ) : isSkipped ? (
                            <span className="rounded-full border border-zinc-300 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-600">
                              Skipped {monthLabel}
                            </span>
                          ) : status === "paid" ? (
                            <span className="rounded-full border border-zinc-950 bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-white">
                              Auto-added {monthLabel}
                            </span>
                          ) : null}

                          {!inv.paused ? (
                            <span className="rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-zinc-600">
                              {nextOcc.daysUntil === 0
                                ? "Updates Today"
                                : nextOcc.daysUntil === 1
                                  ? `Next tomorrow · ${nextOcc.label}`
                                  : `Next in ${nextOcc.daysUntil}d · ${nextOcc.label}`}
                            </span>
                          ) : null}
                        </div>

                        <p className="mt-1.5 text-[11px] text-zinc-500">
                          Total Invested:{" "}
                          <strong className="text-zinc-900">
                            {formatInrAmount(fundInvested) || "₹0"}
                          </strong>
                          {fundStat && fundStat.count > 0
                            ? ` (${fundStat.count} ${fundStat.count === 1 ? "mo" : "mos"})`
                            : ""}
                          {hasVal ? (
                            <>
                              {" · "}Value:{" "}
                              <strong className="text-zinc-950">
                                {formatInrAmount(inv.currentValue) || "₹0"}
                              </strong>
                              {diff !== null && fundInvested > 0 ? (
                                <span className={diff >= 0 ? "text-zinc-700" : "text-red-600"}>
                                  {" "}
                                  ({diff >= 0 ? "+" : "-"}
                                  {formatInrAmount(Math.abs(diff)) || "₹0"})
                                </span>
                              ) : null}
                            </>
                          ) : null}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => void togglePaused(inv)}
                          title={inv.paused ? "Resume auto SIP" : "Pause auto SIP"}
                          aria-label={inv.paused ? `Resume "${inv.name}"` : `Pause "${inv.name}"`}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-50"
                        >
                          {inv.paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
                        </button>

                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => void toggleSkipCurrentMonth(inv, isSkipped)}
                          title={isSkipped ? `Restore ${monthLabel}` : `Skip ${monthLabel}`}
                          aria-label={
                            isSkipped ? `Restore ${monthLabel} for "${inv.name}"` : `Skip ${monthLabel} for "${inv.name}"`
                          }
                          className={`rounded-lg p-1.5 transition-colors disabled:opacity-50 ${
                            isSkipped
                              ? "bg-zinc-950 text-white"
                              : "text-zinc-400 hover:bg-zinc-100 hover:text-zinc-950"
                          }`}
                        >
                          <SkipForward className="size-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => openUpdatePanel(inv, "value")}
                          title="Update current value or log extra"
                          aria-label={`Update "${inv.name}"`}
                          className={`rounded-lg p-1.5 transition-colors ${
                            isUpdateOpen
                              ? "bg-zinc-950 text-white"
                              : "text-zinc-400 hover:bg-zinc-100 hover:text-zinc-950"
                          }`}
                        >
                          <RefreshCw className="size-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => startEdit(inv)}
                          aria-label={`Edit "${inv.name}"`}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-950"
                        >
                          <Pencil className="size-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => void handleDelete(inv.id)}
                          aria-label={`Delete "${inv.name}"`}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-red-600 disabled:opacity-50"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </div>

                    {/* Inline Update Current Value / Extra Top-up Form */}
                    {isUpdateOpen ? (
                      <form
                        onSubmit={(e) => void handleSaveUpdate(e, inv)}
                        className="space-y-2.5 border-t border-zinc-200 pt-3"
                      >
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => openUpdatePanel(inv, "value")}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                              updateMode === "value"
                                ? "border-zinc-950 bg-zinc-950 text-white"
                                : "border-zinc-200 bg-white text-zinc-600"
                            }`}
                          >
                            Update Current Value
                          </button>
                          <button
                            type="button"
                            onClick={() => openUpdatePanel(inv, "topup")}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                              updateMode === "topup"
                                ? "border-zinc-950 bg-zinc-950 text-white"
                                : "border-zinc-200 bg-white text-zinc-600"
                            }`}
                          >
                            Log Extra / Deposit
                          </button>
                        </div>

                        {updateMode === "value" ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={0}
                              value={updateAmount}
                              onChange={(e) => {
                                setUpdateAmount(e.target.value);
                                if (updateError) setUpdateError("");
                              }}
                              placeholder="Current value (₹)"
                              aria-label="Current portfolio value"
                              className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 outline-none focus:border-zinc-950"
                            />
                            <button
                              type="submit"
                              disabled={updating}
                              className="shrink-0 rounded-xl bg-zinc-950 px-3 py-2 text-xs font-semibold text-white hover:opacity-85 disabled:opacity-50"
                            >
                              {updating ? "Saving…" : "Save"}
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="number"
                                min={1}
                                value={updateAmount}
                                onChange={(e) => {
                                  setUpdateAmount(e.target.value);
                                  if (updateError) setUpdateError("");
                                }}
                                placeholder="Amount (₹)"
                                aria-label="Deposit amount"
                                className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 outline-none focus:border-zinc-950"
                              />
                              <input
                                type="month"
                                value={updateMonth}
                                onChange={(e) => setUpdateMonth(e.target.value)}
                                aria-label="Deposit month"
                                className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 outline-none focus:border-zinc-950"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={updateNote}
                                onChange={(e) => setUpdateNote(e.target.value)}
                                placeholder="Note (optional, e.g. Top-up)"
                                className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 outline-none focus:border-zinc-950"
                              />
                              <button
                                type="submit"
                                disabled={updating}
                                className="shrink-0 rounded-xl bg-zinc-950 px-3 py-2 text-xs font-semibold text-white hover:opacity-85 disabled:opacity-50"
                              >
                                {updating ? "Adding…" : "Log"}
                              </button>
                            </div>
                          </div>
                        )}

                        {updateError ? (
                          <p role="alert" className="text-xs font-medium text-red-600">
                            {updateError}
                          </p>
                        ) : null}
                      </form>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-10 text-center text-xs text-zinc-500">
              No auto SIPs yet. Add your investment name, type, monthly amount, and day above.
            </p>
          )}
        </section>
      ) : null}

      {/* Auto & Extra Contribution History Ledger */}
      {hydrated && logs.length > 0 ? (
        <section className="space-y-2 pt-1">
          <h2 className="px-1 text-[11px] font-bold uppercase tracking-widest text-zinc-500">
            Investment History ({logs.length})
          </h2>
          <ul className="divide-y divide-zinc-200 rounded-2xl border border-zinc-200 bg-white">
            {logs.slice(0, 25).map((log) => (
              <li
                key={log.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 sm:px-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-zinc-950">
                    {nameById.get(log.investmentId) ?? "Investment"} ·{" "}
                    <span className="tabular-nums">{formatInrAmount(log.amount) || "₹0"}</span>
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {formatMonthLabel(log.month)}
                    {log.note ? ` · ${log.note}` : ""}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busyId === log.id}
                  onClick={() => void handleDeleteLog(log.id)}
                  aria-label="Remove history entry"
                  className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-red-600 disabled:opacity-50"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
