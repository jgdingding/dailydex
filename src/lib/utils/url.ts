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

/**
 * Strips common domain extensions and non-alphanumeric characters so variants like
 * "Pinpoint SF", "PinpointSF", and "pinpointsf.com" all normalize to "pinpointsf".
 */
export function normalizeGameNameKey(name: string | null | undefined): string {
  return (name ?? "")
    .trim()
    .toLowerCase()
    .replace(/\.(?:com|io|gg|app|net|org|co|wtf|earth|city|me|game)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Returns canonical identity tokens for a game so two users' independent custom copies
 * of the same game (e.g. different custom-* IDs for Pinpoint SF or Seedle) merge cleanly
 * on Friends Head-to-Head and deduplicate on "+ Track".
 */
export function getGameIdentityTokens(game: {
  id: string;
  name: string;
  url?: string;
  isCustom?: boolean;
}): string[] {
  const tokens: string[] = [];
  const originPath = extractSafeOriginPath(game.url);
  if (originPath) {
    if (MULTI_GAME_HOSTS.has(originPath.host)) {
      if (originPath.pathname !== "/") {
        tokens.push(`url:${originPath.host}${originPath.pathname}`);
      }
    } else {
      tokens.push(`url:${originPath.host}`);
    }
  }

  const nameKey = normalizeGameNameKey(game.name);
  if (nameKey.length >= 3) {
    tokens.push(`name:${nameKey}`);
  }

  if (!game.isCustom || tokens.length === 0) {
    tokens.push(`id:${game.id}`);
  }
  return tokens;
}

export function gamesRepresentSameGame(
  a: { id: string; name: string; url?: string; isCustom?: boolean },
  b: { id: string; name: string; url?: string; isCustom?: boolean }
): boolean {
  if (a.id === b.id) return true;
  // Two different built-in catalog games are always distinct
  if (!a.isCustom && !b.isCustom) return false;
  const tokensA = new Set(getGameIdentityTokens(a));
  return getGameIdentityTokens(b).some((t) => tokensA.has(t));
}
