import { NextResponse } from "next/server";
import {
  appendLogEntry,
  getStorageMode,
  listServerTasks,
  replaceServerTasks,
} from "@/lib/task-store";
import type { Task } from "@/lib/tasks";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const tasks = await listServerTasks();
    return NextResponse.json(
      { tasks, storage: getStorageMode() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load tasks";
    await appendLogEntry({
      source: "tasks",
      level: "error",
      message: `GET /api/tasks failed: ${message}`,
      meta: `storage=${getStorageMode()}`,
    }).catch(() => undefined);
    return NextResponse.json(
      {
        tasks: [],
        storage: getStorageMode(),
        error: message,
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as { tasks?: unknown };
    if (!Array.isArray(body?.tasks)) {
      return NextResponse.json(
        { error: "Expected { tasks: [...] }" },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    const sanitized: Task[] = body.tasks
      .filter(
        (item): item is Task =>
          Boolean(item) &&
          typeof (item as Task).id === "string" &&
          typeof (item as Task).title === "string" &&
          (item as Task).title.trim().length > 0,
      )
      .map((item) => ({
        id: item.id,
        title: item.title.trim(),
        type: item.type === "timeline" ? "timeline" : "general",
        date: item.type === "timeline" && typeof item.date === "string" ? item.date : undefined,
        time: item.type === "timeline" && typeof item.time === "string" ? item.time : undefined,
        done: item.done === true,
        createdAt:
          typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
      }));

    await replaceServerTasks(sanitized);
    await appendLogEntry({
      source: "tasks",
      level: "info",
      message: `PUT /api/tasks synced ${sanitized.length} task${sanitized.length === 1 ? "" : "s"}`,
      meta: `storage=${getStorageMode()}`,
    }).catch(() => undefined);
    return NextResponse.json(
      { ok: true, count: sanitized.length, storage: getStorageMode() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save tasks";
    await appendLogEntry({
      source: "tasks",
      level: "error",
      message: `PUT /api/tasks failed: ${message}`,
      meta: `storage=${getStorageMode()}`,
    }).catch(() => undefined);
    return NextResponse.json(
      { error: message },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
