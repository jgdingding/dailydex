import { NextResponse } from "next/server";
import { fetchGameMetadataSafely } from "@/lib/import/fetch-safe";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 25;

const ipHits = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now();
  if (ipHits.size > 1000) {
    for (const [key, entry] of ipHits.entries()) {
      if (now > entry.resetAt) ipHits.delete(key);
    }
  }
  const existing = ipHits.get(clientKey);
  if (!existing || now > existing.resetAt) {
    ipHits.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  existing.count += 1;
  return true;
}

export async function POST(request: Request) {
  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!checkRateLimit(clientIp)) {
    return NextResponse.json(
      { error: "Too many import requests. Please wait a minute and try again." },
      { status: 429 }
    );
  }

  try {
    const body = (await request.json()) as { url?: string };
    const result = await fetchGameMetadataSafely(body?.url ?? "");
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }
    return NextResponse.json({ game: result.game });
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }
}
