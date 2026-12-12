import { NextResponse } from "next/server";
import dns from "dns/promises";
import net from "net";
import { extractGameMetadataFromHtml } from "@/lib/import/scrape";

const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 100_000;
const FETCH_TIMEOUT_MS = 7000;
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

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) || // Link-local / cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) || // Benchmarking
    a >= 224 // Multicast & reserved
  );
}

function parseIpv6Groups(address: string): number[] | null {
  const clean = address.split("%")[0].toLowerCase();
  // Convert trailing dotted-quad IPv4 (e.g. ::ffff:127.0.0.1) into two hex groups
  const v4TailMatch = clean.match(/^(.*):(\d+\.\d+\.\d+\.\d+)$/);
  let normalized = clean;
  if (v4TailMatch) {
    const octets = v4TailMatch[2].split(".").map(Number);
    if (
      octets.length !== 4 ||
      octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)
    ) {
      return null;
    }
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${v4TailMatch[1]}:${hi}:${lo}`;
  }

  const doubleColonParts = normalized.split("::");
  if (doubleColonParts.length > 2) return null;

  const parsePart = (part: string): number[] | null => {
    if (!part) return [];
    const tokens = part.split(":");
    const nums: number[] = [];
    for (const tok of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
      nums.push(parseInt(tok, 16));
    }
    return nums;
  };

  if (doubleColonParts.length === 1) {
    const groups = parsePart(doubleColonParts[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parsePart(doubleColonParts[0]);
  const right = parsePart(doubleColonParts[1]);
  if (!left || !right || left.length + right.length > 7) return null;
  const missing = 8 - (left.length + right.length);
  return [...left, ...Array<number>(missing).fill(0), ...right];
}

function isPrivateIpAddress(address: string): boolean {
  const lower = address.toLowerCase();
  if (net.isIPv4(lower)) {
    return isPrivateIpv4(lower);
  }
  if (net.isIPv6(lower)) {
    const g = parseIpv6Groups(lower);
    if (!g) return true; // Fail closed on unparseable IPv6
    const allZeroPrefix5 =
      g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0;
    // Unspecified (::) and Loopback (::1)
    if (allZeroPrefix5 && g[5] === 0 && g[6] === 0 && (g[7] === 0 || g[7] === 1)) {
      return true;
    }
    // IPv4-mapped IPv6 (::ffff:0:0/96) — handles both dotted and hex notation (e.g. ::ffff:a9fe:a9fe)
    if (allZeroPrefix5 && g[5] === 0xffff) {
      const v4 = `${g[6] >> 8}.${g[6] & 0xff}.${g[7] >> 8}.${g[7] & 0xff}`;
      return isPrivateIpv4(v4);
    }
    // IPv4-compatible (::/96) or IPv4-translated (::ffff:0:0:0/96)
    if (
      (allZeroPrefix5 && g[5] === 0) ||
      (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0xffff && g[5] === 0)
    ) {
      return true;
    }
    // NAT64 (64:ff9b::/96 & 64:ff9b:1::/48)
    if (g[0] === 0x0064 && g[1] === 0xff9b) return true;
    // Discard-only (100::/64)
    if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true;
    // 6to4 (2002::/16)
    if (g[0] === 0x2002) return true;
    // Documentation (2001:db8::/32)
    if (g[0] === 0x2001 && g[1] === 0x0db8) return true;
    // Unique local (fc00::/7), link-local (fe80::/10), site-local (fec0::/10), multicast (ff00::/8)
    if (
      (g[0] & 0xfe00) === 0xfc00 ||
      (g[0] & 0xffc0) === 0xfe80 ||
      (g[0] & 0xffc0) === 0xfec0 ||
      (g[0] & 0xff00) === 0xff00
    ) {
      return true;
    }
    return false;
  }
  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower.endsWith(".localhost") ||
    lower === "metadata.google.internal"
  ) {
    return true;
  }
  if (net.isIP(lower)) {
    return isPrivateIpAddress(lower);
  }
  if (!lower.includes(".") || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(lower)) {
    return true;
  }
  return false;
}

async function assertPublicTarget(url: URL): Promise<string | null> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "Only http and https URLs are supported.";
  }
  if (isBlockedHostname(url.hostname)) {
    return "Please enter a valid public domain URL (e.g. https://listdle.com/games/wonderhop/).";
  }

  try {
    const records = await dns.lookup(url.hostname, { all: true });
    if (records.length === 0) {
      return "Could not resolve that domain.";
    }
    for (const rec of records) {
      if (isPrivateIpAddress(rec.address)) {
        return "Private or internal network URLs cannot be imported.";
      }
    }
  } catch {
    return "Could not resolve that domain name.";
  }

  return null;
}

async function readBoundedText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let result = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - totalBytes;
      if (value.byteLength >= remaining) {
        result += decoder.decode(value.subarray(0, remaining), { stream: false });
        await reader.cancel();
        break;
      }
      totalBytes += value.byteLength;
      result += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }

  return result;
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
    const rawInput = body?.url?.trim();
    if (!rawInput || /\s/.test(rawInput)) {
      return NextResponse.json(
        {
          error:
            "Please enter a valid domain URL (e.g. https://listdle.com/games/wonderhop/).",
        },
        { status: 400 }
      );
    }

    const normalizedInput = /^https?:\/\//i.test(rawInput)
      ? rawInput
      : `https://${rawInput}`;

    let currentUrl: URL;
    try {
      currentUrl = new URL(normalizedInput);
    } catch {
      return NextResponse.json(
        { error: "Invalid URL format." },
        { status: 400 }
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let finalRes: Response | null = null;
    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const validationErr = await assertPublicTarget(currentUrl);
        if (validationErr) {
          return NextResponse.json({ error: validationErr }, { status: 400 });
        }

        const res = await fetch(currentUrl.toString(), {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (compatible; DailydexBot/1.0; +https://dailydex.app)",
            Accept: "text/html,application/xhtml+xml",
          },
          redirect: "manual",
          signal: controller.signal,
        });

        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get("location");
          if (!location) {
            return NextResponse.json(
              { error: "Redirect response missing Location header." },
              { status: 502 }
            );
          }
          if (hop === MAX_REDIRECTS) {
            return NextResponse.json(
              { error: "Too many redirects while fetching that link." },
              { status: 502 }
            );
          }
          try {
            currentUrl = new URL(location, currentUrl);
          } catch {
            return NextResponse.json(
              { error: "Invalid redirect target URL." },
              { status: 502 }
            );
          }
          continue;
        }

        finalRes = res;
        break;
      }

      if (!finalRes) {
        return NextResponse.json(
          { error: "Unable to fetch that URL." },
          { status: 502 }
        );
      }

      if (!finalRes.ok) {
        return NextResponse.json(
          { error: `Could not fetch that page (HTTP ${finalRes.status}).` },
          { status: 502 }
        );
      }

      const contentType = (finalRes.headers.get("content-type") ?? "").toLowerCase();
      if (
        contentType &&
        !contentType.includes("text/html") &&
        !contentType.includes("application/xhtml+xml")
      ) {
        return NextResponse.json(
          { error: "That link does not point to an HTML web page." },
          { status: 400 }
        );
      }

      const snippet = await readBoundedText(finalRes, MAX_HTML_BYTES);
      const metadata = extractGameMetadataFromHtml(
        snippet,
        currentUrl.toString()
      );

      return NextResponse.json({ game: metadata });
    } finally {
      clearTimeout(timeout);
    }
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
