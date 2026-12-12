import dns from "dns/promises";
import net from "net";
import {
  extractGameMetadataFromHtml,
  type ImportedGameMetadata,
} from "@/lib/import/scrape";

const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 100_000;
const FETCH_TIMEOUT_MS = 7000;

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)
  ) {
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

export function isPrivateIpAddress(address: string): boolean {
  const lower = address.toLowerCase();
  if (net.isIPv4(lower)) {
    return isPrivateIpv4(lower);
  }
  if (net.isIPv6(lower)) {
    const g = parseIpv6Groups(lower);
    if (!g) return true; // Fail closed
    const allZeroPrefix5 =
      g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0;
    if (
      allZeroPrefix5 &&
      g[5] === 0 &&
      g[6] === 0 &&
      (g[7] === 0 || g[7] === 1)
    ) {
      return true;
    }
    if (allZeroPrefix5 && g[5] === 0xffff) {
      const v4 = `${g[6] >> 8}.${g[6] & 0xff}.${g[7] >> 8}.${g[7] & 0xff}`;
      return isPrivateIpv4(v4);
    }
    if (
      (allZeroPrefix5 && g[5] === 0) ||
      (g[0] === 0 &&
        g[1] === 0 &&
        g[2] === 0 &&
        g[3] === 0 &&
        g[4] === 0xffff &&
        g[5] === 0)
    ) {
      return true;
    }
    if (g[0] === 0x0064 && g[1] === 0xff9b) return true; // NAT64
    if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // Discard
    if (g[0] === 0x2002) return true; // 6to4
    if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // Documentation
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

async function readBoundedText(
  res: Response,
  maxBytes: number
): Promise<string> {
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
        result += decoder.decode(value.subarray(0, remaining), {
          stream: false,
        });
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

export async function fetchGameMetadataSafely(
  rawInput: string
): Promise<
  | { ok: true; game: ImportedGameMetadata }
  | { ok: false; status: number; error: string }
> {
  const trimmed = rawInput.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return {
      ok: false,
      status: 400,
      error:
        "Please enter a valid domain URL (e.g. https://listdle.com/games/wonderhop/).",
    };
  }

  const normalizedInput = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let currentUrl: URL;
  try {
    currentUrl = new URL(normalizedInput);
  } catch {
    return { ok: false, status: 400, error: "Invalid URL format." };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    let finalRes: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const validationErr = await assertPublicTarget(currentUrl);
      if (validationErr) {
        return { ok: false, status: 400, error: validationErr };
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
          return {
            ok: false,
            status: 502,
            error: "Redirect response missing Location header.",
          };
        }
        if (hop === MAX_REDIRECTS) {
          return {
            ok: false,
            status: 502,
            error: "Too many redirects while fetching that link.",
          };
        }
        try {
          currentUrl = new URL(location, currentUrl);
        } catch {
          return {
            ok: false,
            status: 502,
            error: "Invalid redirect target URL.",
          };
        }
        continue;
      }

      finalRes = res;
      break;
    }

    if (!finalRes) {
      return { ok: false, status: 502, error: "Unable to fetch that URL." };
    }

    if (!finalRes.ok) {
      return {
        ok: false,
        status: 502,
        error: `Could not fetch that page (HTTP ${finalRes.status}).`,
      };
    }

    const contentType = (
      finalRes.headers.get("content-type") ?? ""
    ).toLowerCase();
    if (
      contentType &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml+xml")
    ) {
      return {
        ok: false,
        status: 400,
        error: "That link does not point to an HTML web page.",
      };
    }

    const snippet = await readBoundedText(finalRes, MAX_HTML_BYTES);
    const metadata = extractGameMetadataFromHtml(
      snippet,
      currentUrl.toString()
    );
    return { ok: true, game: metadata };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      status: 502,
      error: isAbort
        ? "Request timed out while fetching that link."
        : "Unable to reach that URL right now. You can still add it manually below.",
    };
  } finally {
    clearTimeout(timeout);
  }
}
