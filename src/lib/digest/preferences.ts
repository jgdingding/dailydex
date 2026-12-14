import type { DigestFormat } from "@/types/dailydex";

export const DIGEST_PREFS_STORAGE_KEY = "dailydex_digest_prefs_v1";

export interface DigestPreferences {
  format: DigestFormat;
  includeLinks: boolean;
  includeStreak: boolean;
  includeUnplayedCount: boolean;
}

export const DEFAULT_DIGEST_PREFS: DigestPreferences = {
  format: "compact",
  includeLinks: true,
  includeStreak: true,
  includeUnplayedCount: true,
};

const VALID_FORMATS = new Set<DigestFormat>([
  "compact",
  "full",
  "spoiler-safe",
]);

export function parseDigestPreferences(raw: string | null): DigestPreferences {
  if (!raw) return { ...DEFAULT_DIGEST_PREFS };
  try {
    const parsed = JSON.parse(raw) as Partial<DigestPreferences>;
    if (!parsed || typeof parsed !== "object") {
      return { ...DEFAULT_DIGEST_PREFS };
    }
    return {
      format:
        typeof parsed.format === "string" &&
        VALID_FORMATS.has(parsed.format as DigestFormat)
          ? (parsed.format as DigestFormat)
          : DEFAULT_DIGEST_PREFS.format,
      includeLinks:
        typeof parsed.includeLinks === "boolean"
          ? parsed.includeLinks
          : DEFAULT_DIGEST_PREFS.includeLinks,
      includeStreak:
        typeof parsed.includeStreak === "boolean"
          ? parsed.includeStreak
          : DEFAULT_DIGEST_PREFS.includeStreak,
      includeUnplayedCount:
        typeof parsed.includeUnplayedCount === "boolean"
          ? parsed.includeUnplayedCount
          : DEFAULT_DIGEST_PREFS.includeUnplayedCount,
    };
  } catch {
    return { ...DEFAULT_DIGEST_PREFS };
  }
}

export function loadDigestPreferences(): DigestPreferences {
  if (typeof window === "undefined") return { ...DEFAULT_DIGEST_PREFS };
  try {
    return parseDigestPreferences(
      window.localStorage.getItem(DIGEST_PREFS_STORAGE_KEY)
    );
  } catch {
    return { ...DEFAULT_DIGEST_PREFS };
  }
}

export function saveDigestPreferences(prefs: DigestPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      DIGEST_PREFS_STORAGE_KEY,
      JSON.stringify(prefs)
    );
  } catch {
    // ignore storage quota / private mode errors
  }
}
