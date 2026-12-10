import React from "react";
import { ImageResponse } from "next/og";
import { DoomsdayArtwork } from "@/lib/doomsday-artwork";
import { listServerSpecialEvents, listServerTasks } from "@/lib/task-store";
import {
  DEFAULT_SPECIAL_EVENT,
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
 * Generates the 1080x2400 or 1920x1080 PNG for the active Special Event:
 * - Tasks appear in the same Black & White layout near the top (when present)
 * - Countdown always stays anchored at the bottom
 */
export async function renderSpecialEventWallpaper(request: Request) {
  const url = new URL(request.url);
  const size = url.searchParams.get("size") === "desktop" ? "desktop" : "phone";
  const tone = url.searchParams.get("tone") === "white" ? "white" : "black";
  const tz = url.searchParams.get("tz") || "Asia/Kolkata";
  const previewId = url.searchParams.get("id");
  const showTasks = url.searchParams.get("tasks") !== "0";

  const width = size === "phone" ? 1080 : 1920;
  const height = size === "phone" ? 2400 : 1080;
  const isPhone = size === "phone";

  const now = nowInTimeZone(tz, url.searchParams.get("at"));
  const [events, tasks] = await Promise.all([
    listServerSpecialEvents().catch(() => [DEFAULT_SPECIAL_EVENT]),
    showTasks ? listServerTasks().catch(() => []) : Promise.resolve([]),
  ]);

  const { active: event } = pickActiveSpecialEvent(events, now, previewId);
  const countdown = getEventCountdown(event, now);
  const { today, timeline, general } = groupTasksForDay(tasks, now);

  const visibleToday = today.slice(0, isPhone ? 4 : 3);
  const visibleTimeline = timeline.slice(0, isPhone ? 5 : 3);
  const visibleGeneral = general.slice(0, isPhone ? 5 : 3);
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

  const padX = isPhone ? 84 : 110;
  const topPad = isPhone ? 390 : 68;
  const titleSize = isPhone ? 50 : 38;
  const bodySize = isPhone ? 28 : 21;
  const metaSize = isPhone ? 21 : 16;

  const units = [
    { label: "MONTHS", value: countdown.months },
    { label: "DAYS", value: countdown.days },
    { label: "HOURS", value: countdown.hours },
    { label: "MINUTES", value: countdown.minutes },
    { label: "SECONDS", value: countdown.seconds },
  ];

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
          backgroundColor: "#020503",
          color: "#ffffff",
          paddingLeft: padX,
          paddingRight: padX,
          paddingTop: topPad,
          paddingBottom: isPhone ? 130 : 56,
          fontFamily: "sans-serif",
        }}
      >
        <DoomsdayArtwork size={size} imageDataUrl={event.imageDataUrl} />

        {/* TOP: Regular Daily Tasks in same B&W layout */}
        {hasTasks ? (
          <div
            style={{
              position: "relative",
              display: "flex",
              flexDirection: "column",
              width: "100%",
              maxWidth: isPhone ? "100%" : 860,
              backgroundColor: isWhite
                ? "rgba(255, 255, 255, 0.90)"
                : "rgba(9, 9, 11, 0.68)",
              color: fg,
              borderRadius: isPhone ? 30 : 20,
              padding: isPhone ? "34px 36px" : "24px 28px",
            }}
          >
            {/* Date & Tasks Header */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                marginBottom: isPhone ? 28 : 18,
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
                  borderRadius: isPhone ? 24 : 16,
                  padding: isPhone ? 28 : 18,
                  marginBottom:
                    visibleTimeline.length > 0 || visibleGeneral.length > 0
                      ? isPhone
                        ? 30
                        : 18
                      : 0,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: isPhone ? 18 : 13,
                    fontWeight: 700,
                    letterSpacing: 2.5,
                    color: hlMuted,
                    marginBottom: isPhone ? 18 : 10,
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
                      paddingTop: idx === 0 ? 0 : isPhone ? 14 : 9,
                      paddingBottom:
                        idx === arr.length - 1 ? 0 : isPhone ? 14 : 9,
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
                  marginBottom: visibleGeneral.length > 0 ? (isPhone ? 26 : 16) : 0,
                }}
              >
                <div
                  style={{
                    fontSize: isPhone ? 18 : 13,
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
                      paddingTop: isPhone ? 12 : 7,
                      paddingBottom: isPhone ? 12 : 7,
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
                    fontSize: isPhone ? 18 : 13,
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
                      paddingTop: isPhone ? 12 : 7,
                      paddingBottom: isPhone ? 12 : 7,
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
        ) : (
          <div style={{ display: "flex" }} />
        )}

        {/* BOTTOM: Countdown ALWAYS pinned down */}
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
              fontSize: isPhone ? 32 : 38,
              fontWeight: 700,
              letterSpacing: isPhone ? 8 : 10,
              color: "#ffffff",
              marginBottom: isPhone ? 24 : 22,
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
              gap: isPhone ? 16 : 26,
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
                      fontSize: isPhone ? 58 : 76,
                      fontWeight: 400,
                      letterSpacing: isPhone ? 4 : 6,
                      color: "#ffffff",
                      lineHeight: 1,
                    }}
                  >
                    {spacedTwoDigits(unit.value)}
                  </span>
                  <span
                    style={{
                      fontSize: isPhone ? 13 : 15,
                      fontWeight: 700,
                      letterSpacing: 3,
                      color: "rgba(255, 255, 255, 0.85)",
                      marginTop: isPhone ? 12 : 14,
                    }}
                  >
                    {unit.label}
                  </span>
                </div>

                {idx < units.length - 1 ? (
                  <span
                    aria-hidden="true"
                    style={{
                      fontSize: isPhone ? 50 : 68,
                      fontWeight: 400,
                      color: "rgba(255, 255, 255, 0.9)",
                      lineHeight: 0.95,
                      paddingTop: isPhone ? 2 : 4,
                    }}
                  >
                    :
                  </span>
                ) : null}
              </React.Fragment>
            ))}
          </div>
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
}
