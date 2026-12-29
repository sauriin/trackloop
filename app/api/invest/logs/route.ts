import { NextResponse } from "next/server";
import { buildSipNotificationSummary, type InvestmentLog } from "@/lib/invest";
import { nowInTimeZone } from "@/lib/tasks";
import {
  addServerInvestmentLog,
  deleteServerInvestmentLog,
  isEphemeralVercelStorage,
  syncServerAutoInvestments,
} from "@/lib/task-store";

export const dynamic = "force-dynamic";

async function loadState(now: Date) {
  const { investments, logs } = await syncServerAutoInvestments(now);
  return {
    investments,
    logs,
    summary: buildSipNotificationSummary(investments, now, logs),
    ephemeralStorage: isEphemeralVercelStorage(),
  };
}

export async function POST(request: Request) {
  try {
    const now = nowInTimeZone("Asia/Kolkata");
    const body = (await request.json()) as Partial<InvestmentLog>;
    const investmentId =
      typeof body?.investmentId === "string" ? body.investmentId.trim() : "";
    const month = typeof body?.month === "string" ? body.month.trim() : "";
    const amount = Math.round(Number(body?.amount));
    const note =
      typeof body?.note === "string" && body.note.trim()
        ? body.note.trim().slice(0, 80)
        : null;

    if (!investmentId) {
      return NextResponse.json(
        { error: "Investment id is required." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    if (!/^\d{4}-\d{2}$/.test(month)) {
      return NextResponse.json(
        { error: "Invalid month (expected YYYY-MM)." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "Enter an amount greater than 0." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    const log: InvestmentLog = {
      id: globalThis.crypto?.randomUUID?.() ?? `log_${Date.now()}`,
      investmentId,
      month,
      amount,
      note,
      paidAt: new Date().toISOString(),
    };

    await addServerInvestmentLog(log);
    const state = await loadState(now);
    return NextResponse.json(
      { ok: true, log, ...state },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not add investment log" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const now = nowInTimeZone("Asia/Kolkata");
    const url = new URL(request.url);
    const id = url.searchParams.get("id")?.trim() || "";
    if (!id) {
      return NextResponse.json(
        { error: "Log id is required." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    await deleteServerInvestmentLog(id);
    const state = await loadState(now);
    return NextResponse.json(
      { ok: true, ...state },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not delete log" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
