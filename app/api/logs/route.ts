import { NextResponse } from "next/server";
import {
  appendLogEntry,
  clearLogEntries,
  getStorageMode,
  listLogEntries,
} from "@/lib/task-store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const logs = await listLogEntries(50);
    return NextResponse.json(
      { storage: getStorageMode(), logs },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        storage: getStorageMode(),
        logs: [],
        error: error instanceof Error ? error.message : "Could not load logs",
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function POST(request: Request) {
  try {
    const raw = await request.text();
    let source = "device";
    let level: "info" | "error" = "error";
    let message = raw.trim();
    let meta: string | undefined;

    if (raw.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(raw) as {
          source?: unknown;
          level?: unknown;
          message?: unknown;
          meta?: unknown;
        };
        if (typeof parsed.source === "string" && parsed.source.trim()) {
          source = parsed.source.trim();
        }
        if (parsed.level === "info" || parsed.level === "error") {
          level = parsed.level;
        }
        if (typeof parsed.message === "string") {
          message = parsed.message.trim();
        }
        if (typeof parsed.meta === "string" && parsed.meta.trim()) {
          meta = parsed.meta.trim();
        }
      } catch {
        // Treat malformed JSON as plain-text message.
      }
    }

    if (!message) {
      return NextResponse.json(
        { error: "Log message is required" },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    const userAgent = request.headers.get("user-agent") ?? "";
    const entry = await appendLogEntry({
      source,
      level,
      message,
      meta: meta || (userAgent ? userAgent.slice(0, 140) : undefined),
    });

    return NextResponse.json(
      { ok: true, entry },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save log" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function DELETE() {
  try {
    await clearLogEntries();
    return NextResponse.json(
      { ok: true },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not clear logs" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
