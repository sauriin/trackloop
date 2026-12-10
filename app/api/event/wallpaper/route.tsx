import { renderSpecialEventWallpaper } from "@/lib/event-wallpaper";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return renderSpecialEventWallpaper(request);
}
