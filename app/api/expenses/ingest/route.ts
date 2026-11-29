import { NextResponse } from "next/server";
import { inferExpenseCategory, parseExpenseText } from "@/lib/expense-parser";
import { ingestExpensesOnServer } from "@/lib/expense-server-store";
import { dateKey, isValidDateKey } from "@/lib/fitness";
import { isIngestAuthorized } from "@/lib/ingest-auth";
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseDraft,
  type ExpenseKind,
  type ExpenseSource,
} from "@/lib/types";

function itemToDraft(item: unknown): ExpenseDraft | null {
  if (typeof item === "string") {
    return parseExpenseText(item, { fallbackSource: "import" });
  }
  if (!item || typeof item !== "object") return null;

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

  // Email / SMS / Notification text payload
  const combinedText = [obj.subject, obj.body, obj.text, obj.message]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ");

  if (typeof obj.amount !== "number" && combinedText) {
    return parseExpenseText(combinedText, { fallbackSource: "import" });
  }

  const amount = Number(obj.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const merchant =
    typeof obj.merchant === "string" && obj.merchant.trim()
      ? obj.merchant.trim()
      : "Expense";
  const category = EXPENSE_CATEGORIES.includes(obj.category as ExpenseCategory)
    ? (obj.category as ExpenseCategory)
    : inferExpenseCategory(merchant);
  const date =
    typeof obj.date === "string" && isValidDateKey(obj.date) ? obj.date : dateKey();
  const source: ExpenseSource =
    obj.source === "hdfc" ||
    obj.source === "gpay" ||
    obj.source === "import" ||
    obj.source === "manual"
      ? obj.source
      : "import";
  const kind: ExpenseKind = obj.kind === "credit" ? "credit" : "debit";

  return {
    amount: Math.round(amount * 100) / 100,
    merchant,
    category,
    date,
    source,
    kind,
    note: typeof obj.note === "string" ? obj.note : "",
    refId: typeof obj.refId === "string" ? obj.refId : undefined,
  };
}

/**
 * Automated webhook endpoint for HDFC Bank email/SMS forwarders, Google Pay
 * notifications, iOS Shortcuts, and Android Tasker/MacroDroid.
 */
export async function POST(request: Request) {
  if (!isIngestAuthorized(request)) {
    return NextResponse.json(
      { error: "Invalid or missing ingest key." },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }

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
      // Mobile forwarders (e.g. MacroDroid) may send unescaped newlines/quotes
      // inside a JSON template; recover the raw SMS/notification text cleanly.
      const whole = parseExpenseText(rawBody, { fallbackSource: "import" });
      if (whole) {
        rawItems = [whole];
      } else {
        return NextResponse.json(
          { error: "Invalid request payload." },
          { status: 400, headers: { "cache-control": "no-store" } },
        );
      }
    }
  } else {
    const lines = rawBody
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const lineDrafts = lines
      .map((line) => parseExpenseText(line, { fallbackSource: "import" }))
      .filter((draft): draft is ExpenseDraft => draft !== null);

    if (lineDrafts.length > 1) {
      rawItems = lineDrafts;
    } else {
      const whole = parseExpenseText(rawBody, { fallbackSource: "import" });
      rawItems = whole ? [whole] : lineDrafts;
    }
  }

  const drafts = rawItems
    .map((item) => itemToDraft(item))
    .filter((draft): draft is ExpenseDraft => draft !== null);

  if (drafts.length === 0) {
    return NextResponse.json(
      {
        error:
          "Could not parse an expense amount from payload. Include e.g. { text: 'Rs.450 debited from HDFC to Swiggy' }.",
      },
      { status: 422, headers: { "cache-control": "no-store" } },
    );
  }

  const result = await ingestExpensesOnServer(drafts);
  return NextResponse.json(
    {
      ok: true,
      added: result.added,
      skippedDuplicates: result.skippedDuplicates,
    },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
}
