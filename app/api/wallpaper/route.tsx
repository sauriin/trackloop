import { ImageResponse } from "next/og";
import { DoomsdayArtwork } from "@/lib/doomsday-artwork";
import { listServerTasks } from "@/lib/task-store";
import {
  formatTime12,
  formatTimelineLabel,
  getDoomsdayCountdown,
  groupTasksForDay,
  isOverdue,
} from "@/lib/tasks";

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
  const themeParam = url.searchParams.get("theme");
  const tz = url.searchParams.get("tz") || "Asia/Kolkata";

  const width = size === "phone" ? 1080 : 1920;
  const height = size === "phone" ? 2400 : 1080;

  const now = nowInTimeZone(tz);
  const doomsday = getDoomsdayCountdown(now);
  const isDoomsday =
    themeParam === "classic"
      ? false
      : themeParam === "doomsday"
        ? true
        : doomsday.active;

  const tasks = await listServerTasks().catch(() => []);
  const { today, timeline, general } = groupTasksForDay(tasks, now);

  const isWhite = tone === "white";
  const bg = isDoomsday ? "#030705" : isWhite ? "#ffffff" : "#09090b";
  const fg = isDoomsday ? "#f4f4f5" : isWhite ? "#09090b" : "#ffffff";
  const muted = isDoomsday ? "#a1a1aa" : isWhite ? "#71717a" : "#a1a1aa";
  const line = isDoomsday
    ? "rgba(52, 211, 153, 0.22)"
    : isWhite
      ? "#e4e4e7"
      : "#27272a";
  const hlBg = isDoomsday
    ? "rgba(6, 78, 59, 0.72)"
    : isWhite
      ? "#09090b"
      : "#ffffff";
  const hlFg = isDoomsday ? "#ffffff" : isWhite ? "#ffffff" : "#09090b";
  const hlMuted = isDoomsday ? "#a7f3d0" : isWhite ? "#d4d4d8" : "#52525b";
  const warnFg = isDoomsday ? "#f87171" : isWhite ? "#dc2626" : "#f87171";
  const hlWarnFg = isDoomsday ? "#fca5a5" : isWhite ? "#f87171" : "#dc2626";

  const dateText = now
    .toLocaleDateString("en-US", {
      weekday: "long",
      month: "short",
      day: "numeric",
    })
    .toUpperCase();

  const padX = size === "phone" ? 72 : 104;
  const topPad = size === "phone" ? (isDoomsday ? 120 : 420) : 72;
  const titleSize = size === "phone" ? (isDoomsday ? 46 : 56) : 42;
  const bodySize = size === "phone" ? (isDoomsday ? 27 : 30) : 22;
  const metaSize = size === "phone" ? (isDoomsday ? 20 : 23) : 17;

  const visibleTimeline = timeline.slice(
    0,
    size === "phone" ? (isDoomsday ? 3 : 7) : 5,
  );
  const visibleGeneral = general.slice(
    0,
    size === "phone" ? (isDoomsday ? 3 : 7) : 5,
  );

  const response = new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: isDoomsday && size === "phone" ? "flex-end" : "flex-start",
          backgroundColor: bg,
          color: fg,
          paddingLeft: padX,
          paddingRight: padX,
          paddingTop: topPad,
          paddingBottom: isDoomsday && size === "phone" ? 110 : 90,
          fontFamily: "sans-serif",
        }}
      >
        {isDoomsday ? <DoomsdayArtwork size={size} /> : null}

        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            width: isDoomsday && size === "desktop" ? "52%" : "100%",
            backgroundColor:
              isDoomsday && size === "phone" ? "rgba(3, 8, 5, 0.72)" : "transparent",
            border:
              isDoomsday && size === "phone"
                ? "1px solid rgba(52, 211, 153, 0.32)"
                : "none",
            borderRadius: isDoomsday && size === "phone" ? 32 : 0,
            padding: isDoomsday && size === "phone" ? 32 : 0,
          }}
        >
          {/* Doomsday Countdown Banner (through Dec 17, 6:50 AM) */}
          {isDoomsday ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor: "rgba(5, 17, 11, 0.82)",
                border: "1px solid rgba(52, 211, 153, 0.45)",
                borderRadius: size === "phone" ? 22 : 16,
                padding: size === "phone" ? "18px 24px" : "14px 18px",
                marginBottom: size === "phone" ? 26 : 18,
              }}
            >
              <span
                style={{
                  fontSize: size === "phone" ? 17 : 13,
                  fontWeight: 700,
                  letterSpacing: 2.5,
                  color: "#34d399",
                  marginBottom: size === "phone" ? 14 : 10,
                }}
              >
                {doomsday.subline}
              </span>

              {doomsday.isShowTime ? (
                <span
                  style={{
                    fontSize: size === "phone" ? 30 : 22,
                    fontWeight: 800,
                    letterSpacing: 0.5,
                    color: "#ffffff",
                  }}
                >
                  SHOWTIME TODAY · 6:50 AM
                </span>
              ) : (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: size === "phone" ? 12 : 10,
                  }}
                >
                  {[
                    { label: "DAYS", value: doomsday.days },
                    { label: "HR", value: doomsday.hours },
                    { label: "MIN", value: doomsday.minutes },
                    { label: "SEC", value: doomsday.seconds },
                  ].map((unit) => (
                    <div
                      key={unit.label}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        flex: 1,
                        backgroundColor: "rgba(6, 78, 59, 0.35)",
                        border: "1px solid rgba(52, 211, 153, 0.28)",
                        borderRadius: size === "phone" ? 14 : 10,
                        padding: size === "phone" ? "10px 8px" : "8px 6px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: size === "phone" ? 34 : 24,
                          fontWeight: 800,
                          color: "#ffffff",
                          lineHeight: 1.1,
                        }}
                      >
                        {String(unit.value).padStart(2, "0")}
                      </span>
                      <span
                        style={{
                          fontSize: size === "phone" ? 14 : 11,
                          fontWeight: 700,
                          letterSpacing: 2,
                          color: "#6ee7b7",
                          marginTop: 4,
                        }}
                      >
                        {unit.label}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* Date & Header */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginBottom: size === "phone" ? 34 : 24,
            }}
          >
            <div
              style={{
                fontSize: metaSize,
                fontWeight: 600,
                letterSpacing: 3,
                color: isDoomsday ? "#6ee7b7" : muted,
                marginBottom: 8,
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
                border: isDoomsday ? "1px solid rgba(52, 211, 153, 0.45)" : "none",
                borderRadius: size === "phone" ? 28 : 20,
                padding: size === "phone" ? 34 : 22,
                marginBottom: size === "phone" ? 30 : 22,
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
                  marginBottom: size === "phone" ? 22 : 14,
                }}
              >
                <span>TODAY · {today.length} DUE</span>
                <span>PRIORITY</span>
              </div>

              {today.slice(0, isDoomsday ? 3 : 6).map((task, idx, arr) => (
                <div
                  key={task.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingTop: idx === 0 ? 0 : size === "phone" ? 16 : 11,
                    paddingBottom:
                      idx === arr.length - 1 ? 0 : size === "phone" ? 16 : 11,
                    borderBottom:
                      idx === arr.length - 1
                        ? "none"
                        : `1px solid ${isDoomsday || isWhite ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.14)"}`,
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
                      color: isOverdue(task, now) ? hlWarnFg : hlMuted,
                    }}
                  >
                    {formatTime12(task.time)}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {/* 2 & 3: TIMELINE + GENERAL */}
          {visibleTimeline.length > 0 || visibleGeneral.length > 0 ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor:
                  isDoomsday && size === "desktop" ? "rgba(3, 8, 5, 0.76)" : "transparent",
                border:
                  isDoomsday && size === "desktop"
                    ? "1px solid rgba(52, 211, 153, 0.24)"
                    : "none",
                borderRadius: isDoomsday && size === "desktop" ? 18 : 0,
                padding: isDoomsday && size === "desktop" ? 22 : 0,
              }}
            >
              {/* 2. TIMELINE */}
              {visibleTimeline.length > 0 ? (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    marginBottom:
                      visibleGeneral.length > 0 ? (size === "phone" ? 28 : 20) : 0,
                  }}
                >
                  <div
                    style={{
                      fontSize: size === "phone" ? 20 : 14,
                      fontWeight: 700,
                      letterSpacing: 2.5,
                      color: isDoomsday ? "#34d399" : muted,
                      marginBottom: 12,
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
                        paddingTop: size === "phone" ? 14 : 9,
                        paddingBottom: size === "phone" ? 14 : 9,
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
                          fontWeight: isOverdue(task, now) ? 600 : 400,
                          color: isOverdue(task, now) ? warnFg : muted,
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
                      color: isDoomsday ? "#34d399" : muted,
                      marginBottom: 12,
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
                        paddingTop: size === "phone" ? 13 : 9,
                        paddingBottom: size === "phone" ? 13 : 9,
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
            </div>
          ) : null}

          {today.length === 0 &&
          visibleTimeline.length === 0 &&
          visibleGeneral.length === 0 ? (
            <div style={{ fontSize: bodySize, color: muted, marginTop: 12 }}>
              All clear for today.
            </div>
          ) : null}
        </div>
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
