import type { GameCategory, ScoringKind } from "@/types/dailydex";
import { sanitizeHttpUrl } from "@/lib/utils/url";

export interface ImportedGameMetadata {
  name: string;
  shortName: string;
  url: string;
  sourceUrl: string;
  description: string;
  category: GameCategory;
  icon: string;
  accentColor: string;
  publisher?: string;
  scoringKind: ScoringKind;
  scoreUnit: string;
  lowerIsBetter: boolean;
  hasWinLoss: boolean;
  fromListdle: boolean;
  imageUrl?: string;
}

function safeFromCodePoint(codePoint: number): string {
  if (
    !Number.isInteger(codePoint) ||
    codePoint < 0 ||
    codePoint > 0x10ffff ||
    (codePoint >= 0xd800 && codePoint <= 0xdfff)
  ) {
    return "";
  }
  return String.fromCodePoint(codePoint);
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) =>
      safeFromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_m, dec) => safeFromCodePoint(Number(dec)))
    .trim();
}

export function cleanPlayableUrl(rawUrl: string): string {
  const safe = sanitizeHttpUrl(rawUrl);
  if (!safe) return "";
  try {
    const parsed = new URL(safe);
    for (const key of Array.from(parsed.searchParams.keys())) {
      const lower = key.toLowerCase();
      if (
        lower.startsWith("utm_") ||
        lower === "ref" ||
        lower === "source" ||
        lower === "src"
      ) {
        parsed.searchParams.delete(key);
      }
    }
    const cleaned = parsed.toString();
    return cleaned.endsWith("/") && parsed.pathname === "/"
      ? cleaned.slice(0, -1)
      : cleaned;
  } catch {
    return "";
  }
}

function mapCategoryFromText(text: string): {
  category: GameCategory;
  icon: string;
  accentColor: string;
} {
  const lower = text.toLowerCase();
  if (
    /geo|map|country|countries|city|transit|subway|world|flag|travel/.test(
      lower
    )
  ) {
    return { category: "geography", icon: "🌍", accentColor: "#0ea5e9" };
  }
  if (/word|anagram|crossword|cryptic|letter|spelling|vocab/.test(lower)) {
    return { category: "word", icon: "🔤", accentColor: "#9333ea" };
  }
  if (
    /trivia|quiz|survey|answer|history|movie|film|music|song|sport/.test(lower)
  ) {
    const icon = /movie|film/.test(lower)
      ? "🎬"
      : /music|song/.test(lower)
        ? "🎵"
        : /sport/.test(lower)
          ? "🏆"
          : "💡";
    return { category: "trivia", icon, accentColor: "#10b981" };
  }
  if (/logic|math|number|sudoku|chess|grid|strategy|puzzle/.test(lower)) {
    return { category: "logic", icon: "🧠", accentColor: "#f59e0b" };
  }
  if (/percept|color|colour|visual|eye|audio|ear|estimate|price/.test(lower)) {
    return { category: "perception", icon: "🎯", accentColor: "#8b5cf6" };
  }
  return { category: "custom", icon: "🎮", accentColor: "#ec4899" };
}

function extractMetaContent(html: string, key: string): string | null {
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`,
      "i"
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`,
      "i"
    ),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) return decodeHtmlEntities(match[1]);
  }
  return null;
}

function extractJsonLdBlocks(html: string): Array<Record<string, unknown>> {
  const blocks: Array<Record<string, unknown>> = [];
  const regex =
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === "object") {
            blocks.push(item as Record<string, unknown>);
          }
        }
      } else if (parsed && typeof parsed === "object") {
        blocks.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return blocks;
}

/**
 * Pure HTML metadata extractor tuned for Listdle game pages (JSON-LD SoftwareApplication
 * + BreadcrumbList) and generic daily game websites (OpenGraph + title/meta tags).
 */
