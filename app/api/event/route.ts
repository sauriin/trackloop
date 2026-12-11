import { NextResponse } from "next/server";
import {
  deleteServerSpecialEvent,
  isEphemeralVercelStorage,
  listServerSpecialEvents,
  upsertServerSpecialEvent,
} from "@/lib/task-store";
import type { SpecialEventConfig } from "@/lib/tasks";

export const dynamic = "force-dynamic";

const MAX_IMAGE_DATA_URL_LENGTH = 3_500_000;

export async function GET() {
  try {
    const events = await listServerSpecialEvents();
    return NextResponse.json(
      { events, ephemeralStorage: isEphemeralVercelStorage() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load special events" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as Partial<SpecialEventConfig>;
    const id =
      typeof body?.id === "string" && body.id.trim()
        ? body.id.trim().slice(0, 64)
        : globalThis.crypto?.randomUUID?.() ?? `ev_${Date.now()}`;
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const targetDate = typeof body?.targetDate === "string" ? body.targetDate.trim() : "";
    const targetTime = typeof body?.targetTime === "string" ? body.targetTime.trim() : "";
    const rawImage = body?.imageDataUrl;

    if (!title) {
      return NextResponse.json(
        { error: "Enter an event title." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      return NextResponse.json(
        { error: "Select a valid event date." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    if (!/^\d{2}:\d{2}$/.test(targetTime)) {
      return NextResponse.json(
        { error: "Select a valid event time." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    let imageDataUrl: string | null = null;
    if (typeof rawImage === "string" && rawImage.length > 0) {
      if (!rawImage.startsWith("data:image/")) {
        return NextResponse.json(
          { error: "Uploaded file must be a valid image." },
          { status: 400, headers: { "cache-control": "no-store" } },
        );
      }
      if (rawImage.length > MAX_IMAGE_DATA_URL_LENGTH) {
        return NextResponse.json(
          { error: "Image is too large. Please pick a smaller image." },
          { status: 400, headers: { "cache-control": "no-store" } },
        );
      }
      imageDataUrl = rawImage;
    }

    const saved: SpecialEventConfig = {
      id,
      title: title.slice(0, 80),
      targetDate,
      targetTime,
      imageDataUrl,
      updatedAt: new Date().toISOString(),
    };

    await upsertServerSpecialEvent(saved);
    const events = await listServerSpecialEvents();
    return NextResponse.json(
      { ok: true, event: saved, events, ephemeralStorage: isEphemeralVercelStorage() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save special event" },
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
        { error: "Event id is required." },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    await deleteServerSpecialEvent(id);
    const events = await listServerSpecialEvents();
    return NextResponse.json(
      { ok: true, events, ephemeralStorage: isEphemeralVercelStorage() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not delete special event" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
