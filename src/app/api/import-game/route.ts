import { NextResponse } from "next/server";
import { extractGameMetadataFromHtml } from "@/lib/import/scrape";

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower === "::1" ||
    lower === "0.0.0.0"
  ) {
    return true;
  }
  // Block RFC1918 / loopback / link-local IPv4 literals
  const ipv4 = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { url?: string };
    const rawInput = body?.url?.trim();
    if (!rawInput) {
      return NextResponse.json(
        { error: "Please enter a Listdle link or game URL." },
        { status: 400 }
      );
    }

    const normalizedInput = /^https?:\/\//i.test(rawInput)
      ? rawInput
      : `https://${rawInput}`;

    let targetUrl: URL;
    try {
      targetUrl = new URL(normalizedInput);
    } catch {
      return NextResponse.json(
        { error: "Invalid URL format." },
        { status: 400 }
      );
    }

    if (targetUrl.protocol !== "http:" && targetUrl.protocol !== "https:") {
      return NextResponse.json(
        { error: "Only http and https URLs are supported." },
        { status: 400 }
      );
    }

    // Require a valid public domain with a dot (reject bare tokens like "not-a-valid-url")
    if (
      !targetUrl.hostname.includes(".") ||
      /\s/.test(rawInput) ||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(targetUrl.hostname)
    ) {
      return NextResponse.json(
        {
          error:
            "Please enter a valid domain URL (e.g. https://listdle.com/games/wonderhop/).",
        },
        { status: 400 }
      );
    }

    if (isPrivateOrBlockedHost(targetUrl.hostname)) {
      return NextResponse.json(
        { error: "Private or local network URLs cannot be imported." },
        { status: 400 }
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);

    let res: Response;
    try {
      res = await fetch(targetUrl.toString(), {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; DailydexBot/1.0; +https://dailydex.app)",
          Accept: "text/html,application/xhtml+xml",
        },
        redirect: "follow",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!res.ok) {
      return NextResponse.json(
        { error: `Could not fetch that page (HTTP ${res.status}).` },
        { status: 502 }
      );
    }

    const fullHtml = await res.text();
    // We only need the head + top of body (keeps parsing instant and bounded)
    const snippet = fullHtml.slice(0, 80_000);
    const metadata = extractGameMetadataFromHtml(snippet, res.url || targetUrl.toString());

    return NextResponse.json({ game: metadata });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      {
        error: isAbort
          ? "Request timed out while fetching that link."
          : "Unable to reach that URL right now. You can still add it manually below.",
      },
      { status: 502 }
    );
  }
}
