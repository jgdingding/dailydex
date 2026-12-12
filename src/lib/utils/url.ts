/**
 * Validates and normalizes an external HTTP(S) URL.
 * Rejects javascript:, data:, file:, vbscript:, and malformed URLs.
 */
export function sanitizeHttpUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

export function extractSafeHost(raw: string | null | undefined): string {
  const safe = sanitizeHttpUrl(raw);
  if (!safe) return "";
  try {
    return new URL(safe).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function extractSafeOriginPath(raw: string | null | undefined): {
  host: string;
  pathname: string;
} | null {
  const safe = sanitizeHttpUrl(raw);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    return {
      host: parsed.hostname.replace(/^www\./i, "").toLowerCase(),
      pathname: parsed.pathname.replace(/\/+$/, "").toLowerCase() || "/",
    };
  } catch {
    return null;
  }
}

export const MULTI_GAME_HOSTS = new Set([
  "nytimes.com",
  "linkedin.com",
  "routle.city",
  "less.gg",
  "lessgames.com",
  "mayhex.gg",
  "listdle.com",
]);

export function urlsMatchSameGame(
  urlA: string | null | undefined,
  urlB: string | null | undefined
): boolean {
  const a = extractSafeOriginPath(urlA);
  const b = extractSafeOriginPath(urlB);
  if (!a || !b || a.host !== b.host) return false;
  if (MULTI_GAME_HOSTS.has(a.host)) {
    return a.pathname !== "/" && a.pathname === b.pathname;
  }
  return true;
}
