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
import { useToast } from "@/components/toast-provider";
import { touchActivity } from "@/lib/activity";
import { db } from "@/lib/db";
import { formatInr } from "@/lib/expense-parser";
import type { Expense, ExpenseDraft } from "@/lib/types";

const BUDGET_STORAGE_KEY = "daily.budget.inr.v1";
const DEFAULT_BUDGET_INR = 25_000;

type ExpensePatch = Partial<
  Pick<Expense, "amount" | "merchant" | "category" | "date" | "kind" | "note">
>;

type ExpenseContextValue = {
  expenses: Expense[];
  monthlyBudget: number;
  setMonthlyBudget: (amount: number) => void;
  keyConfigured: boolean;
  addExpense: (draft: ExpenseDraft) => Expense;
  patchExpense: (id: string, patch: ExpensePatch) => void;
  deleteExpense: (id: string) => void;
  restoreExpense: (expense: Expense) => void;
  replaceExpenses: (next: Expense[]) => Promise<void>;
  syncNow: () => Promise<number>;
  hydrated: boolean;
  storageError: string;
  clearStorageError: () => void;
};

const ExpenseContext = createContext<ExpenseContextValue | null>(null);

function newId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function sortExpenses(items: Expense[]) {
  return [...items].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );
}

export function ExpenseProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [monthlyBudget, setMonthlyBudgetState] = useState<number>(DEFAULT_BUDGET_INR);
  const [keyConfigured, setKeyConfigured] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState("");

  const expensesRef = useRef<Expense[]>(expenses);
  const syncingRef = useRef(false);

  const reportWriteError = useCallback((error: unknown) => {
    console.warn("Could not save expense", error);
    setStorageError("Could not save expense changes to browser storage.");
  }, []);

  const clearStorageError = useCallback(() => {
    setStorageError("");
  }, []);

  const syncNow = useCallback(async () => {
    if (syncingRef.current) return 0;
    syncingRef.current = true;
    try {
      const response = await fetch("/api/expenses", { cache: "no-store" });
      if (!response.ok) return 0;
      const payload = (await response.json()) as {
        expenses?: Expense[];
        keyConfigured?: boolean;
      };
      if (typeof payload.keyConfigured === "boolean") {
        setKeyConfigured(payload.keyConfigured);
      }

      const incoming = Array.isArray(payload.expenses) ? payload.expenses : [];
      if (incoming.length === 0) return 0;

      const existingIds = new Set(expensesRef.current.map((e) => e.id));
      const existingRefs = new Set(
        expensesRef.current.map((e) => e.refId).filter((r): r is string => Boolean(r)),
      );

      const toAdd: Expense[] = [];
      const ackIds: string[] = [];

      for (const item of incoming) {
        ackIds.push(item.id);
        if (existingIds.has(item.id)) continue;
        if (item.refId && existingRefs.has(item.refId)) continue;
        toAdd.push(item);
        existingIds.add(item.id);
        if (item.refId) existingRefs.add(item.refId);
      }

      if (toAdd.length > 0) {
        await db.expenses.bulkPut(toAdd).catch(reportWriteError);
        expensesRef.current = sortExpenses([...toAdd, ...expensesRef.current]);
        setExpenses(expensesRef.current);
        touchActivity();

        if (toAdd.length === 1) {
          const single = toAdd[0];
          showToast(
            `Auto-synced ${single.source.toUpperCase()}: ${formatInr(single.amount)} at ${single.merchant}`,
          );
        } else {
          showToast(`Auto-synced ${toAdd.length} HDFC / GPay transactions`);
        }
      }

      if (ackIds.length > 0) {
        void fetch("/api/expenses", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ids: ackIds }),
        }).catch(() => undefined);
      }

      return toAdd.length;
    } catch {
      return 0;
    } finally {
      syncingRef.current = false;
    }
  }, [reportWriteError, showToast]);

  useEffect(() => {
    let active = true;

    try {
      const savedBudget = Number(window.localStorage.getItem(BUDGET_STORAGE_KEY));
      if (Number.isFinite(savedBudget) && savedBudget > 0) {
        setMonthlyBudgetState(savedBudget);
      }
    } catch {
      // Ignore storage read issues.
    }

    async function load() {
      try {
        const stored = await db.expenses.toArray();
        if (!active) return;
        expensesRef.current = sortExpenses(stored);
        setExpenses(expensesRef.current);
      } catch (error) {
        console.warn("Could not open expense database", error);
        if (active) setStorageError("Could not open browser expense storage.");
      } finally {
        if (active) {
          setHydrated(true);
          void syncNow();
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [syncNow]);

  // Poll for background HDFC/GPay webhook ingests on focus and every 20s.
  useEffect(() => {
    if (!hydrated) return;
    const interval = window.setInterval(() => {
      void syncNow();
    }, 20_000);
    const onFocus = () => void syncNow();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [hydrated, syncNow]);

  const setMonthlyBudget = useCallback((amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const rounded = Math.round(amount);
    setMonthlyBudgetState(rounded);
    try {
      window.localStorage.setItem(BUDGET_STORAGE_KEY, String(rounded));
    } catch {
      // Ignore storage write issues.
    }
  }, []);

  const addExpense = useCallback(
    (draft: ExpenseDraft) => {
      const now = new Date().toISOString();
      const expense: Expense = {
        id: newId(),
        amount: Math.round(draft.amount * 100) / 100,
        merchant: draft.merchant.trim() || "Expense",
        category: draft.category,
        date: draft.date,
        source: draft.source ?? "manual",
        kind: draft.kind ?? "debit",
        note: draft.note?.trim() ?? "",
        refId: draft.refId,
        createdAt: now,
        updatedAt: now,
      };
      expensesRef.current = sortExpenses([expense, ...expensesRef.current]);
      setExpenses(expensesRef.current);
      touchActivity(now);
      void db.expenses.add(expense).catch(reportWriteError);
      return expense;
    },
    [reportWriteError],
  );

  const patchExpense = useCallback(
    (id: string, patch: ExpensePatch) => {
      const existing = expensesRef.current.find((item) => item.id === id);
      if (!existing) return;

      const now = new Date().toISOString();
      const updated: Expense = {
        ...existing,
        ...patch,
        merchant:
          patch.merchant !== undefined
            ? patch.merchant.trim() || existing.merchant
            : existing.merchant,
        amount:
          patch.amount !== undefined && Number.isFinite(patch.amount) && patch.amount > 0
            ? Math.round(patch.amount * 100) / 100
            : existing.amount,
        updatedAt: now,
      };

      expensesRef.current = sortExpenses(
        expensesRef.current.map((item) => (item.id === id ? updated : item)),
      );
      setExpenses(expensesRef.current);
      touchActivity(now);
      void db.expenses.put(updated).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const deleteExpense = useCallback(
    (id: string) => {
      expensesRef.current = expensesRef.current.filter((item) => item.id !== id);
      setExpenses(expensesRef.current);
      void db.expenses.delete(id).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const restoreExpense = useCallback(
    (expense: Expense) => {
      const without = expensesRef.current.filter((item) => item.id !== expense.id);
      expensesRef.current = sortExpenses([expense, ...without]);
      setExpenses(expensesRef.current);
      void db.expenses.put(expense).catch(reportWriteError);
    },
    [reportWriteError],
  );

  const replaceExpenses = useCallback(async (next: Expense[]) => {
    await db.expenses.clear();
    if (next.length > 0) await db.expenses.bulkAdd(next);
    expensesRef.current = sortExpenses(next);
    setExpenses(expensesRef.current);
  }, []);

  const value = useMemo<ExpenseContextValue>(
    () => ({
      expenses,
      monthlyBudget,
      setMonthlyBudget,
      keyConfigured,
      addExpense,
      patchExpense,
      deleteExpense,
      restoreExpense,
      replaceExpenses,
      syncNow,
      hydrated,
      storageError,
      clearStorageError,
    }),
    [
      expenses,
      monthlyBudget,
      setMonthlyBudget,
      keyConfigured,
      addExpense,
      patchExpense,
      deleteExpense,
      restoreExpense,
      replaceExpenses,
      syncNow,
      hydrated,
      storageError,
      clearStorageError,
    ],
  );

  return <ExpenseContext.Provider value={value}>{children}</ExpenseContext.Provider>;
}

export function useExpenses() {
  const ctx = useContext(ExpenseContext);
  if (!ctx) throw new Error("useExpenses must be used inside <ExpenseProvider>");
  return ctx;
}
