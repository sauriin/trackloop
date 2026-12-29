import { NextResponse } from "next/server";
import {
  buildSipNotificationSummary,
  defaultStartMonthForDay,
  type Investment,
} from "@/lib/invest";
import { nowInTimeZone } from "@/lib/tasks";
import {
  deleteServerInvestment,
  isEphemeralVercelStorage,
  syncServerAutoInvestments,
  toggleServerInvestmentPaused,
  toggleServerInvestmentSkipMonth,
  updateServerInvestmentValue,
  upsertServerInvestment,
} from "@/lib/task-store";

export const dynamic = "force-dynamic";

async function loadState(now: Date) {
  const { investments, logs, newlyAddedCount } = await syncServerAutoInvestments(now);
  return {
    investments,
    logs,
    newlyAddedCount,
    summary: buildSipNotificationSummary(investments, now, logs),
    ephemeralStorage: isEphemeralVercelStorage(),
  };
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const tz = url.searchParams.get("tz") || "Asia/Kolkata";
    const now = nowInTimeZone(tz, url.searchParams.get("at"));
    const state = await loadState(now);
    return NextResponse.json(state, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load investments" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function PUT(request: Request) {
  try {
    const url = new URL(request.url);
    const tz = url.searchParams.get("tz") || "Asia/Kolkata";
    const now = nowInTimeZone(tz, url.searchParams.get("at"));

    const body = (await request.json()) as Partial<Investment>;
    const id =
      typeof body?.id === "string" && body.id.trim()
        ? body.id.trim().slice(0, 64)
        : globalThis.crypto?.randomUUID?.() ?? `inv_${Date.now()}`;
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const category =
      typeof body?.category === "string" && body.category.trim()
        ? body.category.trim().slice(0, 40)
        : "Mutual Fund";
    const dayRaw = Number(body?.dayOfMonth);
    const time = typeof body?.time === "string" ? body.time.trim() : "09:00";

    if (!name) {
      return NextResponse.json(
        { error: "Enter an investment or SIP name." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    if (!Number.isInteger(dayRaw) || dayRaw < 1 || dayRaw > 31) {
      return NextResponse.json(
        { error: "SIP day must be between 1 and 31." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    if (!/^\d{2}:\d{2}$/.test(time)) {
      return NextResponse.json(
        { error: "Select a valid reminder time." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    const parsedAmount = Math.round(Number(body?.amount));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return NextResponse.json(
        { error: "Monthly amount must be greater than 0." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    const startMonth =
      typeof body?.startMonth === "string" && /^\d{4}-\d{2}$/.test(body.startMonth)
        ? body.startMonth
        : defaultStartMonthForDay(dayRaw, now);

    const lastPaidMonth =
      typeof body?.lastPaidMonth === "string" && /^\d{4}-\d{2}$/.test(body.lastPaidMonth)
        ? body.lastPaidMonth
        : null;

    const currentValue =
      typeof body?.currentValue === "number" &&
      Number.isFinite(body.currentValue) &&
      body.currentValue >= 0
        ? Math.round(body.currentValue)
        : null;

    const skippedMonths = Array.isArray(body?.skippedMonths)
      ? body.skippedMonths.filter(
          (m): m is string => typeof m === "string" && /^\d{4}-\d{2}$/.test(m),
        )
      : [];

    const saved: Investment = {
      id,
      name: name.slice(0, 80),
      category,
      dayOfMonth: dayRaw,
      time,
      amount: parsedAmount,
      startMonth,
      paused: Boolean(body?.paused),
      skippedMonths,
      lastPaidMonth,
      currentValue,
      valueUpdatedAt:
        currentValue !== null ? (body?.valueUpdatedAt ?? new Date().toISOString()) : null,
      createdAt:
        typeof body?.createdAt === "string" && body.createdAt
          ? body.createdAt
          : new Date().toISOString(),
    };

    await upsertServerInvestment(saved);
    const state = await loadState(now);
    return NextResponse.json(
      { ok: true, investment: saved, ...state },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save investment" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const url = new URL(request.url);
    const tz = url.searchParams.get("tz") || "Asia/Kolkata";
    const now = nowInTimeZone(tz, url.searchParams.get("at"));

    const body = (await request.json()) as {
      id?: unknown;
      paused?: unknown;
      skipMonth?: unknown;
      skip?: unknown;
      currentValue?: unknown;
    };
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id) {
      return NextResponse.json(
        { error: "Investment id is required." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    if ("currentValue" in body) {
      let nextVal: number | null = null;
      if (body.currentValue !== null && body.currentValue !== "") {
        const parsed = Math.round(Number(body.currentValue));
        if (!Number.isFinite(parsed) || parsed < 0) {
          return NextResponse.json(
            { error: "Current value must be 0 or greater." },
            { status: 400, headers: { "cache-control": "no-store" } },
          );
        }
        nextVal = parsed;
      }
      await updateServerInvestmentValue(id, nextVal);
    } else if (typeof body?.paused === "boolean") {
      await toggleServerInvestmentPaused(id, body.paused);
    } else if (typeof body?.skipMonth === "string" && /^\d{4}-\d{2}$/.test(body.skipMonth)) {
      await toggleServerInvestmentSkipMonth(id, body.skipMonth, body.skip !== false);
    } else {
      return NextResponse.json(
        { error: "No valid update action provided." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    const state = await loadState(now);
    return NextResponse.json({ ok: true, ...state }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update investment" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    const tz = url.searchParams.get("tz") || "Asia/Kolkata";
    const now = nowInTimeZone(tz, url.searchParams.get("at"));

    let id = url.searchParams.get("id")?.trim() || "";
    if (!id) {
      const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
      if (typeof body?.id === "string") id = body.id.trim();
    }

    if (!id) {
      return NextResponse.json(
        { error: "Investment id is required." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    await deleteServerInvestment(id);
    const state = await loadState(now);
    return NextResponse.json({ ok: true, ...state }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not delete investment" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
