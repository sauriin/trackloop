import { ImageResponse } from "next/og";
import {
  appendLogEntry,
  getStorageMode,
  listServerTasks,
} from "@/lib/task-store";
import { formatTime12, formatTimelineLabel, groupTasksForDay } from "@/lib/tasks";

export const dynamic = "force-dynamic";

function nowInTimeZone(timeZone: string): Date {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(new Date());

    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
    return new Date(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour") % 24,
      get("minute"),
      get("second"),
    );
  } catch {
    return new Date();
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const size = url.searchParams.get("size") === "desktop" ? "desktop" : "phone";
  const tone = url.searchParams.get("tone") === "black" ? "black" : "white";
  const tz = url.searchParams.get("tz") || "Asia/Kolkata";

  const width = size === "phone" ? 1080 : 1920;
  const height = size === "phone" ? 2400 : 1080;

  const now = nowInTimeZone(tz);
  const preview = url.searchParams.get("preview") === "1";
  let loadError: string | undefined;
  const tasks = await listServerTasks().catch((err) => {
    loadError = err instanceof Error ? err.message : "Could not read tasks";
    return [];
  });
  const { today, timeline, general } = groupTasksForDay(tasks, now);

  if (loadError) {
    await appendLogEntry({
      source: "wallpaper",
      level: "error",
      message: `GET /api/wallpaper failed loading tasks: ${loadError}`,
      meta: `storage=${getStorageMode()} · ${size} ${tone} ${tz}`,
    }).catch(() => undefined);
  } else if (!preview) {
    const ua = request.headers.get("user-agent") ?? "";
    await appendLogEntry({
      source: "wallpaper",
      level: "info",
      message: `GET /api/wallpaper → ${width}x${height} ${tone} (${tz}) · ${tasks.length} tasks (${today.length} today)`,
      meta: `storage=${getStorageMode()}${ua ? ` · ${ua.slice(0, 90)}` : ""}`,
    }).catch(() => undefined);
  }

  const isWhite = tone === "white";
  const bg = isWhite ? "#ffffff" : "#09090b";
  const fg = isWhite ? "#09090b" : "#ffffff";
  const muted = isWhite ? "#71717a" : "#a1a1aa";
  const line = isWhite ? "#e4e4e7" : "#27272a";
  const hlBg = isWhite ? "#09090b" : "#ffffff";
  const hlFg = isWhite ? "#ffffff" : "#09090b";
  const hlMuted = isWhite ? "#d4d4d8" : "#52525b";

  const dateText = now
    .toLocaleDateString("en-US", {
      weekday: "long",
      month: "short",
      day: "numeric",
    })
    .toUpperCase();

  const padX = size === "phone" ? 84 : 130;
  const topPad = size === "phone" ? 420 : 88;
  const titleSize = size === "phone" ? 56 : 42;
  const bodySize = size === "phone" ? 30 : 22;
  const metaSize = size === "phone" ? 23 : 17;

  const visibleTimeline = timeline.slice(0, size === "phone" ? 7 : 5);
  const visibleGeneral = general.slice(0, size === "phone" ? 7 : 5);

  const response = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: bg,
          color: fg,
          paddingLeft: padX,
          paddingRight: padX,
          paddingTop: topPad,
          paddingBottom: 90,
          fontFamily: "sans-serif",
        }}
      >
        {/* Date & Header */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginBottom: size === "phone" ? 44 : 28,
          }}
        >
          <div
            style={{
              fontSize: metaSize,
              fontWeight: 600,
              letterSpacing: 3,
              color: muted,
              marginBottom: 10,
            }}
          >
            {dateText}
          </div>
          <div style={{ fontSize: titleSize, fontWeight: 700, letterSpacing: -1 }}>
            Tasks
          </div>
        </div>

        {/* 1. TODAY HIGHLIGHT AT TOP */}
        {today.length > 0 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              backgroundColor: hlBg,
              color: hlFg,
              borderRadius: size === "phone" ? 28 : 20,
              padding: size === "phone" ? 36 : 24,
              marginBottom: size === "phone" ? 42 : 28,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: size === "phone" ? 20 : 15,
                fontWeight: 700,
                letterSpacing: 2.5,
                color: hlMuted,
                marginBottom: size === "phone" ? 24 : 16,
              }}
            >
              <span>TODAY · {today.length} DUE</span>
              <span>PRIORITY</span>
            </div>

            {today.slice(0, 6).map((task, idx) => (
              <div
                key={task.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingTop: idx === 0 ? 0 : size === "phone" ? 18 : 12,
                  paddingBottom:
                    idx === Math.min(today.length, 6) - 1 ? 0 : size === "phone" ? 18 : 12,
                  borderBottom:
                    idx === Math.min(today.length, 6) - 1
                      ? "none"
                      : `1px solid ${isWhite ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.14)"}`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    fontSize: bodySize,
                    fontWeight: 600,
                    maxWidth: "74%",
                  }}
                >
                  {task.title}
                </div>
                <div
                  style={{
                    display: "flex",
                    fontSize: metaSize,
                    fontWeight: 600,
                    color: hlMuted,
                  }}
                >
                  {formatTime12(task.time)}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {/* 2. TIMELINE */}
        {visibleTimeline.length > 0 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginBottom: size === "phone" ? 36 : 24,
            }}
          >
            <div
              style={{
                fontSize: size === "phone" ? 20 : 14,
                fontWeight: 700,
                letterSpacing: 2.5,
                color: muted,
                marginBottom: 14,
              }}
            >
              TIMELINE
            </div>
            {visibleTimeline.map((task) => (
              <div
                key={task.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingTop: size === "phone" ? 16 : 10,
                  paddingBottom: size === "phone" ? 16 : 10,
                  borderBottom: `1px solid ${line}`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    fontSize: bodySize,
                    fontWeight: 500,
                    maxWidth: "68%",
                  }}
                >
                  • {task.title}
                </div>
                <div
                  style={{
                    display: "flex",
                    fontSize: metaSize,
                    color: muted,
                  }}
                >
                  {formatTimelineLabel(task.date, task.time, now)}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {/* 3. GENERAL */}
        {visibleGeneral.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div
              style={{
                fontSize: size === "phone" ? 20 : 14,
                fontWeight: 700,
                letterSpacing: 2.5,
                color: muted,
                marginBottom: 14,
              }}
            >
              GENERAL
            </div>
            {visibleGeneral.map((task) => (
              <div
                key={task.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  paddingTop: size === "phone" ? 14 : 9,
                  paddingBottom: size === "phone" ? 14 : 9,
                  borderBottom: `1px solid ${line}`,
                  fontSize: bodySize,
                  fontWeight: 500,
                }}
              >
                • {task.title}
              </div>
            ))}
          </div>
        ) : null}

        {today.length === 0 &&
        visibleTimeline.length === 0 &&
        visibleGeneral.length === 0 ? (
          <div style={{ fontSize: bodySize, color: muted, marginTop: 20 }}>
            All clear for today.
          </div>
        ) : null}
      </div>
    ),
    {
      width,
      height,
      headers: {
        "cache-control": "no-store, max-age=0",
      },
    },
  );

  return response;
}
