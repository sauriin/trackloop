import { NextResponse } from "next/server";
import {
  EXPENSE_CATEGORIES,
  inferExpenseCategory,
  isValidExpenseDateKey,
  matchesSalaryAccount,
  parseExpenseText,
  type ExpenseCategory,
  type ExpenseDraft,
  type ExpenseKind,
  type ExpenseSettings,
  type ExpenseSource,
} from "@/lib/expenses";
import { nowInTimeZone, todayDateKey } from "@/lib/tasks";
import {
  getServerExpenseSettings,
  ingestServerExpenses,
  isEphemeralVercelStorage,
  listServerExpenses,
} from "@/lib/task-store";

export const dynamic = "force-dynamic";

function isAuthorized(request: Request): boolean {
  const configured = process.env.EXPENSE_INGEST_KEY?.trim();
  if (!configured) return true;
  const header = request.headers.get("x-ingest-key")?.trim();
  if (header && header === configured) return true;
  const query = new URL(request.url).searchParams.get("key")?.trim();
  return Boolean(query && query === configured);
}

type ParseResult =
  | { kind: "draft"; draft: ExpenseDraft }
  | { kind: "account_mismatch" }
  | { kind: "unparsed" };

function itemToDraft(
  item: unknown,
  now: Date,
  settings: ExpenseSettings,
): ParseResult {
  if (typeof item === "string") {
    const parsed = parseExpenseText(item, { now, fallbackSource: "import" });
    if (!parsed) return { kind: "unparsed" };
    if (
      !matchesSalaryAccount(
        item,
        settings.salaryAccountDigits,
        settings.strictAccountFilter,
      )
    ) {
      return { kind: "account_mismatch" };
    }
    return { kind: "draft", draft: parsed };
  }
  if (!item || typeof item !== "object") return { kind: "unparsed" };

  const obj = item as {
    text?: unknown;
    message?: unknown;
    subject?: unknown;
    body?: unknown;
    amount?: unknown;
    merchant?: unknown;
    category?: unknown;
    date?: unknown;
    source?: unknown;
    kind?: unknown;
    note?: unknown;
    refId?: unknown;
  };

  const combinedText = [obj.subject, obj.body, obj.text, obj.message]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ");

  if (typeof obj.amount !== "number" && combinedText) {
    const parsed = parseExpenseText(combinedText, { now, fallbackSource: "import" });
    if (!parsed) return { kind: "unparsed" };
    if (
      !matchesSalaryAccount(
        combinedText,
        settings.salaryAccountDigits,
        settings.strictAccountFilter,
      )
    ) {
      return { kind: "account_mismatch" };
    }
    return { kind: "draft", draft: parsed };
  }

  const amount = Number(obj.amount);
  if (!Number.isFinite(amount) || amount <= 0) return { kind: "unparsed" };

  const merchant =
    typeof obj.merchant === "string" && obj.merchant.trim()
      ? obj.merchant.trim()
      : "Expense";
  const category = EXPENSE_CATEGORIES.includes(obj.category as ExpenseCategory)
    ? (obj.category as ExpenseCategory)
    : inferExpenseCategory(merchant);
  const date =
    typeof obj.date === "string" && isValidExpenseDateKey(obj.date)
      ? obj.date
      : todayDateKey(now);
  const source: ExpenseSource =
    obj.source === "hdfc" ||
    obj.source === "gpay" ||
    obj.source === "import" ||
    obj.source === "manual"
      ? obj.source
      : "import";
  const kind: ExpenseKind = obj.kind === "credit" ? "credit" : "debit";

  return {
    kind: "draft",
    draft: {
      amount: Math.round(amount * 100) / 100,
      merchant,
      category,
      date,
      source,
      kind,
      note: typeof obj.note === "string" ? obj.note : "",
      refId: typeof obj.refId === "string" ? obj.refId : undefined,
    },
  };
}

/**
 * Automated webhook for HDFC Bank SMS/email forwarders, GPay notifications,
 * and Automate HTTP Request POST actions — filtered by configured Salary Account digits.
 */
export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json(
      { error: "Invalid or missing ingest key." },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }

  const now = nowInTimeZone("Asia/Kolkata");
  const settings = await getServerExpenseSettings();
  let rawItems: unknown[] = [];
  const contentType = request.headers.get("content-type") ?? "";
  const rawBody = await request.text();

  if (contentType.includes("application/json")) {
    try {
      const body = JSON.parse(rawBody) as unknown;
      if (Array.isArray(body)) {
        rawItems = body;
      } else if (
        body &&
        typeof body === "object" &&
        Array.isArray((body as { items?: unknown }).items)
      ) {
        rawItems = (body as { items: unknown[] }).items;
      } else {
        rawItems = [body];
      }
    } catch {
      rawItems = [rawBody];
    }
  } else {
    const lines = rawBody
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const parsedLines = lines.filter((line) => parseExpenseText(line, { now }) !== null);
    rawItems = parsedLines.length > 1 ? parsedLines : [rawBody];
  }

  const drafts: ExpenseDraft[] = [];
  let skippedAccountMismatch = 0;

  for (const item of rawItems) {
    const outcome = itemToDraft(item, now, settings);
    if (outcome.kind === "draft") drafts.push(outcome.draft);
    else if (outcome.kind === "account_mismatch") skippedAccountMismatch += 1;
  }

  if (drafts.length === 0 && skippedAccountMismatch > 0) {
    const [expenses, latestSettings] = await Promise.all([
      listServerExpenses(),
      getServerExpenseSettings(),
    ]);
    return NextResponse.json(
      {
        ok: true,
        added: [],
        skippedDuplicates: 0,
        skippedAccountMismatch,
        expenses,
        settings: latestSettings,
        monthlyBudget: latestSettings.monthlyBudget,
        ephemeralStorage: isEphemeralVercelStorage(),
      },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  }

  if (drafts.length === 0) {
    return NextResponse.json(
      {
        error:
          "Could not parse an expense amount from payload (e.g. Rs.450 debited from HDFC to Swiggy).",
      },
      { status: 422, headers: { "cache-control": "no-store" } },
    );
  }

  const result = await ingestServerExpenses(drafts);
  const [expenses, latestSettings] = await Promise.all([
    listServerExpenses(),
    getServerExpenseSettings(),
  ]);

  return NextResponse.json(
    {
      ok: true,
      added: result.added,
      skippedDuplicates: result.skippedDuplicates,
      skippedAccountMismatch,
      expenses,
      settings: latestSettings,
      monthlyBudget: latestSettings.monthlyBudget,
      ephemeralStorage: isEphemeralVercelStorage(),
    },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
}
