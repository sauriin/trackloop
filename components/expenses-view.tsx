"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  IndianRupee,
  RefreshCw,
  Smartphone,
  Trash2,
  Webhook,
  X,
} from "lucide-react";
import { useExpenses } from "@/components/expense-provider";
import { ProgressRing } from "@/components/progress-ring";
import { SmartCapture } from "@/components/smart-capture";
import { useToast } from "@/components/toast-provider";
import { formatInr } from "@/lib/expense-parser";
import { dateKey, formatDateKey } from "@/lib/fitness";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_DOT,
  type Expense,
  type ExpenseCategory,
} from "@/lib/types";

type ConnectTab = "gmail" | "android" | "ios";

export function ExpensesView() {
  const {
    expenses,
    monthlyBudget,
    setMonthlyBudget,
    keyConfigured,
    patchExpense,
    deleteExpense,
    restoreExpense,
    syncNow,
    hydrated,
    storageError,
    clearStorageError,
  } = useExpenses();
  const { showToast } = useToast();

  const [catFilter, setCatFilter] = useState<ExpenseCategory | "all">("all");
  const [showConnect, setShowConnect] = useState(false);
  const [connectTab, setConnectTab] = useState<ConnectTab>("gmail");
  const [copied, setCopied] = useState(false);
  const [testingIngest, setTestingIngest] = useState(false);
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState("");
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [todayKey, setTodayKey] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    setTodayKey(dateKey());
  }, []);

  useEffect(() => {
    if (hydrated && expenses.length === 0) {
      setShowConnect(true);
    }
  }, [hydrated, expenses.length]);

  const monthPrefix = todayKey ? todayKey.slice(0, 7) : "";

  const monthExpenses = useMemo(
    () =>
      monthPrefix
        ? expenses.filter((item) => item.date.startsWith(monthPrefix))
        : expenses,
    [expenses, monthPrefix],
  );

  const monthSpend = useMemo(
    () =>
      monthExpenses
        .filter((item) => item.kind === "debit")
        .reduce((sum, item) => sum + item.amount, 0),
    [monthExpenses],
  );

  const monthCredits = useMemo(
    () =>
      monthExpenses
        .filter((item) => item.kind === "credit")
        .reduce((sum, item) => sum + item.amount, 0),
    [monthExpenses],
  );

  const todaySpend = useMemo(
    () =>
      todayKey
        ? expenses
            .filter((item) => item.date === todayKey && item.kind === "debit")
            .reduce((sum, item) => sum + item.amount, 0)
        : 0,
    [expenses, todayKey],
  );

  const budgetPct = Math.min(
    100,
    Math.round((monthSpend / Math.max(1, monthlyBudget)) * 100),
  );

  const byCategory = useMemo(() => {
    const totals = new Map<ExpenseCategory, number>();
    for (const item of monthExpenses) {
      if (item.kind !== "debit") continue;
      totals.set(item.category, (totals.get(item.category) ?? 0) + item.amount);
    }
    return Array.from(totals.entries())
      .map(([category, total]) => ({ category, total }))
      .sort((a, b) => b.total - a.total);
  }, [monthExpenses]);

  const visibleExpenses = useMemo(
    () =>
      catFilter === "all"
        ? expenses
        : expenses.filter((item) => item.category === catFilter),
    [expenses, catFilter],
  );

  const ingestUrl = `${origin}/api/expenses/ingest`;

  const appsScriptSnippet = `function syncHdfcAlertsToDaily() {
  var ENDPOINT = "${ingestUrl}";
  var INGEST_KEY = ""; // Optional: set EXPENSE_INGEST_KEY if configured
  var label = GmailApp.getUserLabelByName("DailySynced") || GmailApp.createLabel("DailySynced");
  var threads = GmailApp.search('in:anywhere (from:hdfcbank OR "HDFC Bank" OR "Google Pay") (debited OR spent OR paid OR credited) -label:DailySynced', 0, 20);
  var items = [];

  threads.forEach(function(thread) {
    thread.getMessages().forEach(function(msg) {
      items.push({
        subject: msg.getSubject(),
        body: msg.getPlainBody().slice(0, 600),
        refId: "gmail-" + msg.getId()
      });
    });
  });

  if (items.length === 0) return;

  var headers = { "Content-Type": "application/json" };
  if (INGEST_KEY) headers["x-ingest-key"] = INGEST_KEY;

  var res = UrlFetchApp.fetch(ENDPOINT, {
    method: "post",
    headers: headers,
    payload: JSON.stringify({ items: items }),
    muteHttpExceptions: true
  });

  if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
    threads.forEach(function(t) { t.addLabel(label); });
  }
}`;

  async function copyText(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast("Copy failed — select text manually");
    }
  }

  async function runTestHdfcIngest() {
    setTestingIngest(true);
    try {
      const ref = `${Date.now()}`.slice(-12);
      const sampleSms = `Rs.349.00 has been debited from HDFC Bank account **1234 to VPA swiggy@icici on ${todayKey || dateKey()}. Your UPI Ref No is ${ref}.`;
      const res = await fetch("/api/expenses/ingest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: sampleSms }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(err.error ?? "Ingest test failed");
        return;
      }
      await syncNow();
    } finally {
      setTestingIngest(false);
    }
  }

  function commitBudget() {
    setEditingBudget(false);
    const val = Number(budgetDraft);
    if (Number.isFinite(val) && val > 0) {
      setMonthlyBudget(val);
      showToast(`Monthly budget set to ${formatInr(val)}`);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      {/* Header Card */}
      <header className="rounded-2xl border border-emerald-400/25 bg-gradient-to-br from-emerald-500/15 via-panel/85 to-teal-500/10 p-4 backdrop-blur-xl sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <ProgressRing
              percent={budgetPct}
              size={56}
              stroke={5}
              fromColor={budgetPct > 90 ? "#fb7185" : "#34d399"}
              toColor={budgetPct > 90 ? "#f59e0b" : "#2dd4bf"}
              label={`${budgetPct}%`}
            />
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                <IndianRupee className="size-3.5" /> Expenses (INR)
              </p>
              <h1 className="mt-0.5 text-xl font-bold tracking-tight text-white sm:text-2xl">
                {hydrated ? formatInr(monthSpend) : "…"}{" "}
                <span className="text-sm font-normal text-muted">this month</span>
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
                <span>Today: {formatInr(todaySpend)}</span>
                <span>·</span>
                {editingBudget ? (
                  <input
                    type="number"
                    min="100"
                    autoFocus
                    value={budgetDraft}
                    onChange={(event) => setBudgetDraft(event.target.value)}
                    onBlur={commitBudget}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") commitBudget();
                      if (event.key === "Escape") setEditingBudget(false);
                    }}
                    className="w-24 rounded border border-emerald-400 bg-canvas px-1.5 py-0.5 text-xs text-white outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setBudgetDraft(String(monthlyBudget));
                      setEditingBudget(true);
                    }}
                    className="hover:text-white"
                  >
                    Budget: {formatInr(monthlyBudget)}
                  </button>
                )}
                {monthCredits > 0 ? (
                  <>
                    <span>·</span>
                    <span className="text-emerald-300">
                      +{formatInr(monthCredits)} inflow
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <button
              type="button"
              onClick={() => setShowConnect((open) => !open)}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:flex-none ${
                showConnect
                  ? "brand-soft text-white"
                  : "border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
              }`}
            >
              <Webhook className="size-3.5" />
              {showConnect ? "Hide auto-connect" : "Connect HDFC / GPay"}
            </button>
            <button
              type="button"
              onClick={() => void syncNow()}
              title="Check for incoming HDFC / GPay transactions"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.12]"
            >
              <RefreshCw className="size-3.5" /> Sync
            </button>
          </div>
        </div>
      </header>

      {/* Auto-Connect Setup Panel */}
      {showConnect ? (
        <section className="animate-float-in space-y-4 rounded-2xl border border-white/[0.09] bg-panel/90 p-4 backdrop-blur-xl sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <Smartphone className="size-4 text-emerald-300" />
                Zero-typing HDFC Bank &amp; Google Pay auto-capture
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                HDFC Bank and GPay do not offer direct personal API logins, so connect your{" "}
                <strong className="text-slate-200">HDFC email alerts (Gmail)</strong> or{" "}
                <strong className="text-slate-200">phone SMS/GPay notifications</strong> to{" "}
                <code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                  {ingestUrl}
                </code>
                . Every payment lands here automatically without opening the app.
              </p>
            </div>

            <button
              type="button"
              disabled={testingIngest}
              onClick={() => void runTestHdfcIngest()}
              className="brand-gradient shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold text-canvas transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {testingIngest ? "Sending…" : "Test HDFC auto-ingest"}
            </button>
          </div>

          {!keyConfigured ? (
            <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              Tip: On a public Vercel deployment, set{" "}
              <code className="font-mono">EXPENSE_INGEST_KEY</code> in environment variables so
              only your scripts/phone can push to this webhook.
            </p>
          ) : null}

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "gmail", label: "Gmail (HDFC Email Alerts)" },
                { id: "android", label: "Android (HDFC SMS & GPay)" },
                { id: "ios", label: "iPhone (Shortcuts)" },
              ] as { id: ConnectTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setConnectTab(tab.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-all ${
                  connectTab === tab.id
                    ? "brand-soft text-white"
                    : "border-white/10 bg-canvas/50 text-muted hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {connectTab === "gmail" ? (
            <div className="space-y-2.5 text-xs text-muted">
              <p>
                1. Deploy this app (e.g. Vercel) so your endpoint is reachable online, then open{" "}
                <strong className="text-slate-200">script.google.com</strong> → New Project.
                <br />
                2. Paste the script below, save, and add a{" "}
                <strong className="text-slate-200">Time-driven trigger (every 5 minutes)</strong>:
              </p>
              <div className="relative">
                <pre className="max-h-52 overflow-auto rounded-xl border border-white/10 bg-canvas p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                  {appsScriptSnippet}
                </pre>
                <button
                  type="button"
                  onClick={() => void copyText(appsScriptSnippet)}
                  className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg border border-white/15 bg-panel px-2.5 py-1 text-[11px] font-medium text-white hover:bg-panel-2"
                >
                  {copied ? <Check className="size-3 text-emerald-300" /> : <Copy className="size-3" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          ) : connectTab === "android" ? (
            <div className="space-y-2 rounded-xl border border-white/10 bg-canvas/60 p-3.5 text-xs leading-relaxed text-muted">
              <p className="font-semibold text-white">
                Android (MacroDroid / Tasker / SMS Forwarder — free, zero-touch):
              </p>
              <ol className="list-inside list-decimal space-y-1">
                <li>
                  Trigger: <strong className="text-slate-200">SMS Received</strong> (Sender contains{" "}
                  <code className="font-mono text-emerald-300">HDFC</code>) OR{" "}
                  <strong className="text-slate-200">Notification Received</strong> from{" "}
                  <code className="font-mono text-emerald-300">Google Pay</code>.
                </li>
                <li>
                  Action: <strong className="text-slate-200">HTTP Request (POST)</strong> to{" "}
                  <code className="font-mono text-emerald-300">{ingestUrl}</code>
                </li>
                <li>
                  Content Type: <code className="font-mono">text/plain</code> (recommended for
                  multi-line SMS) or <code className="font-mono">application/json</code>
                </li>
                <li>
                  Body:{" "}
                  <code className="font-mono text-slate-200">
                    [sms_message] [not_title] [notification]
                  </code>
                </li>
              </ol>
            </div>
          ) : (
            <div className="space-y-2 rounded-xl border border-white/10 bg-canvas/60 p-3.5 text-xs leading-relaxed text-muted">
              <p className="font-semibold text-white">
                iPhone (Apple Shortcuts Personal Automation):
              </p>
              <ol className="list-inside list-decimal space-y-1">
                <li>
                  Open <strong className="text-slate-200">Shortcuts → Automation → +</strong> →
                  choose <strong className="text-slate-200">Message</strong> (Message Contains{" "}
                  <code className="font-mono text-emerald-300">HDFC</code> or{" "}
                  <code className="font-mono text-emerald-300">debited</code>) → set to{" "}
                  <strong className="text-slate-200">Run Immediately</strong>.
                </li>
                <li>
                  Add action <strong className="text-slate-200">Get Contents of URL</strong>:{" "}
                  <code className="font-mono text-emerald-300">{ingestUrl}</code>
                </li>
                <li>
                  Method: <strong className="text-slate-200">POST</strong>, Request Body:{" "}
                  <strong className="text-slate-200">JSON</strong> → key{" "}
                  <code className="font-mono">text</code> ={" "}
                  <code className="font-mono">Shortcut Input</code>.
                </li>
              </ol>
            </div>
          )}
        </section>
      ) : null}

      <SmartCapture
        mode="expenses"
        placeholder='Paste HDFC/GPay SMS or type quickly… "₹450 swiggy", "180 uber", "Rs.1,299 debited from HDFC"'
      />

      {storageError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300"
        >
          <span>{storageError}</span>
          <button
            type="button"
            onClick={clearStorageError}
            aria-label="Dismiss storage error"
            className="rounded p-1 text-rose-300 hover:bg-rose-500/20"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      {/* Category Breakdown */}
      {byCategory.length > 0 ? (
        <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-panel/75 p-4 backdrop-blur-md">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            This month by category
          </h2>
          <div className="space-y-2.5">
            {byCategory.map((item) => {
              const pct = Math.round((item.total / Math.max(1, monthSpend)) * 100);
              return (
                <div key={item.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-slate-100">
                      <span
                        className={`size-2 rounded-full ${EXPENSE_CATEGORY_DOT[item.category]}`}
                      />
                      {item.category}
                    </span>
                    <span className="tabular-nums text-slate-200">
                      {formatInr(item.total)}{" "}
                      <span className="text-muted">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full ${EXPENSE_CATEGORY_DOT[item.category]}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Category Filter + Ledger */}
      <section className="space-y-3">
        <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
          <button
            type="button"
            onClick={() => setCatFilter("all")}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium ${
              catFilter === "all"
                ? "brand-soft text-white"
                : "border-white/10 bg-panel/60 text-muted hover:text-white"
            }`}
          >
            All ({expenses.length})
          </button>
          {EXPENSE_CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setCatFilter(category)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                catFilter === category
                  ? "brand-soft text-white"
                  : "border-white/10 bg-panel/60 text-muted hover:text-white"
              }`}
            >
              <span className={`size-1.5 rounded-full ${EXPENSE_CATEGORY_DOT[category]}`} />
              {category}
            </button>
          ))}
        </div>

        {visibleExpenses.length > 0 ? (
          <ul className="space-y-2">
            {visibleExpenses.map((expense) => (
              <ExpenseRow
                key={expense.id}
                expense={expense}
                onPatch={patchExpense}
                onDelete={() => {
                  const snap = expense;
                  deleteExpense(expense.id);
                  showToast(
                    `Deleted ${formatInr(snap.amount)} · ${snap.merchant}`,
                    () => restoreExpense(snap),
                  );
                }}
              />
            ))}
          </ul>
        ) : hydrated ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-panel/40 px-4 py-10 text-center">
            <IndianRupee className="mx-auto size-7 text-emerald-300" />
            <p className="mt-3 text-sm font-semibold text-white">No expenses logged yet</p>
            <p className="mt-1 text-xs text-muted">
              Click &ldquo;Test HDFC auto-ingest&rdquo; above or type e.g. &ldquo;₹450 swiggy&rdquo;.
            </p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function ExpenseRow({
  expense,
  onPatch,
  onDelete,
}: {
  expense: Expense;
  onPatch: (
    id: string,
    patch: Partial<Pick<Expense, "merchant" | "category">>,
  ) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(expense.merchant);

  function commit() {
    setEditing(false);
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(expense.merchant);
      return;
    }
    if (trimmed !== expense.merchant) {
      onPatch(expense.id, { merchant: trimmed });
    }
  }

  return (
    <li className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-panel/80 px-3.5 py-3 backdrop-blur-md sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span
          className={`grid size-9 shrink-0 place-items-center rounded-xl ${
            expense.kind === "credit"
              ? "bg-emerald-500/20 text-emerald-300"
              : "bg-rose-500/15 text-rose-300"
          }`}
        >
          {expense.kind === "credit" ? (
            <ArrowDownLeft className="size-4" />
          ) : (
            <ArrowUpRight className="size-4" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          {editing ? (
            <input
              value={draft}
              autoFocus
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === "Enter") commit();
                if (event.key === "Escape") {
                  setDraft(expense.merchant);
                  setEditing(false);
                }
              }}
              className="w-full rounded-lg border border-emerald-400 bg-canvas px-2 py-0.5 text-sm font-medium text-white outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraft(expense.merchant);
                setEditing(true);
              }}
              className="block w-full truncate text-left text-sm font-semibold text-white hover:text-emerald-200"
            >
              {expense.merchant}
            </button>
          )}

          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <span>{formatDateKey(expense.date)}</span>
            <label className="inline-flex items-center gap-1 rounded-full bg-canvas/70 px-2 py-0.5 text-[11px] text-slate-200">
              <span
                className={`size-1.5 rounded-full ${EXPENSE_CATEGORY_DOT[expense.category]}`}
              />
              <select
                value={expense.category}
                onChange={(event) =>
                  onPatch(expense.id, { category: event.target.value as ExpenseCategory })
                }
                aria-label={`Category for "${expense.merchant}"`}
                className="cursor-pointer bg-transparent text-[11px] outline-none"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat} className="bg-panel text-slate-100">
                    {cat}
                  </option>
                ))}
              </select>
            </label>
            {expense.source !== "manual" ? (
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-200">
                {expense.source}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <span
          className={`text-sm font-bold tabular-nums ${
            expense.kind === "credit" ? "text-emerald-300" : "text-white"
          }`}
        >
          {expense.kind === "credit" ? "+" : "-"}
          {formatInr(expense.amount)}
        </span>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete expense "${expense.merchant}"`}
          className="rounded-lg p-1.5 text-muted transition-colors hover:bg-rose-500/15 hover:text-rose-300"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
    </li>
  );
}
