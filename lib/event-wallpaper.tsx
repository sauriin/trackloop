import React from "react";
import { ImageResponse } from "next/og";
import { DoomsdayArtwork } from "@/lib/doomsday-artwork";
import {
  listServerSpecialEvents,
  listServerTasks,
} from "@/lib/task-store";
import {
  formatTime12,
  formatTimelineLabel,
  getEventCountdown,
  groupTasksForDay,
  isOverdue,
  nowInTimeZone,
  pickActiveSpecialEvent,
} from "@/lib/tasks";

function spacedTwoDigits(value: number): string {
  const s = String(value).padStart(2, "0");
  return `${s[0]} ${s[1]}`;
}

/**
 * Generates the 1080x2400 phone PNG for the active Special Event:
 * - Tasks appear in the same Black & White layout near the top (when present)
 * - Countdown stays anchored in the lower section, raised clear of lock-screen bottom controls
 */
export async function renderSpecialEventWallpaper(request: Request) {
  const url = new URL(request.url);
  const tone = url.searchParams.get("tone") === "white" ? "white" : "black";
  const tz = url.searchParams.get("tz") || "Asia/Kolkata";
  const previewId = url.searchParams.get("id");
  const showTasks = url.searchParams.get("tasks") !== "0";

  const width = 1080;
  const height = 2400;

  const now = nowInTimeZone(tz, url.searchParams.get("at"));
  const [events, tasks] = await Promise.all([
    listServerSpecialEvents().catch(() => []),
    showTasks ? listServerTasks().catch(() => []) : Promise.resolve([]),
  ]);

  const { active: event } = pickActiveSpecialEvent(events, now, previewId);
  const countdown = event ? getEventCountdown(event, now) : null;
  const { today, timeline, general } = groupTasksForDay(tasks, now);

  const visibleToday = today.slice(0, 4);
  const visibleTimeline = timeline.slice(0, 5);
  const visibleGeneral = general.slice(0, 5);
  const hasTasks =
    visibleToday.length > 0 || visibleTimeline.length > 0 || visibleGeneral.length > 0;

  // Match Black & White wallpaper tokens cleanly
  const isWhite = tone === "white";
  const fg = isWhite ? "#09090b" : "#ffffff";
  const muted = isWhite ? "#71717a" : "#a1a1aa";
  const line = isWhite ? "#e4e4e7" : "rgba(255, 255, 255, 0.16)";
  const hlBg = isWhite ? "#09090b" : "#ffffff";
  const hlFg = isWhite ? "#ffffff" : "#09090b";
  const hlMuted = isWhite ? "#d4d4d8" : "#52525b";
  const warnFg = isWhite ? "#dc2626" : "#f87171";
  const hlWarnFg = isWhite ? "#f87171" : "#dc2626";

  const dateText = now
    .toLocaleDateString("en-US", {
      weekday: "long",
      month: "short",
      day: "numeric",
    })
    .toUpperCase();

  const padX = 84;
  const topPad = 390;
  const titleSize = 50;
  const bodySize = 28;
  const metaSize = 21;

  const units = countdown
    ? [
        { label: "MONTHS", value: countdown.months },
        { label: "DAYS", value: countdown.days },
        { label: "HOURS", value: countdown.hours },
        { label: "MINUTES", value: countdown.minutes },
        { label: "SECONDS", value: countdown.seconds },
      ]
    : [];

  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#09090b",
          color: "#ffffff",
          paddingLeft: padX,
          paddingRight: padX,
          paddingTop: topPad,
          paddingBottom: 280,
          fontFamily: "sans-serif",
        }}
      >
        <DoomsdayArtwork imageDataUrl={event?.imageDataUrl ?? null} />

        {/* TOP: Regular Daily Tasks in same B&W layout */}
        {hasTasks ? (
          <div
            style={{
              position: "relative",
              display: "flex",
              flexDirection: "column",
              width: "100%",
              backgroundColor: isWhite
                ? "rgba(255, 255, 255, 0.90)"
                : "rgba(9, 9, 11, 0.68)",
              color: fg,
              borderRadius: 30,
              padding: "34px 36px",
            }}
          >
            {/* Date & Tasks Header */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                marginBottom: 28,
              }}
            >
              <div
                style={{
                  fontSize: metaSize,
                  fontWeight: 600,
                  letterSpacing: 3,
                  color: muted,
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
            {visibleToday.length > 0 ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  backgroundColor: hlBg,
                  color: hlFg,
                  borderRadius: 24,
                  padding: 28,
                  marginBottom:
                    visibleTimeline.length > 0 || visibleGeneral.length > 0 ? 30 : 0,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 18,
                    fontWeight: 700,
                    letterSpacing: 2.5,
                    color: hlMuted,
                    marginBottom: 18,
                  }}
                >
                  <span>TODAY · {today.length} DUE</span>
                  <span>PRIORITY</span>
                </div>

                {visibleToday.map((task, idx, arr) => (
                  <div
                    key={task.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      paddingTop: idx === 0 ? 0 : 14,
                      paddingBottom: idx === arr.length - 1 ? 0 : 14,
                      borderBottom:
                        idx === arr.length - 1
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
                        color: isOverdue(task, now) ? hlWarnFg : hlMuted,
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
                  marginBottom: visibleGeneral.length > 0 ? 26 : 0,
                }}
              >
                <div
                  style={{
                    fontSize: 18,
                    fontWeight: 700,
                    letterSpacing: 2.5,
                    color: muted,
                    marginBottom: 10,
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
                      paddingTop: 12,
                      paddingBottom: 12,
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
                    fontSize: 18,
                    fontWeight: 700,
                    letterSpacing: 2.5,
                    color: muted,
                    marginBottom: 10,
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
                      paddingTop: 12,
                      paddingBottom: 12,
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
        ) : !countdown ? (
          <div
            style={{
              position: "relative",
              display: "flex",
              flexDirection: "column",
              width: "100%",
              backgroundColor: isWhite
                ? "rgba(255, 255, 255, 0.90)"
                : "rgba(9, 9, 11, 0.68)",
              color: fg,
              borderRadius: 30,
              padding: "34px 36px",
            }}
          >
            <div
              style={{
                fontSize: metaSize,
                fontWeight: 600,
                letterSpacing: 3,
                color: muted,
                marginBottom: 8,
              }}
            >
              {dateText}
            </div>
            <div style={{ fontSize: titleSize, fontWeight: 700, letterSpacing: -1 }}>
              Tasks
            </div>
            <div style={{ fontSize: bodySize, color: muted, marginTop: 18 }}>
              All clear for today.
            </div>
          </div>
        ) : (
          <div style={{ display: "flex" }} />
        )}

        {/* BOTTOM: Countdown pinned in lower third when a Special Event exists */}
        {countdown ? (
          <div
            style={{
              position: "relative",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              width: "100%",
              marginTop: "auto",
            }}
          >
            <span
              style={{
                fontSize: 32,
                fontWeight: 700,
                letterSpacing: 8,
                color: "#ffffff",
                marginBottom: 24,
                textAlign: "center",
              }}
            >
              {countdown.title}
            </span>

            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "center",
                gap: 16,
              }}
            >
              {units.map((unit, idx) => (
                <React.Fragment key={unit.label}>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                    }}
                  >
                    <span
                      style={{
                        fontSize: 58,
                        fontWeight: 400,
                        letterSpacing: 4,
                        color: "#ffffff",
                        lineHeight: 1,
                      }}
                    >
                      {spacedTwoDigits(unit.value)}
                    </span>
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        letterSpacing: 3,
                        color: "rgba(255, 255, 255, 0.85)",
                        marginTop: 12,
                      }}
                    >
                      {unit.label}
                    </span>
                  </div>

                  {idx < units.length - 1 ? (
                    <span
                      aria-hidden="true"
                      style={{
                        fontSize: 50,
                        fontWeight: 400,
                        color: "rgba(255, 255, 255, 0.9)",
                        lineHeight: 0.95,
                        paddingTop: 2,
                      }}
                    >
                      :
                    </span>
                  ) : null}
                </React.Fragment>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex" }} />
        )}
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
}
