import { safeEqual } from "@/lib/admin-auth";

/** Shared webhook key check for automated phone/Gmail ingestion routes. */
export function isIngestAuthorized(request: Request): boolean {
  const configuredKey = process.env.EXPENSE_INGEST_KEY ?? "";
  if (!configuredKey) return true;

  const headerKey = request.headers.get("x-ingest-key") ?? "";
  if (headerKey && safeEqual(headerKey, configuredKey)) return true;

  const authHeader = request.headers.get("authorization") ?? "";
  if (authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token && safeEqual(token, configuredKey)) return true;
  }

  const url = new URL(request.url);
  const queryKey = url.searchParams.get("key") ?? "";
  if (queryKey && safeEqual(queryKey, configuredKey)) return true;

  return false;
}
