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

/**
 * Classifies an incoming OS Share Sheet payload into either:
 * - "game-link": a Listdle game link or bare game URL with no score/grid (routes to /api/import-game)
 * - "score": a daily game result share (routes to Smart Paste auto-logger)
 * - "empty": no payload provided
 */
export function classifyIncomingShare(
  params: IncomingShareParams
): ClassifiedShare {
  const combinedText = combineShareParams(params);
  if (!combinedText) return { kind: "empty" };

  // Explicit Listdle game link anywhere in a link-style share
  const listdleMatch = combinedText.match(
    /https?:\/\/(?:www\.)?listdle\.com\/games\/[^\s]+/i
  );
  if (listdleMatch) {
    return { kind: "game-link", url: listdleMatch[0] };
  }

  // NYT Spelling Bee shares are often ONLY a URL—treat those as score shares!
  if (/nytimes\.com\/puzzles\/spelling-bee/i.test(combinedText)) {
    return { kind: "score", combinedText };
  }

  // Pure URL share (single URL, no score numbers or emoji grid)
  const trimmed = combinedText.trim();
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    return { kind: "game-link", url: trimmed };
  }

  return { kind: "score", combinedText };
}
