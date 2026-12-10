import fs from "node:fs";
import path from "node:path";
import React from "react";

let cachedDefaultBgDataUrl: string | null = null;

function getDefaultBgDataUrl(): string | null {
  if (cachedDefaultBgDataUrl !== null) return cachedDefaultBgDataUrl;
  try {
    const filePath = path.join(process.cwd(), "public", "doomsday-bg.jpg");
    const buffer = fs.readFileSync(filePath);
    cachedDefaultBgDataUrl = `data:image/jpeg;base64,${buffer.toString("base64")}`;
    return cachedDefaultBgDataUrl;
  } catch {
    return null;
  }
}

type ArtworkProps = {
  imageDataUrl?: string | null;
};

/**
 * Special event wallpaper backdrop for ImageResponse.
 * Renders the user-uploaded image data URL when present, otherwise falls back
 * to public/doomsday-bg.jpg, with a smooth gradient scrim behind the timer.
 */
export function DoomsdayArtwork({ imageDataUrl }: ArtworkProps) {
  const resolvedSrc =
    imageDataUrl && imageDataUrl.startsWith("data:image/")
      ? imageDataUrl
      : getDefaultBgDataUrl();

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
      {resolvedSrc ? (
        <img
          src={resolvedSrc}
          alt=""
          width={1080}
          height={2400}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: 1080,
            height: 2400,
            objectFit: "cover",
            objectPosition: "center top",
          }}
        />
      ) : null}

      <div
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          display: "flex",
          backgroundImage:
            "linear-gradient(180deg, rgba(2,5,3,0.42) 0%, rgba(2,5,3,0.22) 38%, rgba(2,5,3,0.14) 58%, rgba(2,5,3,0.78) 82%, rgba(2,5,3,0.9) 100%)",
        }}
      />
    </div>
  );
}