export function extractGameMetadataFromHtml(
  html: string,
  sourceUrl: string
): ImportedGameMetadata {
  const cleanSourceUrl = cleanPlayableUrl(sourceUrl);
  const fromListdle = /(?:^|\.)listdle\.com$/i.test(
    (() => {
      try {
        return new URL(cleanSourceUrl || sourceUrl).hostname;
      } catch {
        return "";
      }
    })()
  );

  const jsonLd = extractJsonLdBlocks(html);
  const appSchema = jsonLd.find(
    (b) =>
      b["@type"] === "SoftwareApplication" ||
      b["@type"] === "VideoGame" ||
      b["@type"] === "WebApplication"
  );
  const breadcrumbSchema = jsonLd.find((b) => b["@type"] === "BreadcrumbList");

  const ogTitle = extractMetaContent(html, "og:title");
  const ogDesc = extractMetaContent(html, "og:description");
  const ogImageRaw = extractMetaContent(html, "og:image");
  const ogImage = sanitizeHttpUrl(ogImageRaw);
  const metaDesc = extractMetaContent(html, "description");
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : "";

  // 1. Name
  let name =
    typeof appSchema?.name === "string" ? decodeHtmlEntities(appSchema.name) : "";
  if (!name) {
    const candidate = ogTitle || rawTitle;
    name = candidate
      .replace(/\s*\|\s*Listdle\s*$/i, "")
      .replace(
        /\s*[-–—:|]\s*(?:Daily|The\s+Daily|Free\s+Daily|Play\s+Online).*$/i,
        ""
      )
      .trim();
  }
  if (!name) {
    try {
      const host = new URL(cleanSourceUrl || sourceUrl).hostname.replace(
        /^www\./,
        ""
      );
      const core = host.split(".")[0] ?? "Daily Game";
      name = core.charAt(0).toUpperCase() + core.slice(1);
    } catch {
      name = "Daily Game";
    }
  }

  // 2. Playable URL (strictly validated HTTP(S), preferring JSON-LD app.url on Listdle)
  let playableUrl = cleanSourceUrl;
  if (typeof appSchema?.url === "string") {
    const sanitizedAppUrl = cleanPlayableUrl(appSchema.url);
    if (sanitizedAppUrl) {
      playableUrl = sanitizedAppUrl;
    }
  }

  // 3. Description (safe hostname fallback — never throws on invalid URL)
  let fallbackHost = "web";
  try {
    if (playableUrl) {
      fallbackHost = new URL(playableUrl).hostname.replace(/^www\./, "");
    }
  } catch {
    fallbackHost = "web";
  }

  const description =
    (typeof appSchema?.description === "string"
      ? decodeHtmlEntities(appSchema.description)
      : "") ||
    ogDesc ||
    metaDesc ||
    `Imported from ${fallbackHost}.`;

  // 4. Publisher / Creator
  let publisher: string | undefined;
  const author = appSchema?.author;
  if (author && typeof author === "object" && "name" in author) {
    const authorName = (author as { name?: unknown }).name;
    if (typeof authorName === "string" && authorName.trim()) {
      publisher = decodeHtmlEntities(authorName);
    }
  }

  // 5. Category from BreadcrumbList or title/description
  let categoryHint = "";
  if (breadcrumbSchema && Array.isArray(breadcrumbSchema.itemListElement)) {
    const crumbs = breadcrumbSchema.itemListElement as Array<{
      name?: string;
      item?: string;
    }>;
    const catCrumb = crumbs.find(
      (c) =>
        typeof c.item === "string" && c.item.toLowerCase().includes("/category/")
    );
    if (catCrumb) {
      categoryHint = `${catCrumb.name ?? ""} ${catCrumb.item ?? ""}`;
    }
  }
  const mapped = mapCategoryFromText(
    `${categoryHint} ${ogTitle ?? ""} ${description}`
  );

  // 6. Scoring defaults
  const guessGame = /\b(guess|tries|attempts|frames|chances)\b/i.test(
    `${ogTitle ?? ""} ${description}`
  );
  const scoringKind: ScoringKind = guessGame ? "attempts" : "points";
  const scoreUnit = guessGame ? "guesses" : "pts";
  const lowerIsBetter = guessGame;
  const hasWinLoss = guessGame;

  return {
    name,
    shortName: name.slice(0, 14),
    url: playableUrl,
    sourceUrl: cleanSourceUrl,
    description,
    category: mapped.category,
    icon: mapped.icon,
    accentColor: mapped.accentColor,
    publisher: publisher ?? (fromListdle ? "Listdle" : undefined),
    scoringKind,
    scoreUnit,
    lowerIsBetter,
    hasWinLoss,
    fromListdle,
    imageUrl: ogImage || undefined,
  };
}
