import type { Metadata } from "next";
import { DoomsdayView } from "@/components/doomsday-view";

export const metadata: Metadata = {
  title: "TrackLoop — Special Event",
  description: "Upload a custom wallpaper image with a live countdown for a special event.",
};

export default function EventPage() {
  return <DoomsdayView />;
}
