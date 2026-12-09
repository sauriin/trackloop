import fs from "node:fs";
import path from "node:path";
import React from "react";

let cachedBgDataUrl: string | null = null;

function getDoomsdayBgDataUrl(): string | null {
  if (cachedBgDataUrl !== null) return cachedBgDataUrl;
  try {
    const filePath = path.join(process.cwd(), "public", "doomsday-bg.jpg");
    const buffer = fs.readFileSync(filePath);
    cachedBgDataUrl = `data:image/jpeg;base64,${buffer.toString("base64")}`;
    return cachedBgDataUrl;
  } catch {
    return null;
  }
}

type ArtworkProps = {
  size: "phone" | "desktop";
};

/**
 * Photorealistic Doctor Doom lock-screen backdrop loaded from public/doomsday-bg.jpg.
 * Keeps his masked face and emerald hood unobstructed in the upper half (phone)
 * or right side (desktop), with a smooth gradient scrim behind overlaid tasks.
 */
export function DoomsdayArtwork({ size }: ArtworkProps) {
  const isPhone = size === "phone";
  const bgDataUrl = getDoomsdayBgDataUrl();

  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        display: "flex",
        backgroundColor: "#020503",
      }}
    >
      {bgDataUrl ? (
        <img
          src={bgDataUrl}
          alt=""
          width={isPhone ? 1080 : 960}
          height={isPhone ? 2400 : 1080}
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            width: isPhone ? 1080 : 960,
            height: isPhone ? 2400 : 1080,
            objectFit: "cover",
            objectPosition: isPhone ? "center top" : "center 18%",
          }}
        />
      ) : null}

      {/* Smooth dark gradient scrim so lower/left tasks read cleanly without covering Doom's face */}
      <div
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          display: "flex",
          backgroundImage: isPhone
            ? "linear-gradient(180deg, rgba(2,5,3,0) 0%, rgba(2,5,3,0) 42%, rgba(2,5,3,0.68) 58%, rgba(2,5,3,0.92) 100%)"
            : "linear-gradient(90deg, rgba(2,5,3,0.98) 0%, rgba(2,5,3,0.94) 48%, rgba(2,5,3,0.28) 72%, rgba(2,5,3,0) 100%)",
        }}
      />
    </div>
  );
}
