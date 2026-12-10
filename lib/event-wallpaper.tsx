import React from "react";
import { ImageResponse } from "next/og";
import { DoomsdayArtwork } from "@/lib/doomsday-artwork";
import { listServerSpecialEvents } from "@/lib/task-store";
import {
  DEFAULT_SPECIAL_EVENT,
  getEventCountdown,
  nowInTimeZone,
  pickActiveSpecialEvent,
} from "@/lib/tasks";

function spacedTwoDigits(value: number): string {
  const s = String(value).padStart(2, "0");
  return `${s[0]} ${s[1]}`;
}

/** Generates the 1080x2400 or 1920x1080 PNG for the active Special Event. */
export async function renderSpecialEventWallpaper(request: Request) {
  const url = new URL(request.url);
  const size = url.searchParams.get("size") === "desktop" ? "desktop" : "phone";
  const tz = url.searchParams.get("tz") || "Asia/Kolkata";
  const previewId = url.searchParams.get("id");

  const width = size === "phone" ? 1080 : 1920;
  const height = size === "phone" ? 2400 : 1080;

  const now = nowInTimeZone(tz);
  const events = await listServerSpecialEvents().catch(() => [DEFAULT_SPECIAL_EVENT]);
  const { active: event } = pickActiveSpecialEvent(events, now, previewId);
  const countdown = getEventCountdown(event, now);
  const units = [
    { label: "MONTHS", value: countdown.months },
    { label: "DAYS", value: countdown.days },
    { label: "HOURS", value: countdown.hours },
    { label: "MINUTES", value: countdown.minutes },
    { label: "SECONDS", value: countdown.seconds },
  ];

  const isPhone = size === "phone";

  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: isPhone ? "flex-end" : "center",
          backgroundColor: "#020503",
          color: "#ffffff",
          paddingLeft: isPhone ? 48 : 80,
          paddingRight: isPhone ? 48 : 80,
          paddingBottom: isPhone ? 240 : 0,
          fontFamily: "sans-serif",
        }}
      >
        <DoomsdayArtwork size={size} imageDataUrl={event.imageDataUrl} />

        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            width: "100%",
          }}
        >
          <span
            style={{
              fontSize: isPhone ? 32 : 42,
              fontWeight: 700,
              letterSpacing: isPhone ? 8 : 11,
              color: "#ffffff",
              marginBottom: isPhone ? 30 : 34,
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
              gap: isPhone ? 16 : 28,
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
                      fontSize: isPhone ? 58 : 88,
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
                      fontSize: isPhone ? 13 : 16,
                      fontWeight: 700,
                      letterSpacing: 3,
                      color: "rgba(255, 255, 255, 0.85)",
                      marginTop: isPhone ? 14 : 18,
                    }}
                  >
                    {unit.label}
                  </span>
                </div>

                {idx < units.length - 1 ? (
                  <span
                    style={{
                      fontSize: isPhone ? 50 : 78,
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
