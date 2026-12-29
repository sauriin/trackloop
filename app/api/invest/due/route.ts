import { NextResponse } from "next/server";
import { buildSipNotificationSummary } from "@/lib/invest";
import { nowInTimeZone } from "@/lib/tasks";
import { syncServerAutoInvestments } from "@/lib/task-store";

export const dynamic = "force-dynamic";

/**
 * Automatically accrues any due 1-month SIP installments up to `now` and returns
 * a compact notification payload `{ hasDue, count, totalInvested, title, message, nextSip, items }`.
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const tz = url.searchParams.get("tz") || "Asia/Kolkata";
    const now = nowInTimeZone(tz, url.searchParams.get("at"));
    const { investments, logs } = await syncServerAutoInvestments(now);
    const summary = buildSipNotificationSummary(investments, now, logs);
    return NextResponse.json(summary, {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        hasDue: false,
        count: 0,
        title: "SIP Check Failed",
        message: error instanceof Error ? error.message : "Could not load investments",
        items: [],
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
