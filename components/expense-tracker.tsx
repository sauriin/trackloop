"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Landmark,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Smartphone,
  Timer,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  formatInr,
  inferExpenseCategory,
  matchesSalaryAccount,
  normalizeAccountDigits,
  parseExpenseText,
  summarizeExpenses,
  type Expense,
  type ExpenseCategory,
  type ExpenseKind,
  type ExpenseSettings,
} from "@/lib/expenses";
import { todayDateKey } from "@/lib/tasks";

const EMPTY_SETTINGS: ExpenseSettings = {
  monthlyBudget: null,
  monthlySalary: null,
  salaryAccountDigits: null,
  strictAccountFilter: false,
};

const LOCAL_CACHE_KEY = "trackloop.expenses.cache.v1";

type OfflineQueue = {
  upserts: Expense[];
  deletedIds: string[];
  settingsPending: boolean;
};

type LocalExpenseCache = {
  expenses: Expense[];
  settings: ExpenseSettings;
  queue: OfflineQueue;
};

const EMPTY_QUEUE: OfflineQueue = {
  upserts: [],
  deletedIds: [],
  settingsPending: false,
};

function hasPendingOffline(queue: OfflineQueue): boolean {
  return (
    queue.upserts.length > 0 ||
    queue.deletedIds.length > 0 ||
    queue.settingsPending
  );
}

function readLocalCache(): LocalExpenseCache | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalExpenseCache>;
    return {
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      settings: parsed.settings
        ? {
            monthlyBudget:
              typeof parsed.settings.monthlyBudget === "number"
                ? parsed.settings.monthlyBudget
                : null,
            monthlySalary:
              typeof parsed.settings.monthlySalary === "number"
                ? parsed.settings.monthlySalary
                : null,
            salaryAccountDigits:
              typeof parsed.settings.salaryAccountDigits === "string"
                ? parsed.settings.salaryAccountDigits
                : null,
            strictAccountFilter: Boolean(parsed.settings.strictAccountFilter),
          }
        : EMPTY_SETTINGS,
      queue: {
        upserts: Array.isArray(parsed.queue?.upserts) ? parsed.queue.upserts : [],
        deletedIds: Array.isArray(parsed.queue?.deletedIds)
          ? parsed.queue.deletedIds
          : [],
        settingsPending: Boolean(parsed.queue?.settingsPending),
      },
    };
  } catch {
    return null;
  }
}

function writeLocalCache(cache: LocalExpenseCache): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors.
  }
}

function upsertExpenseList(list: Expense[], item: Expense): Expense[] {
  const without = list.filter((x) => x.id !== item.id);
  return [item, ...without].sort((a, b) =>
    b.date !== a.date
      ? b.date.localeCompare(a.date)
      : b.createdAt.localeCompare(a.createdAt),
  );
}

function formatShortDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function ExpenseTracker() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settings, setSettings] = useState<ExpenseSettings>(EMPTY_SETTINGS);
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  // Add / Edit form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [merchant, setMerchant] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("Food");
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<ExpenseKind>("debit");
  const [error, setError] = useState("");
  const [syncWarning, setSyncWarning] = useState("");
  const [offlinePending, setOfflinePending] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Salary Account & Budget inline editor
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [salaryDraft, setSalaryDraft] = useState("");
  const [budgetDraft, setBudgetDraft] = useState("");
  const [digitsDraft, setDigitsDraft] = useState("");
  const [strictDraft, setStrictDraft] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [settingsSaving, setSettingsSaving] = useState(false);

  // Manual Balance Update inline editor
  const [balanceOpen, setBalanceOpen] = useState(false);
  const [balanceDraft, setBalanceDraft] = useState("");
  const [balanceNote, setBalanceNote] = useState("");
  const [balanceError, setBalanceError] = useState("");
  const [balanceSaving, setBalanceSaving] = useState(false);

  // Filter
  const [filterCat, setFilterCat] = useState<ExpenseCategory | "All">("All");

  // Auto SMS / Automate setup & quick paste test
  const [autoOpen, setAutoOpen] = useState(false);
  const [origin, setOrigin] = useState("https://track-loop.vercel.app");
  const [copied, setCopied] = useState(false);
  const [smsDraft, setSmsDraft] = useState("");
  const [smsError, setSmsError] = useState("");
  const [smsResult, setSmsResult] = useState("");
  const [smsSending, setSmsSending] = useState(false);

  async function replayPendingQueue(
    cache: LocalExpenseCache,
  ): Promise<boolean> {
    if (!hasPendingOffline(cache.queue)) return true;
    try {
      for (const item of cache.queue.upserts) {
        const res = await fetch("/api/expenses", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(item),
        });
        if (!res.ok) return false;
      }
      for (const id of cache.queue.deletedIds) {
        const res = await fetch(`/api/expenses?id=${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        if (!res.ok) return false;
      }
      if (cache.queue.settingsPending) {
        const res = await fetch("/api/expenses", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(cache.settings),
        });
        if (!res.ok) return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  function saveOfflineState(
    nextExpenses: Expense[],
    nextSettings: ExpenseSettings,
    mutateQueue: (prev: OfflineQueue) => OfflineQueue,
  ) {
    const existing = readLocalCache();
    const queue = mutateQueue(existing?.queue ?? EMPTY_QUEUE);
    setExpenses(nextExpenses);
    setSettings(nextSettings);
    setOfflinePending(true);
    setSyncWarning("API unreachable — changes saved locally on this device.");
    writeLocalCache({
      expenses: nextExpenses,
      settings: nextSettings,
      queue,
    });
  }

  useEffect(() => {
    let active = true;
    const current = new Date();
    setNow(current);
    setDate(todayDateKey(current));
    setOrigin(window.location.origin);

    async function load() {
      const cached = readLocalCache();
      try {
        if (cached && hasPendingOffline(cached.queue)) {
          const flushed = await replayPendingQueue(cached);
          if (!flushed) {
            if (!active) return;
            setExpenses(cached.expenses);
            setSettings(cached.settings);
            setOfflinePending(true);
            setSyncWarning(
              "API unreachable — showing locally saved expenses & salary settings.",
            );
            return;
          }
        }

        const res = await fetch("/api/expenses", { cache: "no-store" });
        if (!res.ok) {
          if (cached && active) {
            setExpenses(cached.expenses);
            setSettings(cached.settings);
          }
          if (active) {
            setOfflinePending(Boolean(cached && hasPendingOffline(cached.queue)));
            setSyncWarning(
              "Could not reach server API — manual updates will save locally on this device.",
            );
          }
          return;
        }

        const payload = (await res.json()) as {
          expenses?: Expense[];
          settings?: Partial<ExpenseSettings>;
          monthlyBudget?: number | null;
          ephemeralStorage?: boolean;
        };
        if (!active) return;
        applyState(payload);
      } catch {
        if (cached && active) {
          setExpenses(cached.expenses);
          setSettings(cached.settings);
          setOfflinePending(hasPendingOffline(cached.queue));
        }
        if (active) {
          setSyncWarning(
            "Could not reach server API — manual updates will save locally on this device.",
          );
        }
      } finally {
        if (active) setHydrated(true);
      }
    }

    void load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyState(
    payload: {
      expenses?: Expense[];
      settings?: Partial<ExpenseSettings>;
      monthlyBudget?: number | null;
      ephemeralStorage?: boolean;
    } | null,
  ) {
    if (!payload) return;
    setOfflinePending(false);
    if (payload.ephemeralStorage) {
      setSyncWarning(
        "Vercel temporary storage detected (DATABASE_URL not set) — expenses may reset until Postgres is connected.",
      );
    } else {
      setSyncWarning("");
    }
    const nextExpenses = Array.isArray(payload.expenses)
      ? payload.expenses
      : expenses;
    if (Array.isArray(payload.expenses)) {
      setExpenses(payload.expenses);
    }
    let nextSettings = settings;
    if (payload.settings) {
      nextSettings = {
        monthlyBudget:
          typeof payload.settings.monthlyBudget === "number"
            ? payload.settings.monthlyBudget
            : null,
        monthlySalary:
          typeof payload.settings.monthlySalary === "number"
            ? payload.settings.monthlySalary
            : null,
        salaryAccountDigits:
          typeof payload.settings.salaryAccountDigits === "string"
            ? payload.settings.salaryAccountDigits
            : null,
        strictAccountFilter: Boolean(payload.settings.strictAccountFilter),
      };
      setSettings(nextSettings);
    } else if ("monthlyBudget" in payload) {
      nextSettings = {
        ...settings,
        monthlyBudget:
          typeof payload.monthlyBudget === "number" ? payload.monthlyBudget : null,
      };
      setSettings(nextSettings);
    }
    writeLocalCache({
      expenses: nextExpenses,
      settings: nextSettings,
      queue: EMPTY_QUEUE,
    });
  }

  async function handleRetrySync() {
    if (syncing) return;
    setSyncing(true);
    try {
      const cached = readLocalCache();
      if (cached && hasPendingOffline(cached.queue)) {
        const ok = await replayPendingQueue(cached);
        if (!ok) {
          setSyncWarning("Still unable to reach server API — keeping local changes.");
          return;
        }
      }
      const res = await fetch("/api/expenses", { cache: "no-store" });
      if (!res.ok) {
        setSyncWarning("Still unable to reach server API — keeping local changes.");
        return;
      }
      const payload = (await res.json()) as {
        expenses?: Expense[];
        settings?: Partial<ExpenseSettings>;
        monthlyBudget?: number | null;
        ephemeralStorage?: boolean;
      };
      applyState(payload);
    } catch {
      setSyncWarning("Still unable to reach server API — keeping local changes.");
    } finally {
      setSyncing(false);
    }
  }

  function openSettingsEditor() {
    setSalaryDraft(settings.monthlySalary ? String(settings.monthlySalary) : "");
    setBudgetDraft(settings.monthlyBudget ? String(settings.monthlyBudget) : "");
    setDigitsDraft(settings.salaryAccountDigits ?? "");
    setStrictDraft(settings.strictAccountFilter);
    setSettingsError("");
    setBalanceOpen(false);
    setSettingsOpen((v) => !v);
  }

  function openBalanceEditor(currentRemaining: number | null) {
    setBalanceDraft(currentRemaining !== null ? String(currentRemaining) : "");
    setBalanceNote("");
    setBalanceError("");
    setSettingsOpen(false);
    setBalanceOpen((v) => !v);
  }

  function resetForm() {
    setEditingId(null);
    setMerchant("");
    setAmount("");
    setCategory("Food");
    setCategoryTouched(false);
    setDate(todayDateKey(now ?? new Date()));
    setKind("debit");
    setError("");
  }

  function startEdit(exp: Expense) {
    setEditingId(exp.id);
    setMerchant(exp.merchant);
    setAmount(String(exp.amount));
    setCategory(exp.category);
    setCategoryTouched(true);
    setDate(exp.date);
    setKind(exp.kind);
    setError("");
  }

  function handleMerchantChange(next: string) {
    setMerchant(next);
    if (!categoryTouched) {
      setCategory(inferExpenseCategory(next));
    }
    if (error) setError("");
  }

  async function persistExpense(item: Expense): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch("/api/expenses", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(item),
      });
      const payload = (await res.json().catch(() => null)) as {
        expenses?: Expense[];
        settings?: Partial<ExpenseSettings>;
        monthlyBudget?: number | null;
        ephemeralStorage?: boolean;
        error?: string;
      } | null;

      if (res.ok) {
        applyState(payload);
        return { ok: true };
      }
      if (res.status < 500) {
        return { ok: false, error: payload?.error || "Could not save expense." };
      }
    } catch {
      // Fall through to local offline cache below.
    }

    const nextExpenses = upsertExpenseList(expenses, item);
    saveOfflineState(nextExpenses, settings, (q) => ({
      ...q,
      upserts: [item, ...q.upserts.filter((u) => u.id !== item.id)],
      deletedIds: q.deletedIds.filter((d) => d !== item.id),
    }));
    return { ok: true };
  }

  async function persistSettings(
    nextSettings: ExpenseSettings,
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch("/api/expenses", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(nextSettings),
      });
      const payload = (await res.json().catch(() => null)) as {
        expenses?: Expense[];
        settings?: Partial<ExpenseSettings>;
        monthlyBudget?: number | null;
        ephemeralStorage?: boolean;
        error?: string;
      } | null;

      if (res.ok) {
        applyState(payload);
        return { ok: true };
      }
      if (res.status < 500) {
        return { ok: false, error: payload?.error || "Could not update salary settings." };
      }
    } catch {
      // Fall through to local offline cache below.
    }

    saveOfflineState(expenses, nextSettings, (q) => ({
      ...q,
      settingsPending: true,
    }));
    return { ok: true };
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;

    const cleanMerchant = merchant.trim();
    const parsedAmount = Number(amount.trim());
    if (!amount.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Enter an amount greater than 0.");
      return;
    }
    if (!cleanMerchant) {
      setError("Enter a merchant or expense note.");
      return;
    }
    if (!date) {
      setError("Select a date.");
      return;
    }

    const existing = editingId ? expenses.find((x) => x.id === editingId) : undefined;
    const record: Expense = {
      id:
        editingId ??
        globalThis.crypto?.randomUUID?.() ??
        `exp_${Date.now()}`,
      amount: Math.round(parsedAmount * 100) / 100,
      merchant: cleanMerchant.slice(0, 80),
      category,
      date,
      kind,
      source: existing?.source ?? "manual",
      note: existing?.note ?? null,
      refId: existing?.refId ?? null,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };

    setSaving(true);
    setError("");
    try {
      const result = await persistExpense(record);
      if (!result.ok) {
        setError(result.error || "Could not save expense.");
        return;
      }
      resetForm();
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (settingsSaving) return;

    const trimmedSalary = salaryDraft.trim();
    let nextSalary: number | null = null;
    if (trimmedSalary) {
      const n = Number(trimmedSalary);
      if (!Number.isFinite(n) || n <= 0) {
        setSettingsError("Monthly salary must be greater than 0.");
        return;
      }
      nextSalary = Math.round(n);
    }

    const trimmedBudget = budgetDraft.trim();
    let nextBudget: number | null = null;
    if (trimmedBudget) {
      const n = Number(trimmedBudget);
      if (!Number.isFinite(n) || n <= 0) {
        setSettingsError("Monthly budget must be greater than 0.");
        return;
      }
      nextBudget = Math.round(n);
    }

    const trimmedDigits = digitsDraft.trim();
    let nextDigits: string | null = null;
    if (trimmedDigits) {
      const normalized = normalizeAccountDigits(trimmedDigits);
      if (!normalized) {
        setSettingsError("Salary account digits must be 3 to 6 digits (e.g. 1234).");
        return;
      }
      nextDigits = normalized;
    }

    setSettingsSaving(true);
    setSettingsError("");
    try {
      const result = await persistSettings({
        monthlySalary: nextSalary,
        monthlyBudget: nextBudget,
        salaryAccountDigits: nextDigits,
        strictAccountFilter: strictDraft,
      });
      if (!result.ok) {
        setSettingsError(result.error || "Could not update salary settings.");
        return;
      }
      setSettingsOpen(false);
    } finally {
      setSettingsSaving(false);
    }
  }

  async function handleBalanceUpdate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (balanceSaving) return;

    const trimmed = balanceDraft.trim();
    const targetRaw = Number(trimmed);
    if (!trimmed || !Number.isFinite(targetRaw) || targetRaw < 0) {
      setBalanceError("Enter your current salary account balance (0 or more).");
      return;
    }
    const target = Math.round(targetRaw * 100) / 100;

    setBalanceSaving(true);
    setBalanceError("");
    try {
      if (summary.salaryRemaining === null) {
        const nextSalary = Math.round(target + summary.monthSpend);
        if (nextSalary <= 0) {
          setBalanceError("Enter a balance greater than 0 to start tracking.");
          return;
        }
        const res = await persistSettings({
          ...settings,
          monthlySalary: nextSalary,
        });
        if (!res.ok) {
          setBalanceError(res.error || "Could not update salary balance.");
          return;
        }
        setBalanceOpen(false);
        return;
      }

      const diff = Math.round((target - summary.salaryRemaining) * 100) / 100;
      if (Math.abs(diff) < 0.01) {
        setBalanceOpen(false);
        return;
      }

      const record: Expense = {
        id: globalThis.crypto?.randomUUID?.() ?? `exp_${Date.now()}`,
        amount: Math.abs(diff),
        merchant: balanceNote.trim().slice(0, 80) || "Manual balance sync",
        category: "Other",
        date: todayDateKey(now ?? new Date()),
        kind: diff < 0 ? "debit" : "credit",
        source: "manual",
        note: null,
        refId: null,
        createdAt: new Date().toISOString(),
      };
      const res = await persistExpense(record);
      if (!res.ok) {
        setBalanceError(res.error || "Could not apply balance update.");
        return;
      }
      setBalanceOpen(false);
    } finally {
      setBalanceSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (busyId) return;
    if (editingId === id) resetForm();
    setBusyId(id);
    try {
      const res = await fetch(`/api/expenses?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const payload = (await res.json().catch(() => null)) as {
        expenses?: Expense[];
        settings?: Partial<ExpenseSettings>;
        monthlyBudget?: number | null;
        ephemeralStorage?: boolean;
      } | null;
      if (res.ok) {
        applyState(payload);
        return;
      }
    } catch {
      // Fall through to local offline delete below.
    } finally {
      setBusyId(null);
    }

    const nextExpenses = expenses.filter((x) => x.id !== id);
    saveOfflineState(nextExpenses, settings, (q) => ({
      ...q,
      upserts: q.upserts.filter((u) => u.id !== id),
      deletedIds: q.deletedIds.includes(id) ? q.deletedIds : [...q.deletedIds, id],
    }));
  }

  async function handleSmsTest(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (smsSending) return;
    const text = smsDraft.trim();
    if (!text) {
      setSmsError("Paste an HDFC SMS, GPay alert, or e.g. '₹250 chai'.");
      return;
    }

    setSmsSending(true);
    setSmsError("");
    setSmsResult("");
    try {
      const res = await fetch("/api/expenses/ingest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const payload = (await res.json().catch(() => null)) as {
        added?: Expense[];
        skippedDuplicates?: number;
        skippedAccountMismatch?: number;
        expenses?: Expense[];
        settings?: Partial<ExpenseSettings>;
        monthlyBudget?: number | null;
        ephemeralStorage?: boolean;
        error?: string;
      } | null;

      if (res.ok) {
        applyState(payload);
        const count = payload?.added?.length ?? 0;
        const skippedDup = payload?.skippedDuplicates ?? 0;
        const skippedAcct = payload?.skippedAccountMismatch ?? 0;
        if (count > 0 && payload?.added?.[0]) {
          const first = payload.added[0];
          setSmsResult(
            `Logged ${first.merchant} · ${formatInr(first.amount)} (${first.category})`,
          );
          setSmsDraft("");
        } else if (skippedDup > 0) {
          setSmsResult("Skipped duplicate transaction.");
        } else if (skippedAcct > 0) {
          setSmsError(
            settings.salaryAccountDigits
              ? `Skipped: SMS did not match Salary A/C *${settings.salaryAccountDigits}.`
              : "Skipped: SMS did not match salary account filter.",
          );
        }
        return;
      }

      if (res.status < 500) {
        setSmsError(payload?.error || "Could not parse SMS text.");
        return;
      }
    } catch {
      // Fall through to client-side SMS parser fallback below.
    } finally {
      setSmsSending(false);
    }

    if (
      !matchesSalaryAccount(
        text,
        settings.salaryAccountDigits,
        settings.strictAccountFilter,
      )
    ) {
      setSmsError(
        settings.salaryAccountDigits
          ? `Skipped: SMS did not match Salary A/C *${settings.salaryAccountDigits}.`
          : "Skipped: SMS did not match salary account filter.",
      );
      return;
    }

    const parsed = parseExpenseText(text, { now: now ?? new Date() });
    if (!parsed) {
      setSmsError("Could not parse SMS text.");
      return;
    }

    const localRecord: Expense = {
      id: globalThis.crypto?.randomUUID?.() ?? `exp_${Date.now()}`,
      ...parsed,
      createdAt: new Date().toISOString(),
    };
    const nextExpenses = upsertExpenseList(expenses, localRecord);
    saveOfflineState(nextExpenses, settings, (q) => ({
      ...q,
      upserts: [localRecord, ...q.upserts],
    }));
    setSmsResult(
      `Saved locally: ${localRecord.merchant} · ${formatInr(localRecord.amount)} (${localRecord.category})`,
    );
    setSmsDraft("");
  }

  const activeNow = now ?? new Date();
  const summary = useMemo(
    () => summarizeExpenses(expenses, settings, activeNow),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expenses, settings, now],
  );

  const visibleExpenses = useMemo(
    () =>
      filterCat === "All"
        ? expenses
        : expenses.filter((exp) => exp.category === filterCat),
    [expenses, filterCat],
  );

  const ingestUrl = `${origin}/api/expenses/ingest`;

  async function copyIngestUrl() {
    try {
      await navigator.clipboard.writeText(ingestUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure.
    }
  }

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
            Expenses
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            {hydrated
              ? `${formatInr(summary.todaySpend)} today · ${formatInr(summary.monthSpend)} this month`
              : "Loading…"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            href="/invest"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950"
          >
            <Landmark className="size-3.5" />
            Invest
          </Link>

          <Link
            href="/event"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950"
          >
            <Timer className="size-3.5" />
            Special Event
          </Link>

          <button
            type="button"
            onClick={() => setAutoOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              autoOpen
                ? "border-zinc-950 bg-zinc-950 text-white"
                : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-950"
            }`}
          >
            <Smartphone className="size-3.5" />
            Auto SMS
          </button>
        </div>
      </header>

      {syncWarning ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-600"
        >
          <span>{syncWarning}</span>
          {offlinePending ? (
            <button
              type="button"
              onClick={() => void handleRetrySync()}
              disabled={syncing}
              className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:border-red-500 disabled:opacity-50"
            >
              <RefreshCw className={`size-3 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing…" : "Retry Sync"}
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Salary Account & Monthly Budget Summary */}
      {hydrated ? (
        <section
          aria-label="Salary account and monthly budget"
          className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-zinc-950">
                Salary Account
              </span>
              {settings.salaryAccountDigits ? (
                <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700">
                  A/C *{settings.salaryAccountDigits}
                </span>
              ) : null}
              {settings.salaryAccountDigits && settings.strictAccountFilter ? (
                <span className="rounded-md border border-zinc-200 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                  Strict SMS
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => openBalanceEditor(summary.salaryRemaining)}
                aria-label="Manually update salary account balance"
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950"
              >
                <Wallet className="size-3" />
                {balanceOpen ? "Close" : "Update Balance"}
              </button>

              <button
                type="button"
                onClick={openSettingsEditor}
                aria-label="Edit salary account and budget settings"
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950"
              >
                <Pencil className="size-3" />
                {settingsOpen ? "Close" : "Salary & Budget"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Today
              </span>
              <p className="mt-0.5 text-sm font-bold tabular-nums text-zinc-950">
                {formatInr(summary.todaySpend)}
              </p>
            </div>

            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Spent
              </span>
              <p className="mt-0.5 text-sm font-bold tabular-nums text-zinc-950">
                {formatInr(summary.monthSpend)}
              </p>
            </div>

            <div className="text-right">
              {summary.salaryRemaining !== null ? (
                <>
                  <span
                    className={`block text-[10px] font-semibold uppercase tracking-wider ${
                      summary.salaryNegative ? "text-red-600" : "text-zinc-500"
                    }`}
                  >
                    Salary Left
                  </span>
                  <p
                    className={`mt-0.5 text-sm font-bold tabular-nums ${
                      summary.salaryNegative ? "text-red-600" : "text-zinc-950"
                    }`}
                  >
                    {summary.salaryRemaining < 0
                      ? `-${formatInr(Math.abs(summary.salaryRemaining))}`
                      : formatInr(summary.salaryRemaining)}
                  </p>
                </>
              ) : (
                <>
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Salary
                  </span>
                  <p className="mt-0.5 text-sm font-bold tabular-nums text-zinc-400">
                    Not set
                  </p>
                </>
              )}
            </div>
          </div>

          {summary.salaryTotal !== null ? (
            <p className="text-[11px] text-zinc-500">
              Salary pool {formatInr(summary.salaryTotal)}
              {summary.monthCredits > 0
                ? ` · Credits ${formatInr(summary.monthCredits)}`
                : ""}
            </p>
          ) : null}

          {settings.monthlyBudget ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-zinc-600">
                  Monthly Budget: {formatInr(settings.monthlyBudget)}
                </span>
                <span className="tabular-nums text-zinc-500">{summary.percentUsed}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                <div
                  className={`h-full rounded-full transition-all ${
                    summary.overBudget ? "bg-red-600" : "bg-zinc-950"
                  }`}
                  style={{ width: `${summary.percentUsed}%` }}
                />
              </div>
              <p
                className={`text-[11px] font-medium ${
                  summary.overBudget ? "text-red-600" : "text-zinc-600"
                }`}
              >
                {summary.overBudget
                  ? `Over budget by ${formatInr(Math.abs(summary.remaining ?? 0))}`
                  : `${formatInr(summary.remaining ?? 0)} remaining`}
              </p>
            </div>
          ) : !settingsOpen && settings.monthlySalary === null ? (
            <button
              type="button"
              onClick={openSettingsEditor}
              className="text-xs font-semibold text-zinc-950 underline underline-offset-4"
            >
              Set monthly salary, account digits & budget
            </button>
          ) : null}

          {balanceOpen ? (
            <form
              onSubmit={(e) => void handleBalanceUpdate(e)}
              className="space-y-2.5 border-t border-zinc-100 pt-3"
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="actual-balance-input"
                    className="block text-[11px] font-medium text-zinc-600"
                  >
                    Actual Salary Account Balance (₹)
                  </label>
                  <input
                    id="actual-balance-input"
                    type="number"
                    step="any"
                    min={0}
                    value={balanceDraft}
                    onChange={(e) => {
                      setBalanceDraft(e.target.value);
                      if (balanceError) setBalanceError("");
                    }}
                    placeholder="e.g. 46000"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-950 outline-none focus:border-zinc-950"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="balance-note-input"
                    className="block text-[11px] font-medium text-zinc-600"
                  >
                    Note (optional)
                  </label>
                  <input
                    id="balance-note-input"
                    type="text"
                    value={balanceNote}
                    onChange={(e) => setBalanceNote(e.target.value)}
                    placeholder="e.g. ATM / missed SMS"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-950 outline-none focus:border-zinc-950"
                  />
                </div>
              </div>

              {balanceDraft.trim() && Number.isFinite(Number(balanceDraft.trim())) ? (
                <p className="text-[11px] text-zinc-500">
                  {(() => {
                    const target = Math.round(Number(balanceDraft.trim()) * 100) / 100;
                    if (summary.salaryRemaining === null) {
                      return `Will set Salary Left to ${formatInr(target)}.`;
                    }
                    const diff = Math.round((target - summary.salaryRemaining) * 100) / 100;
                    if (Math.abs(diff) < 0.01) return "Balance already matches.";
                    return diff < 0
                      ? `Will log ${formatInr(Math.abs(diff))} Spend adjustment to match ${formatInr(target)}.`
                      : `Will log ${formatInr(diff)} Credit adjustment to match ${formatInr(target)}.`;
                  })()}
                </p>
              ) : null}

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={balanceSaving}
                  className="rounded-xl bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white hover:opacity-85 disabled:opacity-50"
                >
                  {balanceSaving ? "Updating…" : "Apply Balance"}
                </button>
                <button
                  type="button"
                  onClick={() => setBalanceOpen(false)}
                  className="rounded-xl border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-600 hover:border-zinc-400"
                >
                  Cancel
                </button>
              </div>
              {balanceError ? (
                <p role="alert" className="text-xs font-medium text-red-600">
                  {balanceError}
                </p>
              ) : null}
            </form>
          ) : null}

          {settingsOpen ? (
            <form
              onSubmit={(e) => void handleSaveSettings(e)}
              className="space-y-2.5 border-t border-zinc-100 pt-3"
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="space-y-1">
                  <label
                    htmlFor="salary-amount-input"
                    className="block text-[11px] font-medium text-zinc-600"
                  >
                    Monthly Salary (₹)
                  </label>
                  <input
                    id="salary-amount-input"
                    type="number"
                    min={1}
                    value={salaryDraft}
                    onChange={(e) => {
                      setSalaryDraft(e.target.value);
                      if (settingsError) setSettingsError("");
                    }}
                    placeholder="e.g. 50000"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-950 outline-none focus:border-zinc-950"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="budget-amount-input"
                    className="block text-[11px] font-medium text-zinc-600"
                  >
                    Monthly Budget (₹)
                  </label>
                  <input
                    id="budget-amount-input"
                    type="number"
                    min={1}
                    value={budgetDraft}
                    onChange={(e) => {
                      setBudgetDraft(e.target.value);
                      if (settingsError) setSettingsError("");
                    }}
                    placeholder="e.g. 15000"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-950 outline-none focus:border-zinc-950"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="salary-digits-input"
                    className="block text-[11px] font-medium text-zinc-600"
                  >
                    Salary A/C Last Digits
                  </label>
                  <input
                    id="salary-digits-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={digitsDraft}
                    onChange={(e) => {
                      setDigitsDraft(e.target.value.replace(/\D+/g, "").slice(0, 6));
                      if (settingsError) setSettingsError("");
                    }}
                    placeholder="e.g. 1234"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-950 outline-none focus:border-zinc-950"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[11px] text-zinc-600">
                <input
                  type="checkbox"
                  checked={strictDraft}
                  onChange={(e) => setStrictDraft(e.target.checked)}
                  className="size-3.5 rounded border-zinc-300 accent-zinc-950"
                />
                Strict SMS filter (require A/C digits in every SMS; skips digitless GPay alerts)
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={settingsSaving}
                  className="rounded-xl bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white hover:opacity-85 disabled:opacity-50"
                >
                  {settingsSaving ? "Saving…" : "Save"}
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="rounded-xl border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-600 hover:border-zinc-400"
                >
                  Cancel
                </button>
              </div>
              {settingsError ? (
                <p role="alert" className="text-xs font-medium text-red-600">
                  {settingsError}
                </p>
              ) : null}
            </form>
          ) : null}
        </section>
      ) : null}

      {/* Automate SMS / UPI Webhook Setup + Quick Test */}
      {autoOpen ? (
        <section className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950">
              Auto-Log Phone SMS / UPI (Automate)
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-zinc-600">
              Forward HDFC SMS alerts or GPay notifications directly from your phone via{" "}
              <strong className="text-zinc-950">POST</strong> to this webhook:
            </p>
            <p className="mt-1 text-[11px] font-medium text-zinc-700">
              {settings.salaryAccountDigits
                ? `Active SMS filter: A/C *${settings.salaryAccountDigits}${
                    settings.strictAccountFilter
                      ? " (strict — digitless alerts skipped)"
                      : " (other accounts ignored)"
                  }.`
                : "No Salary A/C filter set — logs all parsed bank/UPI alerts."}
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2">
            <code className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-900">
              {ingestUrl}
            </code>
            <button
              type="button"
              onClick={() => void copyIngestUrl()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-950 px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
              {copied ? "Copied" : "Copy URL"}
            </button>
          </div>

          <ol className="list-decimal space-y-1 pl-4 text-xs text-zinc-600">
            <li>
              <strong className="text-zinc-950">SMS received</strong> or{" "}
              <strong className="text-zinc-950">Notification posted</strong> (GPay / HDFC) → save
              text as <code>smsText</code>
            </li>
            <li>
              <strong className="text-zinc-950">HTTP request</strong>: Method <code>POST</code>,
              Content-Type <code>application/json</code>, Body:{" "}
              <code>{`{"text": smsText}`}</code>
            </li>
          </ol>

          <form
            onSubmit={(e) => void handleSmsTest(e)}
            className="space-y-2 border-t border-zinc-200 pt-3"
          >
            <label htmlFor="sms-test-input" className="block text-xs font-medium text-zinc-700">
              Quick Paste / Test SMS
            </label>
            <div className="flex items-center gap-2">
              <input
                id="sms-test-input"
                type="text"
                value={smsDraft}
                onChange={(e) => {
                  setSmsDraft(e.target.value);
                  if (smsError) setSmsError("");
                }}
                placeholder="e.g. Rs.450 debited from HDFC to VPA swiggy@icici"
                className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 outline-none placeholder:text-zinc-400 focus:border-zinc-950"
              />
              <button
                type="submit"
                disabled={smsSending}
                className="shrink-0 rounded-xl bg-zinc-950 px-3 py-2 text-xs font-semibold text-white hover:opacity-85 disabled:opacity-50"
              >
                {smsSending ? "Parsing…" : "Log SMS"}
              </button>
            </div>
            {smsError ? (
              <p role="alert" className="text-xs font-medium text-red-600">
                {smsError}
              </p>
            ) : null}
            {smsResult ? (
              <p className="text-xs font-medium text-zinc-800">{smsResult}</p>
            ) : null}
          </form>
        </section>
      ) : null}

      {/* Manual Expense Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5"
      >
        <div className="space-y-1.5">
          <label htmlFor="exp-merchant" className="text-xs font-medium text-zinc-600">
            Merchant / Note
          </label>
          <input
            id="exp-merchant"
            type="text"
            value={merchant}
            onChange={(e) => handleMerchantChange(e.target.value)}
            placeholder="e.g. Swiggy lunch, Metro, Rent"
            className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 outline-none placeholder:text-zinc-400 focus:border-zinc-950"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1.5">
            <label htmlFor="exp-amount" className="block text-xs font-medium text-zinc-600">
              Amount (₹)
            </label>
            <input
              id="exp-amount"
              type="number"
              step="any"
              min={0.01}
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g. 450"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 outline-none placeholder:text-zinc-400 focus:border-zinc-950"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="exp-date" className="block text-xs font-medium text-zinc-600">
              Date
            </label>
            <input
              id="exp-date"
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                if (error) setError("");
              }}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 outline-none focus:border-zinc-950"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1.5">
            <label htmlFor="exp-category" className="block text-xs font-medium text-zinc-600">
              Category
            </label>
            <select
              id="exp-category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as ExpenseCategory);
                setCategoryTouched(true);
              }}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 outline-none focus:border-zinc-950"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-zinc-600">Type</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setKind("debit")}
                className={`rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                  kind === "debit"
                    ? "border-zinc-950 bg-zinc-950 text-white"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400"
                }`}
              >
                Spend
              </button>
              <button
                type="button"
                onClick={() => setKind("credit")}
                className={`rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                  kind === "credit"
                    ? "border-zinc-950 bg-zinc-950 text-white"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400"
                }`}
              >
                Credit
              </button>
            </div>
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
                Add Expense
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

      {/* Category Filter Pills (This Month) */}
      {hydrated && summary.byCategory.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterCat("All")}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              filterCat === "All"
                ? "border-zinc-950 bg-zinc-950 text-white"
                : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400"
            }`}
          >
            All ({expenses.length})
          </button>
          {summary.byCategory.map((row) => (
            <button
              key={row.category}
              type="button"
              onClick={() =>
                setFilterCat((cur) => (cur === row.category ? "All" : row.category))
              }
              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                filterCat === row.category
                  ? "border-zinc-950 bg-zinc-950 text-white"
                  : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400"
              }`}
            >
              {row.category} · {formatInr(row.total)}
            </button>
          ))}
        </div>
      ) : null}

      {/* Expenses List */}
      {hydrated ? (
        <section className="space-y-2">
          <h2 className="px-1 text-[11px] font-bold uppercase tracking-widest text-zinc-500">
            Transactions ({visibleExpenses.length})
          </h2>
          {visibleExpenses.length > 0 ? (
            <ul className="space-y-2">
              {visibleExpenses.map((exp) => (
                <li
                  key={exp.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white px-3.5 py-3 sm:px-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-zinc-950">
                        {exp.merchant}
                      </p>
                      <span
                        className={`shrink-0 text-sm font-bold tabular-nums ${
                          exp.kind === "credit" ? "text-zinc-600" : "text-zinc-950"
                        }`}
                      >
                        {exp.kind === "credit" ? "+" : ""}
                        {formatInr(exp.amount)}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                      <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2 py-0.5 font-medium text-zinc-700">
                        {exp.category}
                      </span>
                      <span>{formatShortDate(exp.date)}</span>
                      {exp.source !== "manual" ? (
                        <span className="rounded-full border border-zinc-300 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-700">
                          {exp.source}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => startEdit(exp)}
                      aria-label={`Edit "${exp.merchant}"`}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-950"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === exp.id}
                      onClick={() => void handleDelete(exp.id)}
                      aria-label={`Delete "${exp.merchant}"`}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-red-600 disabled:opacity-50"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-10 text-center text-xs text-zinc-500">
              <Receipt className="mx-auto mb-2 size-5 text-zinc-400" />
              No expenses logged yet. Add one above or connect Auto SMS.
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
