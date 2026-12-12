import { sanitizeHttpUrl } from "@/lib/utils/url";

export interface IncomingShareParams {
  title?: string | null;
  text?: string | null;
  url?: string | null;
}

export type ClassifiedShare =
  | { kind: "empty" }
  | { kind: "game-link"; url: string }
  | { kind: "score"; combinedText: string };

export function combineShareParams(params: IncomingShareParams): string {
  const title = (params.title ?? "").trim();
  const text = (params.text ?? "").trim();
  const url = (params.url ?? "").trim();

  const parts: string[] = [];

  if (title && !text.toLowerCase().includes(title.toLowerCase())) {
    parts.push(title);
  }
  if (text) {
    parts.push(text);
  }
  if (url && !text.includes(url) && !title.includes(url)) {
    parts.push(url);
  }

  return parts.join("\n").trim();
}

function hasScoreOrGridSignals(text: string): boolean {
  if (/\b([0-9X]+)\s*\/\s*(\d+)\b/i.test(text)) return true;
  if (/(?:score|grade|attempts?|guesses?|hints?|pts|par)\b/i.test(text)) {
    return true;
  }
  const emojis = text.match(/[\p{Extended_Pictographic}]/gu);
  return (emojis?.length ?? 0) >= 3;
}

/**
 * Classifies an incoming OS Share Sheet payload into either:
 * - "game-link": a Listdle game link or a browser link share (url + optional title, no score/grid)
 * - "score": a daily game result share (routes to Smart Paste auto-logger)
 * - "empty": no payload provided
 */
export function classifyIncomingShare(
  params: IncomingShareParams
): ClassifiedShare {
  const combinedText = combineShareParams(params);
  if (!combinedText) return { kind: "empty" };

  // Explicit Listdle game link anywhere in the share
  const listdleMatch = combinedText.match(
    /https?:\/\/(?:www\.)?listdle\.com\/games\/[^\s]+/i
  );
  if (listdleMatch) {
    const safe = sanitizeHttpUrl(listdleMatch[0]);
    if (safe) return { kind: "game-link", url: safe };
  }

  // NYT Spelling Bee shares are often ONLY a URL (either puzzle link or badge link)—treat as score shares!
  if (
    /nytimes\.com\/puzzles\/spelling-bee/i.test(combinedText) ||
    /nytimes\.com\/badges\/games\/v\d+\/bee\.html/i.test(combinedText)
  ) {
    return { kind: "score", combinedText };
  }

  // Pure URL share (single URL)
  const trimmed = combinedText.trim();
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    const safe = sanitizeHttpUrl(trimmed);
    if (safe) return { kind: "game-link", url: safe };
  }

  // Mobile browser page share: `url` is provided alongside `title`, with empty `text`
  // (or `text` only repeating the URL/title and containing zero score/grid signals).
  const safeParamUrl = sanitizeHttpUrl(params.url);
  const rawText = (params.text ?? "").trim();
  if (
    safeParamUrl &&
    (!rawText ||
      (rawText === (params.url ?? "").trim() && !hasScoreOrGridSignals(combinedText))) &&
    !hasScoreOrGridSignals(params.title ?? "")
  ) {
    return { kind: "game-link", url: safeParamUrl };
  }

  return { kind: "score", combinedText };
}
