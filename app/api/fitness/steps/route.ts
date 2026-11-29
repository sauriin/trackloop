import { NextResponse } from "next/server";
import { dateKey, isValidDateKey } from "@/lib/fitness";
import { isIngestAuthorized } from "@/lib/ingest-auth";
import {
  ackIngestedSteps,
  ingestStepsOnServer,
  listIngestedSteps,
} from "@/lib/steps-server-store";

export const dynamic = "force-dynamic";

function parseStepNumber(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
  }
  if (typeof raw === "string") {
    const match = raw.match(/(\d{1,3}(?:,\d{3})+|\d+)/);
    if (!match) return null;
    const val = Number(match[1].replace(/,/g, ""));
    return Number.isFinite(val) && val > 0 ? Math.round(val) : null;
  }
  return null;
}

export async function GET() {
  try {
    const events = await listIngestedSteps();
    return NextResponse.json(
      { events, keyConfigured: Boolean(process.env.EXPENSE_INGEST_KEY) },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        events: [],
        keyConfigured: Boolean(process.env.EXPENSE_INGEST_KEY),
        error: error instanceof Error ? error.message : "Could not load step updates",
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

/**
 * Automated webhook for Android MacroDroid Step Counter / Apple Shortcuts.
 * Accepts `{ delta: 250 }`, `{ steps: 6500 }`, or plain text `"250"`.
 */
export async function POST(request: Request) {
  if (!isIngestAuthorized(request)) {
    return NextResponse.json(
      { error: "Invalid or missing ingest key." },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }

  let mode: "delta" | "total" = "delta";
  let steps: number | null = null;
  let targetDate = dateKey();

  const contentType = request.headers.get("content-type") ?? "";
  const rawBody = await request.text();

  if (contentType.includes("application/json")) {
    try {
      const body = JSON.parse(rawBody) as {
        delta?: unknown;
        steps?: unknown;
        total?: unknown;
        text?: unknown;
        date?: unknown;
      };
      if (typeof body?.date === "string" && isValidDateKey(body.date)) {
        targetDate = body.date;
      }
      if (body?.delta !== undefined) {
        mode = "delta";
        steps = parseStepNumber(body.delta);
      } else if (body?.total !== undefined || body?.steps !== undefined) {
        mode = "total";
        steps = parseStepNumber(body.total ?? body.steps);
      } else if (body?.text !== undefined) {
        mode = /\btotal\b/i.test(String(body.text)) ? "total" : "delta";
        steps = parseStepNumber(body.text);
      }
    } catch {
      steps = parseStepNumber(rawBody);
    }
  } else {
    mode = /\btotal\b/i.test(rawBody) ? "total" : "delta";
    steps = parseStepNumber(rawBody);
  }

  if (steps === null || steps > 200_000) {
    return NextResponse.json(
      { error: "Provide a positive step count via { delta: 250 } or { steps: 5000 }." },
      { status: 422, headers: { "cache-control": "no-store" } },
    );
  }

  const event = await ingestStepsOnServer({ date: targetDate, mode, steps });
  return NextResponse.json(
    { ok: true, event },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
}

export async function DELETE(request: Request) {
  let ids: string[] = [];
  const url = new URL(request.url);
  const single = url.searchParams.get("id");
  if (single) ids.push(single);

  try {
    const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
    if (Array.isArray(body?.ids)) {
      ids = body.ids.filter((id): id is string => typeof id === "string" && id.length > 0);
    }
  } catch {
    // Ignore empty body when ?id= was provided.
  }

  const removed = await ackIngestedSteps(ids);
  return NextResponse.json(
    { ok: true, removed },
    { headers: { "cache-control": "no-store" } },
  );
}
