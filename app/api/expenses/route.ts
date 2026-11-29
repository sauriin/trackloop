import { NextResponse } from "next/server";
import {
  ackIngestedExpenses,
  listIngestedExpenses,
} from "@/lib/expense-server-store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const expenses = await listIngestedExpenses();
    return NextResponse.json(
      {
        expenses,
        keyConfigured: Boolean(process.env.EXPENSE_INGEST_KEY),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        expenses: [],
        keyConfigured: Boolean(process.env.EXPENSE_INGEST_KEY),
        error: error instanceof Error ? error.message : "Could not load ingested expenses",
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function DELETE(request: Request) {
  let ids: string[] = [];
  const url = new URL(request.url);
  const singleId = url.searchParams.get("id");
  if (singleId) ids.push(singleId);

  try {
    const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
    if (Array.isArray(body?.ids)) {
      ids = body.ids.filter((id): id is string => typeof id === "string" && id.length > 0);
    }
  } catch {
    // Ignore empty body when ?id= was provided.
  }

  const removed = await ackIngestedExpenses(ids);
  return NextResponse.json(
    { ok: true, removed },
    { headers: { "cache-control": "no-store" } },
  );
}
