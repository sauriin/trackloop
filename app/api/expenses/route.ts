import { NextResponse } from "next/server";
import {
  EXPENSE_CATEGORIES,
  isValidExpenseDateKey,
  normalizeAccountDigits,
  type Expense,
  type ExpenseCategory,
  type ExpenseKind,
  type ExpenseSettings,
  type ExpenseSource,
} from "@/lib/expenses";
import { nowInTimeZone, todayDateKey } from "@/lib/tasks";
import {
  deleteServerExpense,
  getServerExpenseSettings,
  isEphemeralVercelStorage,
  listServerExpenses,
  updateServerExpenseSettings,
  upsertServerExpense,
} from "@/lib/task-store";

export const dynamic = "force-dynamic";

async function loadState() {
  const [expenses, settings] = await Promise.all([
    listServerExpenses(),
    getServerExpenseSettings(),
  ]);
  return {
    expenses,
    settings,
    monthlyBudget: settings.monthlyBudget,
    ephemeralStorage: isEphemeralVercelStorage(),
  };
}

export async function GET() {
  try {
    const state = await loadState();
    return NextResponse.json(state, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load expenses" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as Partial<Expense>;
    const id =
      typeof body?.id === "string" && body.id.trim()
        ? body.id.trim().slice(0, 64)
        : globalThis.crypto?.randomUUID?.() ?? `exp_${Date.now()}`;
    const merchant = typeof body?.merchant === "string" ? body.merchant.trim() : "";
    const amountRaw = Number(body?.amount);

    if (!Number.isFinite(amountRaw) || amountRaw <= 0) {
      return NextResponse.json(
        { error: "Enter an amount greater than 0." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    if (!merchant) {
      return NextResponse.json(
        { error: "Enter a merchant or expense note." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    const category: ExpenseCategory = EXPENSE_CATEGORIES.includes(
      body?.category as ExpenseCategory,
    )
      ? (body.category as ExpenseCategory)
      : "Other";

    const fallbackDate = todayDateKey(nowInTimeZone("Asia/Kolkata"));
    const date =
      typeof body?.date === "string" && isValidExpenseDateKey(body.date)
        ? body.date
        : fallbackDate;

    const kind: ExpenseKind = body?.kind === "credit" ? "credit" : "debit";
    const source: ExpenseSource =
      body?.source === "hdfc" ||
      body?.source === "gpay" ||
      body?.source === "import" ||
      body?.source === "manual"
        ? body.source
        : "manual";

    const saved: Expense = {
      id,
      amount: Math.round(amountRaw * 100) / 100,
      merchant: merchant.slice(0, 80),
      category,
      date,
      source,
      kind,
      note:
        typeof body?.note === "string" && body.note.trim()
          ? body.note.trim().slice(0, 220)
          : null,
      refId: typeof body?.refId === "string" ? body.refId : null,
      createdAt:
        typeof body?.createdAt === "string" && body.createdAt
          ? body.createdAt
          : new Date().toISOString(),
    };

    await upsertServerExpense(saved);
    const state = await loadState();
    return NextResponse.json(
      { ok: true, expense: saved, ...state },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save expense" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      monthlyBudget?: unknown;
      monthlySalary?: unknown;
      salaryAccountDigits?: unknown;
      strictAccountFilter?: unknown;
    };

    const patch: Partial<ExpenseSettings> = {};

    if ("monthlyBudget" in body) {
      if (body.monthlyBudget === null || body.monthlyBudget === "") {
        patch.monthlyBudget = null;
      } else {
        const parsed = Number(body.monthlyBudget);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          return NextResponse.json(
            { error: "Monthly budget must be greater than 0." },
            { status: 400, headers: { "cache-control": "no-store" } },
          );
        }
        patch.monthlyBudget = Math.round(parsed);
      }
    }

    if ("monthlySalary" in body) {
      if (body.monthlySalary === null || body.monthlySalary === "") {
        patch.monthlySalary = null;
      } else {
        const parsed = Number(body.monthlySalary);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          return NextResponse.json(
            { error: "Monthly salary must be greater than 0." },
            { status: 400, headers: { "cache-control": "no-store" } },
          );
        }
        patch.monthlySalary = Math.round(parsed);
      }
    }

    if ("salaryAccountDigits" in body) {
      if (body.salaryAccountDigits === null || body.salaryAccountDigits === "") {
        patch.salaryAccountDigits = null;
      } else {
        const norm = normalizeAccountDigits(body.salaryAccountDigits);
        if (!norm) {
          return NextResponse.json(
            { error: "Enter the last 3 to 6 digits of your Salary Account." },
            { status: 400, headers: { "cache-control": "no-store" } },
          );
        }
        patch.salaryAccountDigits = norm;
      }
    }

    if ("strictAccountFilter" in body) {
      patch.strictAccountFilter = Boolean(body.strictAccountFilter);
    }

    await updateServerExpenseSettings(patch);
    const state = await loadState();
    return NextResponse.json({ ok: true, ...state }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update account settings" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    let id = url.searchParams.get("id")?.trim() || "";
    if (!id) {
      const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
      if (typeof body?.id === "string") id = body.id.trim();
    }

    if (!id) {
      return NextResponse.json(
        { error: "Expense id is required." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    await deleteServerExpense(id);
    const state = await loadState();
    return NextResponse.json({ ok: true, ...state }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not delete expense" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
