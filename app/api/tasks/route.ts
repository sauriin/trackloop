import { NextResponse } from "next/server";
import { isEphemeralVercelStorage, listServerTasks, replaceServerTasks } from "@/lib/task-store";
import type { Task } from "@/lib/tasks";

export const dynamic = "force-dynamic";

/** Push a silent refresh trigger to LlamaLab Automate when configured. */
async function notifyAutomateCloud(count: number): Promise<boolean> {
  const secret = process.env.AUTOMATE_CLOUD_SECRET?.trim();
  const to = process.env.AUTOMATE_CLOUD_TO?.trim();
  if (!secret || !to) return false;

  try {
    const res = await fetch("https://llamalab.com/automate/cloud/message", {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(2500),
      body: JSON.stringify({
        secret,
        to,
        device: process.env.AUTOMATE_CLOUD_DEVICE?.trim() || null,
        priority: "high",
        payload: String(count),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function GET() {
  try {
    const tasks = await listServerTasks();
    return NextResponse.json(
      { tasks, ephemeralStorage: isEphemeralVercelStorage() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        tasks: [],
        error: error instanceof Error ? error.message : "Could not load tasks",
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
    const notified = await notifyAutomateCloud(sanitized.length);
    return NextResponse.json(
      { ok: true, count: sanitized.length, notified, ephemeralStorage: isEphemeralVercelStorage() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save tasks" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
