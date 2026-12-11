import React from "react";

type ArtworkProps = {
  imageDataUrl?: string | null;
};

/**
 * Special event wallpaper backdrop for ImageResponse.
 * Renders the user-uploaded image data URL when present, otherwise a clean dark canvas.
 */
export function DoomsdayArtwork({ imageDataUrl }: ArtworkProps) {
  const resolvedSrc =
    imageDataUrl && imageDataUrl.startsWith("data:image/") ? imageDataUrl : null;

  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        display: "flex",
        backgroundColor: "#09090b",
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
          backgroundImage: resolvedSrc
            ? "linear-gradient(180deg, rgba(2,5,3,0.42) 0%, rgba(2,5,3,0.22) 38%, rgba(2,5,3,0.14) 58%, rgba(2,5,3,0.78) 82%, rgba(2,5,3,0.9) 100%)"
            : "linear-gradient(180deg, rgba(24,24,27,0.45) 0%, rgba(9,9,11,0.92) 100%)",
        }}
      />
    </div>
  );
}
