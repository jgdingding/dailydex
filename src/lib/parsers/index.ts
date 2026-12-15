import type {
  EntryOutcome,
  GameDefinition,
  ParsedGameResult,
  ScoringKind,
} from "@/types/dailydex";
import {
  addDays,
  extractDateFromText,
  isValidDateKey,
  toLocalDateKey,
} from "@/lib/utils/date";
import {
  MULTI_GAME_HOSTS,
  normalizeGameNameKey,
} from "@/lib/utils/url";

/**
 * Verified puzzle-number -> date anchors for fixed daily-cadence numbered games.
 * Allows automatic backfilling when a share text has `#N` without an explicit calendar date.
 */
export const PUZZLE_DATE_ANCHORS: Record<
  string,
  { number: number; date: string }
> = {
  perceptle: { number: 147, date: "2026-12-11" },
  "more-less": { number: 467, date: "2026-12-08" },
  krillion: { number: 150, date: "2026-12-12" },
  noillirk: { number: 61, date: "2026-12-15" },
  kabloom: { number: 51, date: "2026-12-15" },
  redactle: { number: 1704, date: "2026-12-05" },
  "nyt-wordle": { number: 0, date: "2021-06-19" },
  "nyt-connections": { number: 1, date: "2023-06-12" },
  "nyt-strands": { number: 1, date: "2024-03-04" },
};

export interface PuzzleAnchorEntry {
  gameId: string;
  date: string;
  puzzleNumber?: string;
}

export function inferDateFromPuzzleNumber(
  gameId: string,
  rawPuzzleNumber: string | undefined,
  refDate: Date = new Date(),
  existingEntries: PuzzleAnchorEntry[] = []
): string | null {
  if (!rawPuzzleNumber) return null;
  const targetNum = Number(rawPuzzleNumber.replace(/,/g, "").trim());
  if (!Number.isInteger(targetNum) || targetNum < 0) return null;

  let anchor = PUZZLE_DATE_ANCHORS[gameId] ?? null;

  // Dynamic fallback: infer from the user's own most recent logged entry with a puzzleNumber
  if (!anchor && existingEntries.length > 0) {
    const candidates = existingEntries
      .filter(
        (e) =>
          e.gameId === gameId &&
          isValidDateKey(e.date) &&
          typeof e.puzzleNumber === "string" &&
          /^\d[\d,]*$/.test(e.puzzleNumber.trim())
      )
      .sort((a, b) => b.date.localeCompare(a.date));

    if (candidates.length > 0) {
      const num = Number(candidates[0].puzzleNumber!.replace(/,/g, "").trim());
      if (Number.isInteger(num) && num >= 0) {
        anchor = { number: num, date: candidates[0].date };
      }
    }
  }

  if (!anchor) return null;

  const delta = targetNum - anchor.number;
  // Sanity limit: avoid inferring across absurdly huge gaps
  if (Math.abs(delta) > 3650) return null;

  const candidate = addDays(anchor.date, delta);
  if (!isValidDateKey(candidate)) return null;

  const refKey = toLocalDateKey(refDate);
  const maxAllowed = addDays(refKey, 1); // Allow +1d for early-timezone puzzle releases
  const minAllowed = addDays(refKey, -1825); // Up to 5 years of backfill
  if (candidate > maxAllowed || candidate < minAllowed) {
    return null;
  }

  return candidate;
}

interface GameParser {
  gameId: string;
  match: (text: string) => boolean;
  parse: (text: string, refDate: Date) => ParsedGameResult;
}

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function extractLines(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

export function parseDurationToSeconds(raw: string): number | null {
  const hhmmss = raw.match(/\b(\d{1,2}):([0-5]\d):([0-5]\d)\b/);
  if (hhmmss) {
    return (
      Number(hhmmss[1]) * 3600 + Number(hhmmss[2]) * 60 + Number(hhmmss[3])
    );
  }
  const mmss = raw.match(/\b(\d{1,3}):([0-5]\d)\b/);
  if (mmss) {
    return Number(mmss[1]) * 60 + Number(mmss[2]);
  }
  const hms = raw.match(
    /(?:(\d+)\s*h(?:ours?|rs?)?\s*)?(?:(\d+)\s*m(?:in(?:ute)?s?)?\s*)?(\d+)\s*(?:seconds?|secs?|s)\b/i
  );
  if (hms) {
    return (
      Number(hms[1] || 0) * 3600 +
      Number(hms[2] || 0) * 60 +
      Number(hms[3])
    );
  }
  const hm = raw.match(
    /\b(\d+)\s*h(?:ours?|rs?)?\s*(\d+)\s*m(?:in(?:ute)?s?)?\b/i
  );
  if (hm) {
    return Number(hm[1]) * 3600 + Number(hm[2]) * 60;
  }
  return null;
}

function stripDatesForScoreParsing(text: string): string {
  return text
    .replace(/\b20\d{2}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b20\d{2}\/\d{1,2}\/\d{1,2}\b/g, " ")
    .replace(/\b\d{1,2}\/\d{1,2}\/20\d{2}\b/g, " ");
}

export function formatSeconds(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function normalizeTimeScore(gameId: string, seconds: number): number {
  const s = Math.max(0, seconds);
  switch (gameId) {
    case "nyt-mini":
      // 5x5 Mini: <= 25s -> 100, 0:58 -> 85, 1:30 -> 71, 2:00 -> 57, floor 20
      return clamp(111 - s * 0.45, 20, 100);
    case "nyt-midi":
      // Mid-sized Midi: <= 1:00 -> 100, 2:31 -> 82, 4:00 -> 64, 6:00 -> 40, floor 20
      return clamp(112 - s * 0.2, 20, 100);
    case "nyt-crossword":
      // Full NYT Crossword: <= 5:00 -> 100, 15:00 -> 82, 30:00 -> 55, 45:00 -> 28, floor 20
      return clamp(109 - s * 0.03, 20, 100);
    default:
      return clamp(105 - s * 0.45, 25, 100);
  }
}

function parseRoutleGrid(
  text: string,
  gameId: string,
  variantLabel: string,
  refDate: Date
): ParsedGameResult {
  const lines = extractLines(text);
  const gridLine =
    lines.find((line) => /[🟩🟥🟨🟧⬛⬜]/u.test(line)) ?? "";
  const squares: string[] = gridLine.match(/[🟩🟥🟨🟧⬛⬜]/gu) ?? [];
  const greenIdx = squares.indexOf("🟩");
  const totalSlots = squares.length || 5;
  const won = greenIdx !== -1;
  const attempts = won ? greenIdx + 1 : null;
  const normalized = won
    ? clamp(100 - (attempts! - 1) * 16, 25, 100)
    : 10;

  return {
    gameId,
    parserMode: "built-in",
    confidence: 0.99,
    date: extractDateFromText(text, refDate),
    outcome: won ? "won" : "lost",
    scoreValue: attempts,
    scoreMax: totalSlots,
    scoreDisplay: won ? `${attempts}/${totalSlots}` : `X/${totalSlots}`,
    normalizedScore: normalized,
    emojiGrid: gridLine || undefined,
    rawText: text.trim(),
    metadata: { variant: variantLabel },
    detectedNotes: [`Recognized distinct Routle variant: ${variantLabel}`],
  };
}

const PARSERS: GameParser[] = [
  // 1. Routle — SF Muni (distinct from NYC Subway)
  {
    gameId: "routle-sf-muni",
    match: (text) =>
      /routle\s*[-–—]\s*sf\s*muni/i.test(text) ||
      /routle\.city\/muni\b/i.test(text),
    parse: (text, refDate) =>
      parseRoutleGrid(text, "routle-sf-muni", "SF Muni", refDate),
  },

  // 2. Routle — New York Subway (distinct from SF Muni)
  {
    gameId: "routle-nyc-subway",
    match: (text) =>
      /routle\s*[-–—]\s*(?:new\s*york\s*subway|nyc|mta)/i.test(text) ||
      /routle\.city\/mta\b/i.test(text),
    parse: (text, refDate) =>
      parseRoutleGrid(text, "routle-nyc-subway", "New York Subway", refDate),
  },

  // 3. MapTap (score-only, no binary win/loss)
  {
    gameId: "maptap",
    match: (text) => /maptap\.gg/i.test(text) || /\bmaptap\b/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const scoreMatch = text.match(/final\s+score:\s*([\d,]+)/i);
      const scoreValue = scoreMatch
        ? Number(scoreMatch[1].replace(/,/g, ""))
        : null;
      const roundsLine =
        lines.find(
          (l) => !/maptap|final\s+score/i.test(l) && /\d+/.test(l)
        ) ?? "";
      const roundScores = Array.from(roundsLine.matchAll(/\b(\d{1,3})\b/g)).map(
        (m) => Number(m[1])
      );
      const avgRound =
        roundScores.length > 0
          ? Math.round(
              roundScores.reduce((acc, v) => acc + v, 0) / roundScores.length
            )
          : null;

      return {
        gameId: "maptap",
        parserMode: "built-in",
        confidence: 0.98,
        date: extractDateFromText(text, refDate),
        outcome: "none",
        scoreValue,
        scoreMax: 1000,
        scoreDisplay: scoreValue !== null ? `${scoreValue} pts` : "Logged",
        normalizedScore:
          scoreValue !== null
            ? clamp((scoreValue / 1000) * 100, 10, 100)
            : avgRound,
        emojiGrid: roundsLine || undefined,
        rawText: text.trim(),
        metadata: {
          ...(roundScores.length ? { rounds: roundScores } : {}),
          ...(avgRound !== null ? { avgRound } : {}),
        },
      };
    },
  },

  // 3b. Pinpoint SF (5 rounds up to 1,000 pts, similar format to MapTap)
  {
    gameId: "pinpoint-sf",
    match: (text) =>
      /pinpointsf\.com/i.test(text) || /\bpinpoint\s*sf\b/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const finalMatch = text.match(/final\s+score:\s*([\d,]+)/i);
      const scoreValue = finalMatch
        ? Number(finalMatch[1].replace(/,/g, ""))
        : null;
      const roundLine =
        lines.find(
          (l) =>
            !/pinpoint|final\s+score|https?:\/\//i.test(l) &&
            /\d+/.test(l)
        ) ?? "";
      const roundScores = Array.from(roundLine.matchAll(/(\d{1,3})/g)).map(
        (m) => Number(m[1])
      );
      const avgRound =
        roundScores.length > 0
          ? Math.round(
              roundScores.reduce((a, b) => a + b, 0) / roundScores.length
            )
          : null;

      return {
        gameId: "pinpoint-sf",
        parserMode: "built-in",
        confidence: 0.99,
        date: extractDateFromText(text, refDate),
        outcome: "none",
        scoreValue,
        scoreMax: 1000,
        scoreDisplay: scoreValue !== null ? `${scoreValue} pts` : "Logged",
        normalizedScore:
          scoreValue !== null ? clamp((scoreValue / 1000) * 100) : null,
        emojiGrid: roundLine || undefined,
        rawText: text.trim(),
        metadata: {
          ...(roundScores.length ? { rounds: roundScores } : {}),
          ...(avgRound !== null ? { avgRound } : {}),
        },
      };
    },
  },

  // 3c. FactMap (5 daily history/culture rounds, up to 5,000 pts + rank)
  {
    gameId: "factmap",
    match: (text) => /factmap\.world/i.test(text) || /\bfactmap\b/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      // Total line e.g.: "2,710 / 5,000 · Wanderer"
      const totalMatch = text.match(
        /([\d,]+)\s*\/\s*([\d,]+)(?:[ \t]*[·•|-][ \t]*([A-Za-z][A-Za-z '-]{1,28}))?/
      );
      const scoreValue = totalMatch
        ? Number(totalMatch[1].replace(/,/g, ""))
        : null;
      const scoreMax = totalMatch
        ? Number(totalMatch[2].replace(/,/g, ""))
        : 5000;
      const rank = totalMatch?.[3]?.trim() || undefined;

      // Round lines e.g.: "🪩 1000", "🔴 0", "🟡 784", "🟠 540", "🟠 386"
      const roundPairs: Array<{ emoji: string; score: number }> = [];
      for (const line of lines) {
        if (/factmap|https?:\/\/|www\.|\//i.test(line)) continue;
        const m = line.match(
          /^([\p{Extended_Pictographic}\uFE0F\u200D]+)\s*(\d{1,4})$/u
        );
        if (m) {
          roundPairs.push({ emoji: m[1], score: Number(m[2]) });
        }
      }

      const roundScores = roundPairs.map((r) => r.score);
      const avgRound =
        roundScores.length > 0
          ? Math.round(
              roundScores.reduce((a, b) => a + b, 0) / roundScores.length
            )
          : null;
      const compactGrid =
        roundPairs.length > 0
          ? roundPairs.map((r) => `${r.emoji}${r.score}`).join(" ")
          : undefined;

      const resolvedScore =
        scoreValue !== null
          ? scoreValue
          : roundScores.length > 0
            ? roundScores.reduce((a, b) => a + b, 0)
            : null;
      const maxVal = scoreMax > 0 ? scoreMax : 5000;

      const scoreDisplay =
        resolvedScore !== null
          ? `${resolvedScore.toLocaleString("en-US")}/${maxVal.toLocaleString("en-US")}`
          : "Logged";

      return {
        gameId: "factmap",
        parserMode: "built-in",
        confidence: 0.99,
        date: extractDateFromText(text, refDate),
        outcome: "none",
        scoreValue: resolvedScore,
        scoreMax: maxVal,
        scoreDisplay,
        normalizedScore:
          resolvedScore !== null
            ? clamp((resolvedScore / maxVal) * 100)
            : null,
        emojiGrid: compactGrid,
        rawText: text.trim(),
        metadata: {
          ...(rank ? { rank } : {}),
          ...(roundScores.length ? { rounds: roundScores } : {}),
          ...(avgRound !== null ? { avgRound } : {}),
        },
      };
    },
  },

  // 4. Perceptle (score/grade only; supports optional modifier emojis like 🃏 after #number)
  {
    gameId: "perceptle",
    match: (text) => /perceptle/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const headerLine = lines.find((l) => /perceptle/i.test(l)) ?? lines[0] ?? text;
      const headerMatch = headerLine.match(
        /perceptle\s*#?(\d+)[^\n-–—]*[-–—]\s*([SABCDEF][+-]?)\s*\((\d{1,3})\)/i
      );
      const fallbackGradeMatch =
        !headerMatch
          ? headerLine.match(/\b([SABCDEF][+-]?)\s*\((\d{1,3})\)/i)
          : null;
      const fallbackParenScoreMatch =
        !headerMatch && !fallbackGradeMatch
          ? headerLine.match(/\((\d{1,3})\)/)
          : null;
      const numMatch = headerLine.match(/perceptle\s*#?(\d+)/i);
      const emojiLine =
        lines.find(
          (l) => !/perceptle|https?:\/\//i.test(l) && /\d+/.test(l)
        ) ?? "";
      const categoryScores = Array.from(emojiLine.matchAll(/\b(\d{1,3})\b/g)).map(
        (m) => Number(m[1])
      );

      const grade = (headerMatch?.[2] ?? fallbackGradeMatch?.[1])?.toUpperCase();
      const scoreValue = headerMatch
        ? Number(headerMatch[3])
        : fallbackGradeMatch
          ? Number(fallbackGradeMatch[2])
          : fallbackParenScoreMatch
            ? Number(fallbackParenScoreMatch[1])
            : categoryScores.length > 0
              ? Math.round(
                  categoryScores.reduce((a, b) => a + b, 0) /
                    categoryScores.length
                )
              : null;

      return {
        gameId: "perceptle",
        parserMode: "built-in",
        confidence: 0.98,
        date: extractDateFromText(text, refDate),
        puzzleNumber: headerMatch?.[1] ?? numMatch?.[1],
        outcome: "none",
        scoreValue,
        scoreMax: 100,
        scoreDisplay:
          grade && scoreValue !== null
            ? `${grade} (${scoreValue})`
            : scoreValue !== null
              ? `${scoreValue}/100`
              : "Logged",
        normalizedScore: scoreValue !== null ? clamp(scoreValue) : null,
        emojiGrid: emojiLine || undefined,
        rawText: text.trim(),
        metadata: {
          ...(grade ? { grade } : {}),
          ...(categoryScores.length ? { categoryScores } : {}),
        },
      };
    },
  },

  // 5. DailyOrbs — reaching 6 orbs (🏆) is a win; extra orbs after 🏆 are bonus!
  {
    gameId: "dailyorbs",
    match: (text) => /dailyorbs/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const orbLine =
        lines.find((l) => /[🟠🟢🔵🟣🔴🟡⚪⚫🏆]/u.test(l)) ?? "";
      const hasTrophy = /🏆/u.test(orbLine);
      const orbCount = (orbLine.match(/[🟠🟢🔵🟣🔴🟡⚪⚫]/gu) ?? []).length;
      const won = hasTrophy || orbCount >= 6;
      const bonusOrbs = won ? Math.max(0, orbCount - 6) : 0;

      const scoreDisplay = won
        ? bonusOrbs > 0
          ? `🏆 ${orbCount} orbs (+${bonusOrbs} bonus)`
          : `🏆 ${orbCount} orbs`
        : `${orbCount}/6 orbs`;

      const normalizedScore = won
        ? clamp(82 + bonusOrbs * 6, 80, 100)
        : clamp((orbCount / 6) * 70, 10, 70);

      return {
        gameId: "dailyorbs",
        parserMode: "built-in",
        confidence: 0.98,
        date: extractDateFromText(text, refDate),
        outcome: won ? "won" : "lost",
        scoreValue: orbCount,
        scoreMax: 6,
        scoreDisplay,
        normalizedScore,
        emojiGrid: orbLine || undefined,
        rawText: text.trim(),
        metadata: {
          trophy: hasTrophy,
          totalOrbs: orbCount,
          bonusOrbs,
        },
      };
    },
  },

  // 6. More/Less (score out of 25, no binary win/loss)
  {
    gameId: "more-less",
    match: (text) =>
      /more\/less/i.test(text) || /less\.gg\/moreless/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const numMatch = text.match(/more\/less\s*#?(\d+)/i);
      const fracMatch = stripDatesForScoreParsing(text).match(
        /\b(\d+)\s*\/\s*(\d+)\b/
      );
      const scoreValue = fracMatch ? Number(fracMatch[1]) : null;
      const scoreMax = fracMatch ? Number(fracMatch[2]) : 25;
      const gridLines = lines.filter((l) => /[🟩🟥]{3,}/u.test(l));
      const categories = gridLines.map((l) => {
        const greens = (l.match(/🟩/gu) ?? []).length;
        const total = (l.match(/[🟩🟥]/gu) ?? []).length;
        const label = l.replace(/[🟩🟥\s]+/u, "").trim();
        return `${label}: ${greens}/${total}`;
      });

      return {
        gameId: "more-less",
        parserMode: "built-in",
        confidence: 0.99,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "none",
        scoreValue,
        scoreMax,
        scoreDisplay:
          scoreValue !== null ? `${scoreValue}/${scoreMax}` : "Logged",
        normalizedScore:
          scoreValue !== null && scoreMax
            ? clamp((scoreValue / scoreMax) * 100)
            : null,
        emojiGrid: gridLines.join("\n") || undefined,
        rawText: text.trim(),
        metadata: {
          ...(categories.length ? { breakdown: categories } : {}),
        },
      };
    },
  },

  // 7. Krillion (score-only)
  {
    gameId: "krillion",
    match: (text) => /\bkrillion\b/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const numMatch = text.match(/krillion\s*#?(\d+)/i);
      const scoreLine = lines.find((l) => /^\d[\d,]*$/.test(l));
      const scoreValue = scoreLine
        ? Number(scoreLine.replace(/,/g, ""))
        : null;
      const emojiLine =
        lines.find(
          (l) => !/krillion/i.test(l) && !/^\d[\d,]*$/.test(l) && !/^https?:/.test(l)
        ) ?? "";

      return {
        gameId: "krillion",
        parserMode: "built-in",
        confidence: 0.98,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "none",
        scoreValue,
        scoreDisplay: scoreValue !== null ? `${scoreValue} 🦐` : "Logged",
        normalizedScore:
          scoreValue !== null ? clamp((scoreValue / 500) * 100, 15, 100) : null,
        emojiGrid: emojiLine || undefined,
        rawText: text.trim(),
      };
    },
  },

  // 7b. Noillirk (reverse Krillion — 10 crowd-answer prompts climbing up to 10,000m)
  {
    gameId: "noillirk",
    match: (text) =>
      /\bnoillirk\b/i.test(text) || /noillirk\.com/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const numMatch = text.match(/noillirk\s*#?(\d+)/i);
      const metersMatch = text.match(/([\d,]+)\s*m\b/i);
      const kmMatch = !metersMatch ? text.match(/([\d.]+)\s*km\b/i) : null;
      const meters = metersMatch
        ? Number(metersMatch[1].replace(/,/g, ""))
        : kmMatch
          ? Math.round(Number(kmMatch[1]) * 1000)
          : null;

      const emojiIdx = lines.findIndex((l) =>
        /[🟡🔵🟠🟣🟢🔴⚪⚫]{3,}/u.test(l)
      );
      const emojiLine = emojiIdx >= 0 ? lines[emojiIdx] : "";

      // Text lines between header and emoji grid (altitude tier, e.g. "Everest Height")
      // and after emoji grid (awarded title, e.g. "Mind Reader")
      const headerIdx = lines.findIndex((l) => /noillirk/i.test(l));
      const altitudeLabel =
        emojiIdx > headerIdx + 1
          ? lines[headerIdx + 1]
          : undefined;
      const titleLine =
        emojiIdx >= 0 &&
        emojiIdx + 1 < lines.length &&
        !/https?:\/\/|noillirk\.com/i.test(lines[emojiIdx + 1])
          ? lines[emojiIdx + 1]
          : undefined;

      // 10 prompts × 1,000m max = 10,000m (scales dynamically if emoji count differs)
      const promptCount = emojiLine
        ? (emojiLine.match(/[🟡🔵🟠🟣🟢🔴⚪⚫]/gu) ?? []).length
        : 0;
      const scoreMax = promptCount >= 7 ? promptCount * 1000 : 10000;

      return {
        gameId: "noillirk",
        parserMode: "built-in",
        confidence: 0.99,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "none",
        scoreValue: meters,
        scoreMax,
        scoreDisplay:
          meters !== null ? `${meters.toLocaleString("en-US")}m` : "Logged",
        normalizedScore:
          meters !== null ? clamp((meters / scoreMax) * 100) : null,
        emojiGrid: emojiLine || undefined,
        rawText: text.trim(),
        metadata: {
          ...(altitudeLabel ? { altitude: altitudeLabel } : {}),
          ...(titleLine ? { title: titleLine } : {}),
        },
      };
    },
  },

  // 7c. Kabloom (8-question daily volcano trivia climb, X/8)
  {
    gameId: "kabloom",
    match: (text) => /\bkabloom\b/i.test(text) || /kabloom\.io/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const headerLine =
        lines.find((l) => /kabloom/i.test(l)) ?? lines[0] ?? text;
      const numMatch = headerLine.match(/kabloom\s*#?(\d+)/i);
      const fracMatch = stripDatesForScoreParsing(headerLine).match(
        /\b(\d+)\s*\/\s*(\d+)\b/
      );
      const scoreValue = fracMatch ? Number(fracMatch[1]) : null;
      const scoreMax = fracMatch ? Number(fracMatch[2]) : 8;

      const rankMatch = headerLine.match(
        /\b\d+\s*\/\s*\d+[ \t]*[·•|-][ \t]*([^\n]+)$/
      );
      const rank = rankMatch?.[1]?.trim() || undefined;

      const emojiLine =
        lines.find((l) => /[🟩🟥🟨🟧⬛⬜]{3,}/u.test(l)) ?? "";
      const pctMatch = text.match(/(\d+(?:\.\d+)?)%/);

      return {
        gameId: "kabloom",
        parserMode: "built-in",
        confidence: 0.99,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "none",
        scoreValue,
        scoreMax,
        scoreDisplay:
          scoreValue !== null ? `${scoreValue}/${scoreMax}` : "Logged",
        normalizedScore:
          scoreValue !== null && scoreMax > 0
            ? clamp((scoreValue / scoreMax) * 100)
            : null,
        emojiGrid: emojiLine || undefined,
        rawText: text.trim(),
        metadata: {
          ...(rank ? { rank } : {}),
          ...(pctMatch ? { topPercent: Number(pctMatch[1]) } : {}),
        },
      };
    },
  },

  // 8. Minute Cryptic
  {
    gameId: "minute-cryptic",
    match: (text) =>
      /minute\s+cryptic/i.test(text) || /minutecryptic\.com/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const clueMatch = text.match(/["“]([^"”]+)["”]/);
      const hintsMatch = text.match(/(\d+)\s+hints?/i);
      const hints = hintsMatch ? Number(hintsMatch[1]) : 0;
      const underMatch = text.match(/(\d+)\s+under\s+(?:the\s+)?(?:community\s+)?par/i);
      const overMatch = text.match(/(\d+)\s+over\s+(?:the\s+)?(?:community\s+)?par/i);
      const onPar = /\b(?:at|on)\s+(?:the\s+)?(?:community\s+)?par\b/i.test(text);
      const solversMatch = text.match(/([\d,]+)\s+solvers/i);
      const parDelta = underMatch
        ? -Number(underMatch[1])
        : overMatch
          ? Number(overMatch[1])
          : onPar
            ? 0
            : null;
      const emojiLine = lines.find((l) => /[🟣🟡🟠🟢⚪⚫]{3,}/u.test(l)) ?? "";

      const parBadge =
        parDelta === null
          ? ""
          : parDelta === 0
            ? " (par)"
            : parDelta < 0
              ? ` (${parDelta} par)`
              : ` (+${parDelta} par)`;

      const normalized = clamp(
        90 - hints * 16 + (parDelta !== null ? -parDelta * 5 : 0),
        20,
        100
      );

      return {
        gameId: "minute-cryptic",
        parserMode: "built-in",
        confidence: 0.99,
        date: extractDateFromText(text, refDate),
        outcome: "won",
        scoreValue: hints,
        scoreDisplay: `${hints} ${hints === 1 ? "hint" : "hints"}${parBadge}`,
        normalizedScore: normalized,
        emojiGrid: emojiLine || undefined,
        rawText: text.trim(),
        metadata: {
          ...(clueMatch ? { clue: clueMatch[1] } : {}),
          ...(parDelta !== null ? { parDelta } : {}),
          ...(solversMatch
            ? { solvers: Number(solversMatch[1].replace(/,/g, "")) }
            : {}),
        },
      };
    },
  },

  // 9. Redactle
  {
    gameId: "redactle",
    match: (text) => /\bredactle\b/i.test(text) || /redactle\.net/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const numMatch = text.match(/redactle\s*#?(\d+)/i);
      const guessMatch =
        text.match(/in\s+(\d+)\s+guess/i) ?? text.match(/🎲\s*(\d+)/);
      const guesses = guessMatch ? Number(guessMatch[1]) : null;
      const streakMatch = text.match(/🔥\s*(\d+)/);
      const avgMatch = text.match(/Avg\s*([\d.]+)/i);
      const hintsMatch = text.match(/Hints:\s*([^|\n]+)/i);
      const timeMatch = text.match(/⏱️?\s*([^\s|\n]+)/);
      const statsLine = lines.find((l) => /🎲|Avg|Hints:/i.test(l)) ?? "";

      return {
        gameId: "redactle",
        parserMode: "built-in",
        confidence: 0.99,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "won",
        scoreValue: guesses,
        scoreDisplay: guesses !== null ? `${guesses} guesses` : "Cracked",
        normalizedScore:
          guesses !== null ? clamp(108 - guesses * 0.7, 15, 100) : 75,
        emojiGrid: statsLine || undefined,
        rawText: text.trim(),
        metadata: {
          ...(streakMatch ? { gameStreak: Number(streakMatch[1]) } : {}),
          ...(avgMatch ? { avgGuesses: Number(avgMatch[1]) } : {}),
          ...(hintsMatch ? { hints: hintsMatch[1].trim() } : {}),
          ...(timeMatch ? { duration: timeMatch[1].trim() } : {}),
        },
      };
    },
  },

  // 10. NYT Wordle
  {
    gameId: "nyt-wordle",
    match: (text) => /\bwordle\s+[\d,]+\s+[1-6X]\/6/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const header = text.match(/\bwordle\s+([\d,]+)\s+([1-6X])\/6(\*?)/i);
      const num = header?.[1]?.replace(/,/g, "");
      const rawAttempts = header?.[2]?.toUpperCase();
      const won = rawAttempts !== "X";
      const attempts = won && rawAttempts ? Number(rawAttempts) : null;
      const gridLines = lines.filter((l) =>
        /^(?:[🟩🟨⬛⬜🟧🟦]\uFE0F?\s*){5}$/u.test(l)
      );

      return {
        gameId: "nyt-wordle",
        parserMode: "built-in",
        confidence: 0.99,
        date: extractDateFromText(text, refDate),
        puzzleNumber: num,
        outcome: won ? "won" : "lost",
        scoreValue: attempts,
        scoreMax: 6,
        scoreDisplay: won ? `${attempts}/6` : "X/6",
        normalizedScore: won ? clamp(112 - attempts! * 14, 25, 100) : 10,
        emojiGrid: gridLines.join("\n") || undefined,
        rawText: text.trim(),
        metadata: {
          hardMode: header?.[3] === "*",
        },
      };
    },
  },

  // 11. NYT Connections
  {
    gameId: "nyt-connections",
    match: (text) => /\bconnections\b/i.test(text) && /[🟨🟩🟦🟪]{4}/u.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const numMatch = text.match(/puzzle\s*#?(\d+)/i);
      const gridLines = lines.filter((l) => /^[🟨🟩🟦🟪]{4}$/u.test(l));
      const solvedRows = gridLines.filter(
        (row) => new Set(Array.from(row)).size === 1
      ).length;
      const mistakes = Math.max(0, gridLines.length - solvedRows);
      const won = solvedRows === 4;

      return {
        gameId: "nyt-connections",
        parserMode: "built-in",
        confidence: 0.98,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: won ? "won" : "lost",
        scoreValue: mistakes,
        scoreMax: 4,
        scoreDisplay: won
          ? mistakes === 0
            ? "Perfect (0 mistakes)"
            : `Solved (${mistakes} ${mistakes === 1 ? "mistake" : "mistakes"})`
          : `Lost (${solvedRows}/4 groups)`,
        normalizedScore: won ? clamp(100 - mistakes * 16, 40, 100) : solvedRows * 12,
        emojiGrid: gridLines.join("\n") || undefined,
        rawText: text.trim(),
        metadata: { solvedGroups: solvedRows, mistakes },
      };
    },
  },

  // 12. NYT Strands
  {
    gameId: "nyt-strands",
    match: (text) => /\bstrands\s*#?\d+/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const numMatch = text.match(/strands\s*#?(\d+)/i);
      const gridLines = lines.filter((l) => /[🔵🟡💡]{2,}/u.test(l));
      const hints = (gridLines.join("").match(/💡/gu) ?? []).length;

      return {
        gameId: "nyt-strands",
        parserMode: "built-in",
        confidence: 0.97,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "none",
        scoreValue: hints,
        scoreDisplay:
          hints === 0 ? "0 hints" : `${hints} ${hints === 1 ? "hint" : "hints"}`,
        normalizedScore: clamp(100 - hints * 15, 30, 100),
        emojiGrid: gridLines.join("\n") || undefined,
        rawText: text.trim(),
      };
    },
  },

  // 13. NYT Spelling Bee (supports official badge URLs like .../bee.html?d=2026-12-11&l=...&p=51&r=Genius)
  {
    gameId: "nyt-spelling-bee",
    match: (text) =>
      /spelling-bee/i.test(text) ||
      /spelling\s+bee/i.test(text) ||
      /nytimes\.com\/badges\/games\/v\d+\/bee\.html/i.test(text),
    parse: (text, refDate) => {
      let badgeDate: string | null = null;
      let badgeRank: string | null = null;
      let badgePoints: number | null = null;
      let badgeLetters: string | null = null;
      let fromBadgeUrl = false;

      const badgeUrlMatch = text.match(
        /https?:\/\/(?:www\.)?nytimes\.com\/badges\/games\/v\d+\/bee\.html[^\s]*/i
      );
      if (badgeUrlMatch) {
        try {
          const parsedUrl = new URL(badgeUrlMatch[0]);
          fromBadgeUrl = true;
          const dParam = parsedUrl.searchParams.get("d")?.trim() ?? "";
          if (isValidDateKey(dParam)) {
            badgeDate = dParam;
          }
          const rParam = parsedUrl.searchParams.get("r")?.trim() ?? "";
          if (rParam) {
            badgeRank = rParam
              .replace(/[_-]+/g, " ")
              .split(/\s+/)
              .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
              .join(" ");
          }
          const pParam = parsedUrl.searchParams.get("p")?.trim() ?? "";
          if (/^\d{1,4}$/.test(pParam)) {
            badgePoints = Number(pParam);
          }
          const lParam = parsedUrl.searchParams.get("l")?.trim() ?? "";
          if (/^[a-z]{7}$/i.test(lParam)) {
            badgeLetters = lParam.toUpperCase();
          }
        } catch {
          // Malformed URL; fall through to text heuristics
        }
      }

      const rankMatch = text.match(
        /\b(queen\s*bee|genius|amazing|great|nice|solid|good)\b/i
      );
      const rank =
        badgeRank ??
        (rankMatch
          ? rankMatch[1]
              .split(/\s+/)
              .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
              .join(" ")
          : "Genius");

      const rankScores: Record<string, number> = {
        Good: 30,
        Solid: 45,
        Nice: 55,
        Great: 65,
        Amazing: 78,
        Genius: 92,
        "Queen Bee": 100,
      };
      const normalized = rankScores[rank] ?? 90;
      const badgeIcon = rank === "Queen Bee" ? "👑" : "🐝";
      const scoreDisplay =
        badgePoints !== null
          ? `${rank} ${badgeIcon} (${badgePoints} pts)`
          : `${rank} ${badgeIcon}`;

      return {
        gameId: "nyt-spelling-bee",
        parserMode: "built-in",
        confidence: fromBadgeUrl ? 0.99 : 0.94,
        date: badgeDate ?? extractDateFromText(text, refDate),
        outcome: "none",
        scoreValue: badgePoints ?? normalized,
        scoreMax: badgePoints !== null ? null : 100,
        scoreDisplay,
        normalizedScore: normalized,
        rawText: text.trim(),
        metadata: {
          rank,
          ...(badgePoints !== null ? { points: badgePoints } : {}),
          ...(badgeLetters ? { letters: badgeLetters } : {}),
        },
        detectedNotes: fromBadgeUrl
          ? [
              `Parsed ${rank}${badgePoints !== null ? ` (${badgePoints} pts)` : ""}${badgeDate ? ` for ${badgeDate}` : ""} from NYT Spelling Bee badge link.`,
            ]
          : [
              "NYT Spelling Bee links default to Genius—adjust rank anytime if needed.",
            ],
      };
    },
  },

  // 13b. NYT Mini Crossword (time-based; lower seconds = better)
  {
    gameId: "nyt-mini",
    match: (text) =>
      /nytimes\.com\/crosswords\/game\/mini\b/i.test(text) ||
      /new\s+york\s+times\s+mini\b/i.test(text) ||
      /\bnyt\s+mini\b/i.test(text) ||
      /\bmini\s+crossword\b/i.test(text),
    parse: (text, refDate) => {
      const secs = parseDurationToSeconds(stripDatesForScoreParsing(text));
      return {
        gameId: "nyt-mini",
        parserMode: "built-in",
        confidence: 0.99,
        date: extractDateFromText(text, refDate),
        outcome: "none",
        scoreValue: secs,
        scoreDisplay: secs !== null ? formatSeconds(secs) : "Solved",
        normalizedScore:
          secs !== null ? normalizeTimeScore("nyt-mini", secs) : null,
        rawText: text.trim(),
        metadata: secs !== null ? { seconds: secs } : undefined,
      };
    },
  },

  // 13c. NYT Midi Crossword (time-based; lower seconds = better)
  {
    gameId: "nyt-midi",
    match: (text) =>
      /nytimes\.com\/crosswords\/game\/midi\b/i.test(text) ||
      /new\s+york\s+times\s+midi\b/i.test(text) ||
      /\bnyt\s+midi\b/i.test(text) ||
      /\bmidi\s+crossword\b/i.test(text),
    parse: (text, refDate) => {
      const secs = parseDurationToSeconds(stripDatesForScoreParsing(text));
      return {
        gameId: "nyt-midi",
        parserMode: "built-in",
        confidence: 0.99,
        date: extractDateFromText(text, refDate),
        outcome: "none",
        scoreValue: secs,
        scoreDisplay: secs !== null ? formatSeconds(secs) : "Solved",
        normalizedScore:
          secs !== null ? normalizeTimeScore("nyt-midi", secs) : null,
        rawText: text.trim(),
        metadata: secs !== null ? { seconds: secs } : undefined,
      };
    },
  },

  // 13d. NYT Daily Crossword (time-based; supports M:SS and H:MM:SS; lower seconds = better)
  {
    gameId: "nyt-crossword",
    match: (text) =>
      /nytimes\.com\/crosswords\/game\/daily\b/i.test(text) ||
      (!/\b(?:mini|midi)\b/i.test(text) &&
        (/new\s+york\s+times\s+(?:daily\s+)?crossword\b/i.test(text) ||
          /\bnyt\s+(?:daily\s+)?crossword\b/i.test(text))),
    parse: (text, refDate) => {
      const secs = parseDurationToSeconds(stripDatesForScoreParsing(text));
      return {
        gameId: "nyt-crossword",
        parserMode: "built-in",
        confidence: 0.99,
        date: extractDateFromText(text, refDate),
        outcome: "none",
        scoreValue: secs,
        scoreDisplay: secs !== null ? formatSeconds(secs) : "Solved",
        normalizedScore:
          secs !== null ? normalizeTimeScore("nyt-crossword", secs) : null,
        rawText: text.trim(),
        metadata: secs !== null ? { seconds: secs } : undefined,
      };
    },
  },

  // 14. Travle
  {
    gameId: "travle",
    match: (text) => /#?travle\b/i.test(text) || /travle\.earth/i.test(text),
    parse: (text, refDate) => {
      const lines = extractLines(text);
      const numMatch = text.match(/#?travle\s*#?(\d+)/i);
      const plusMatch = text.match(/\+(\d+)/);
      const extra = plusMatch ? Number(plusMatch[1]) : 0;
      const lost = /\(?\d+\s+away\)?/i.test(text);
      const emojiLine = lines.find((l) => /[✅🟩🟧🟥⬛]{2,}/u.test(l)) ?? "";

      return {
        gameId: "travle",
        parserMode: "built-in",
        confidence: 0.96,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: lost ? "lost" : "won",
        scoreValue: lost ? null : extra,
        scoreDisplay: lost
          ? "Missed"
          : extra === 0
            ? "+0 (Perfect)"
            : `+${extra}`,
        normalizedScore: lost ? 15 : clamp(100 - extra * 14, 30, 100),
        emojiGrid: emojiLine || undefined,
        rawText: text.trim(),
      };
    },
  },

  // 15. LinkedIn Queens / Tango / Zip
  {
    gameId: "linkedin-queens",
    match: (text) =>
      /\bqueens\s*#?\d+/i.test(text) || /linkedin\.com\/games\/queens/i.test(text),
    parse: (text, refDate) => {
      const numMatch = text.match(/queens\s*#?(\d+)/i);
      const secs = parseDurationToSeconds(text);
      return {
        gameId: "linkedin-queens",
        parserMode: "built-in",
        confidence: 0.95,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "completed",
        scoreValue: secs,
        scoreDisplay: secs !== null ? formatSeconds(secs) : "Solved 👑",
        normalizedScore:
          secs !== null ? clamp(105 - secs * 0.45, 30, 100) : 85,
        rawText: text.trim(),
      };
    },
  },
  {
    gameId: "linkedin-tango",
    match: (text) =>
      /\btango\s*#?\d+/i.test(text) || /linkedin\.com\/games\/tango/i.test(text),
    parse: (text, refDate) => {
      const numMatch = text.match(/tango\s*#?(\d+)/i);
      const secs = parseDurationToSeconds(text);
      return {
        gameId: "linkedin-tango",
        parserMode: "built-in",
        confidence: 0.95,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "completed",
        scoreValue: secs,
        scoreDisplay: secs !== null ? formatSeconds(secs) : "Solved ☀️",
        normalizedScore:
          secs !== null ? clamp(105 - secs * 0.45, 30, 100) : 85,
        rawText: text.trim(),
      };
    },
  },
  {
    gameId: "linkedin-zip",
    match: (text) =>
      /\bzip\s*#?\d+/i.test(text) || /linkedin\.com\/games\/zip/i.test(text),
    parse: (text, refDate) => {
      const numMatch = text.match(/zip\s*#?(\d+)/i);
      const secs = parseDurationToSeconds(text);
      return {
        gameId: "linkedin-zip",
        parserMode: "built-in",
        confidence: 0.95,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "completed",
        scoreValue: secs,
        scoreDisplay: secs !== null ? formatSeconds(secs) : "Solved ⚡",
        normalizedScore:
          secs !== null ? clamp(105 - secs * 0.45, 30, 100) : 85,
        rawText: text.trim(),
      };
    },
  },
  {
    gameId: "linkedin-pinpoint",
    match: (text) =>
      !/pinpointsf/i.test(text) &&
      (/\bpinpoint\s*#?\d+/i.test(text) ||
        /linkedin\.com\/games\/pinpoint/i.test(text)),
    parse: (text, refDate) => {
      const numMatch = text.match(/pinpoint\s*#?(\d+)/i);
      const guessMatch = text.match(/\b([1-5X])\s*\/\s*5\b/i) ?? text.match(/(\d+)\s+guess/i);
      const rawVal = guessMatch?.[1]?.toUpperCase();
      const lost = rawVal === "X";
      const guesses = !lost && rawVal ? Number(rawVal) : null;
      return {
        gameId: "linkedin-pinpoint",
        parserMode: "built-in",
        confidence: 0.95,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: lost ? "lost" : "won",
        scoreValue: guesses,
        scoreMax: 5,
        scoreDisplay: lost ? "X/5" : guesses !== null ? `${guesses}/5` : "Solved 📌",
        normalizedScore: lost
          ? 15
          : guesses !== null
            ? clamp(100 - (guesses - 1) * 16, 30, 100)
            : 85,
        rawText: text.trim(),
      };
    },
  },
  {
    gameId: "linkedin-crossclimb",
    match: (text) =>
      /\bcrossclimb\s*#?\d+/i.test(text) ||
      /linkedin\.com\/games\/crossclimb/i.test(text),
    parse: (text, refDate) => {
      const numMatch = text.match(/crossclimb\s*#?(\d+)/i);
      const secs = parseDurationToSeconds(text);
      return {
        gameId: "linkedin-crossclimb",
        parserMode: "built-in",
        confidence: 0.95,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "completed",
        scoreValue: secs,
        scoreDisplay: secs !== null ? formatSeconds(secs) : "Solved 🪜",
        normalizedScore:
          secs !== null ? clamp(105 - secs * 0.4, 30, 100) : 85,
        rawText: text.trim(),
      };
    },
  },
  {
    gameId: "linkedin-mini-sudoku",
    match: (text) =>
      /\bmini\s+sudoku\s*#?\d+/i.test(text) ||
      /linkedin\.com\/games\/mini-sudoku/i.test(text),
    parse: (text, refDate) => {
      const numMatch = text.match(/mini\s+sudoku\s*#?(\d+)/i);
      const secs = parseDurationToSeconds(text);
      return {
        gameId: "linkedin-mini-sudoku",
        parserMode: "built-in",
        confidence: 0.95,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "completed",
        scoreValue: secs,
        scoreDisplay: secs !== null ? formatSeconds(secs) : "Solved 🧮",
        normalizedScore:
          secs !== null ? clamp(105 - secs * 0.4, 30, 100) : 85,
        rawText: text.trim(),
      };
    },
  },
  {
    gameId: "linkedin-patches",
    match: (text) =>
      /\bpatches\s*#?\d+/i.test(text) ||
      /linkedin\.com\/games\/patches/i.test(text),
    parse: (text, refDate) => {
      const numMatch = text.match(/patches\s*#?(\d+)/i);
      const secs = parseDurationToSeconds(text);
      return {
        gameId: "linkedin-patches",
        parserMode: "built-in",
        confidence: 0.95,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "completed",
        scoreValue: secs,
        scoreDisplay: secs !== null ? formatSeconds(secs) : "Solved 🟪",
        normalizedScore:
          secs !== null ? clamp(105 - secs * 0.4, 30, 100) : 85,
        rawText: text.trim(),
      };
    },
  },
  {
    gameId: "linkedin-wend",
    match: (text) =>
      /\bwend\s*#?\d+/i.test(text) ||
      /linkedin\.com\/games\/wend/i.test(text),
    parse: (text, refDate) => {
      const numMatch = text.match(/wend\s*#?(\d+)/i);
      const secs = parseDurationToSeconds(text);
      return {
        gameId: "linkedin-wend",
        parserMode: "built-in",
        confidence: 0.95,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "completed",
        scoreValue: secs,
        scoreDisplay: secs !== null ? formatSeconds(secs) : "Solved 🔤",
        normalizedScore:
          secs !== null ? clamp(105 - secs * 0.4, 30, 100) : 85,
        rawText: text.trim(),
      };
    },
  },
  {
    gameId: "linkedin-sumbreak",
    match: (text) =>
      /\bsumbreak\s*#?\d+/i.test(text) ||
      /linkedin\.com\/games\/sumbreak/i.test(text),
    parse: (text, refDate) => {
      const numMatch = text.match(/sumbreak\s*#?(\d+)/i);
      const secs = parseDurationToSeconds(text);
      return {
        gameId: "linkedin-sumbreak",
        parserMode: "built-in",
        confidence: 0.95,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "completed",
        scoreValue: secs,
        scoreDisplay: secs !== null ? formatSeconds(secs) : "Solved ➕",
        normalizedScore:
          secs !== null ? clamp(105 - secs * 0.4, 30, 100) : 85,
        rawText: text.trim(),
      };
    },
  },
  {
    gameId: "nyt-pips",
    match: (text) =>
      /\bpips\s*#?\d+/i.test(text) || /nytimes\.com\/games\/pips/i.test(text),
    parse: (text, refDate) => {
      const numMatch = text.match(/pips\s*#?(\d+)/i);
      const secs = parseDurationToSeconds(text);
      return {
        gameId: "nyt-pips",
        parserMode: "built-in",
        confidence: 0.95,
        date: extractDateFromText(text, refDate),
        puzzleNumber: numMatch?.[1],
        outcome: "none",
        scoreValue: secs,
        scoreDisplay: secs !== null ? formatSeconds(secs) : "Solved 🀱",
        normalizedScore:
          secs !== null ? clamp(105 - secs * 0.35, 30, 100) : 85,
        rawText: text.trim(),
      };
    },
  },
];

// ============================================================================
// UNIVERSAL SMART PARSER (Handles ANY unseen game share like Seedle, Framed...)
// ============================================================================

function extractUrlFromShareText(rawText: string): string | null {
  const full = rawText.match(/https?:\/\/[^\s]+/i);
  if (full) return full[0];
  const bare = rawText.match(
    /\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|io|gg|world|app|net|org|co|wtf|earth|city|me|game)(?:\/[^\s]*)?/i
  );
  if (bare) return `https://${bare[0]}`;
  return null;
}

function normalizeHostAndPath(
  urlStr: string
): { origin: string; host: string; pathname: string } | null {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return {
      origin: parsed.origin,
      host: parsed.hostname.replace(/^www\./i, "").toLowerCase(),
      pathname: parsed.pathname.replace(/\/+$/, "").toLowerCase() || "/",
    };
  } catch {
    return null;
  }
}

function normalizeHost(urlStr: string): { origin: string; host: string } | null {
  const info = normalizeHostAndPath(urlStr);
  return info ? { origin: info.origin, host: info.host } : null;
}

function titleFromHost(host: string): string {
  const core = host.split(".")[0] ?? host;
  return core.charAt(0).toUpperCase() + core.slice(1);
}

function extractLeadingEmoji(line: string): string | null {
  const m = line.match(
    /^([\p{Extended_Pictographic}\u{1F300}-\u{1FAFF}][\u{FE0F}\u{200D}\p{Extended_Pictographic}]*)/u
  );
  return m?.[1] ?? null;
}

function cleanGameNameFromLine(line: string, hostFallback?: string): string {
  let cleaned = line
    .replace(/^[\p{Extended_Pictographic}\u{FE0F}\u{200D}\s]+/u, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(
      /\s*[-–—|]\s*(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\w*,?\s*)?(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+\d+|\d+\/\d+\/\d+|20\d{2}-\d{2}-\d{2}|Puzzle|Daily).*$/i,
      ""
    )
    .replace(/\s*(?:puzzle\s*)?#\d+.*$/i, "")
    .replace(/\s+[0-9X]+\/\d+.*$/i, "")
    .replace(
      /\s+(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+\d+(?:,?\s*20\d{2})?|\d{1,2}\/\d{1,2}\/20\d{2}).*$/i,
      ""
    )
    .replace(/\.(io|gg|com|app|net|org|co|wtf|earth|city)\b/gi, "")
    .replace(/^www\./i, "")
    .replace(/[-–—:|]+$/g, "")
    .trim();

  if ((!cleaned || cleaned.split(/\s+/).length > 5) && hostFallback) {
    cleaned = titleFromHost(hostFallback);
  }

  return cleaned || (hostFallback ? titleFromHost(hostFallback) : "Daily Game");
}

function matchExistingGame(
  rawText: string,
  knownGames: GameDefinition[]
): GameDefinition | null {
  if (knownGames.length === 0) return null;

  // Prefer built-in / global catalog games over custom duplicates
  const orderedGames = [
    ...knownGames.filter((g) => !g.isCustom),
    ...knownGames.filter((g) => g.isCustom),
  ];

  const extractedUrl = extractUrlFromShareText(rawText);
  const pastedInfo = extractedUrl ? normalizeHostAndPath(extractedUrl) : null;
  const lowerText = rawText.toLowerCase();

  // Pass 1: exact URL path match (handles multi-game publishers like nytimes.com, linkedin.com, routle.city)
  if (pastedInfo) {
    for (const game of orderedGames) {
      if (!game.url) continue;
      const gameInfo = normalizeHostAndPath(game.url);
      if (!gameInfo || gameInfo.host !== pastedInfo.host) continue;

      if (MULTI_GAME_HOSTS.has(pastedInfo.host)) {
        if (
          gameInfo.pathname !== "/" &&
          (pastedInfo.pathname === gameInfo.pathname ||
            pastedInfo.pathname.startsWith(`${gameInfo.pathname}/`))
        ) {
          return game;
        }
      } else {
        return game;
      }
    }
  }

  // Pass 2: explicit game name word-boundary match
  for (const game of orderedGames) {
    const escaped = game.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (
      escaped.length >= 3 &&
      new RegExp(`\\b${escaped}\\b`, "i").test(lowerText)
    ) {
      return game;
    }
  }

  // Pass 3: normalized alphanumeric match on first line / domain (e.g. "pinpointsf" -> "Pinpoint SF")
  const firstLine = extractLines(rawText)[0] ?? "";
  const firstLineKey = normalizeGameNameKey(firstLine);
  const hostCoreKey = pastedInfo
    ? normalizeGameNameKey(pastedInfo.host)
    : "";
  for (const game of orderedGames) {
    const gameKey = normalizeGameNameKey(game.name);
    if (gameKey.length < 5) continue;
    if (
      (hostCoreKey && hostCoreKey === gameKey) ||
      (firstLineKey && firstLineKey.includes(gameKey))
    ) {
      return game;
    }
  }

  return null;
}

const ACCENT_PALETTE = [
  "#10b981",
  "#8b5cf6",
  "#0ea5e9",
  "#f59e0b",
  "#ec4899",
  "#14b8a6",
  "#f97316",
];

function pickAccentForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return ACCENT_PALETTE[hash % ACCENT_PALETTE.length];
}

function extractUniversalDetails(rawText: string, refDate: Date) {
  const lines = extractLines(rawText);
  const extractedUrl = extractUrlFromShareText(rawText);
  const hostInfo = extractedUrl ? normalizeHost(extractedUrl) : null;
  const firstLine = lines[0] ?? "";
  const leadingEmoji = extractLeadingEmoji(firstLine) ?? "🎮";
  const detectedName = cleanGameNameFromLine(firstLine, hostInfo?.host);
  const date = extractDateFromText(rawText, refDate);
  const puzzleMatch = rawText.match(/(?:puzzle\s*)?#(\d+)\b/i);
  const puzzleNumber = puzzleMatch?.[1];

  const metadata: Record<string, string | number | boolean | string[] | number[]> = {};
  let scoreValue: number | null = null;
  let scoreMax: number | null = null;
  let scoreDisplay = "Logged";
  let normalizedScore: number | null = null;
  let scoringKind: ScoringKind = "points";
  let scoreUnit = "pts";
  let lowerIsBetter = false;
  let outcome: EntryOutcome = "none";
  let hasWinLoss = false;

  const scoreSearchText = stripDatesForScoreParsing(rawText);
  const gradeFracMatch = scoreSearchText.match(
    /grade[:\s-]*([SABCDEF][+-]?)\s*\(\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*\)/i
  );
  const gradeNumMatch = scoreSearchText.match(
    /grade[:\s-]*([SABCDEF][+-]?)\s*\(\s*(\d+(?:\.\d+)?)\s*\)/i
  );
  const fracMatch = scoreSearchText.match(/\b([0-9X]+)\s*\/\s*(\d+)\b/i);
  const scoreLabelMatch = scoreSearchText.match(
    /(?:final\s+score|score|points|pts)[:\s]+([\d,]+(?:\.\d+)?)/i
  );
  const attemptsMatch = scoreSearchText.match(/\battempts?[:\s]+(\d+)\b/i);
  const guessesMatch = scoreSearchText.match(/\bguesses?[:\s]+(\d+)\b/i);
  const hintsMatch = scoreSearchText.match(/\bhints?[:\s]+(\d+)\b/i);
  const timeMatch = scoreSearchText.match(
    /(?:time|⏱️?|\bin)[:\s]+(\d{1,2}:[0-5]\d:[0-5]\d|\d{1,3}:[0-5]\d|\d+m\s*\d+s\b)/i
  );

  if (gradeFracMatch) {
    const grade = gradeFracMatch[1].toUpperCase();
    scoreValue = Number(gradeFracMatch[2]);
    scoreMax = Number(gradeFracMatch[3]);
    scoreDisplay = `${grade} (${scoreValue}/${scoreMax})`;
    normalizedScore =
      scoreMax > 0 ? clamp((scoreValue / scoreMax) * 100) : 90;
    scoringKind = "fraction";
    scoreUnit = `/${scoreMax}`;
    metadata.grade = grade;
  } else if (gradeNumMatch) {
    const grade = gradeNumMatch[1].toUpperCase();
    scoreValue = Number(gradeNumMatch[2]);
    scoreMax = 100;
    scoreDisplay = `${grade} (${scoreValue})`;
    normalizedScore = clamp(scoreValue);
    scoringKind = "points";
    scoreUnit = "score";
    metadata.grade = grade;
  } else if (fracMatch) {
    const rawNum = fracMatch[1].toUpperCase();
    scoreMax = Number(fracMatch[2]);
    if (rawNum === "X") {
      outcome = "lost";
      hasWinLoss = true;
      scoreValue = null;
      scoreDisplay = `X/${scoreMax}`;
      normalizedScore = 10;
      scoringKind = "attempts";
      scoreUnit = "tries";
      lowerIsBetter = true;
    } else {
      scoreValue = Number(rawNum);
      scoreDisplay = `${scoreValue}/${scoreMax}`;
      if (scoreMax <= 8 && !/score|grade|correct/i.test(rawText)) {
        scoringKind = "attempts";
        scoreUnit = "tries";
        lowerIsBetter = true;
        hasWinLoss = true;
        outcome = "won";
        normalizedScore = clamp(
          100 - ((scoreValue - 1) / Math.max(1, scoreMax - 1)) * 65,
          25,
          100
        );
      } else {
        scoringKind = "fraction";
        scoreUnit = `/${scoreMax}`;
        normalizedScore =
          scoreMax > 0 ? clamp((scoreValue / scoreMax) * 100) : 80;
      }
    }
  } else if (scoreLabelMatch) {
    scoreValue = Number(scoreLabelMatch[1].replace(/,/g, ""));
    scoreDisplay = `${scoreValue} pts`;
    normalizedScore = clamp(
      scoreValue <= 100 ? scoreValue : (scoreValue / 1000) * 100,
      20,
      100
    );
    scoringKind = "points";
    scoreUnit = "pts";
  } else if (attemptsMatch || guessesMatch) {
    const val = Number((attemptsMatch ?? guessesMatch)![1]);
    scoreValue = val;
    scoreDisplay = `${val} ${attemptsMatch ? "attempts" : "guesses"}`;
    scoringKind = "guesses";
    scoreUnit = attemptsMatch ? "attempts" : "guesses";
    lowerIsBetter = true;
    normalizedScore = clamp(105 - val * 8, 25, 100);
  } else if (timeMatch) {
    const secs = parseDurationToSeconds(timeMatch[1]);
    scoreValue = secs;
    scoreDisplay = secs !== null ? formatSeconds(secs) : timeMatch[1];
    scoringKind = "time";
    scoreUnit = "sec";
    lowerIsBetter = true;
    normalizedScore = secs !== null ? clamp(105 - secs * 0.45, 25, 100) : 80;
  }

  if (attemptsMatch && scoringKind !== "guesses") {
    metadata.attempts = Number(attemptsMatch[1]);
  }
  if (guessesMatch && scoringKind !== "guesses") {
    metadata.guesses = Number(guessesMatch[1]);
  }
  if (hintsMatch) {
    metadata.hints = Number(hintsMatch[1]);
  }
  if (timeMatch && scoringKind !== "time") {
    metadata.duration = timeMatch[1];
  }

  const gridLines = lines.filter((line, idx) => {
    if (idx === 0) return false;
    if (/^https?:\/\//i.test(line)) return false;
    const emojiMatches = line.match(/[\p{Extended_Pictographic}]/gu);
    return (emojiMatches?.length ?? 0) >= 3;
  });

  const cleanUrl = hostInfo ? hostInfo.origin : "";

  return {
    detectedName,
    leadingEmoji,
    cleanUrl,
    date,
    puzzleNumber,
    outcome,
    scoreValue,
    scoreMax,
    scoreDisplay,
    normalizedScore,
    emojiGrid: gridLines.length > 0 ? gridLines.join("\n") : undefined,
    metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
    scoringKind,
    scoreUnit,
    lowerIsBetter,
    hasWinLoss,
  };
}

function attachInferredDate(
  result: ParsedGameResult,
  refDate: Date,
  existingEntries: PuzzleAnchorEntry[]
): ParsedGameResult {
  if (result.date || !result.gameId || !result.puzzleNumber) {
    return result;
  }
  const inferred = inferDateFromPuzzleNumber(
    result.gameId,
    result.puzzleNumber,
    refDate,
    existingEntries
  );
  if (!inferred) return result;

  return {
    ...result,
    date: inferred,
    detectedNotes: [
      ...(result.detectedNotes ?? []),
      `Date inferred from #${result.puzzleNumber} (${inferred}).`,
    ],
  };
}

/**
 * 3-Layer Smart Paste Parser:
 * 1. Specialized built-in parsers (Routle SF/NYC, MapTap, Perceptle, DailyOrbs, More/Less, Krillion, etc.)
 * 2. Matches existing user custom games by domain/name
 * 3. Universal heuristic auto-parser for ANY unseen daily game share (e.g. Seedle, Framed, Globle...)
 */
export function parseGameShareText(
  rawText: string,
  refDate: Date = new Date(),
  knownGames: GameDefinition[] = [],
  existingEntries: PuzzleAnchorEntry[] = []
): ParsedGameResult | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // Layer 1: Built-in specialized parsers
  for (const parser of PARSERS) {
    if (parser.match(trimmed)) {
      return attachInferredDate(
        parser.parse(trimmed, refDate),
        refDate,
        existingEntries
      );
    }
  }

  // Layer 2 & 3: Universal heuristic extraction
  const details = extractUniversalDetails(trimmed, refDate);
  const matchedExisting = matchExistingGame(trimmed, knownGames);

  if (matchedExisting) {
    return attachInferredDate(
      {
        gameId: matchedExisting.id,
        parserMode: matchedExisting.isCustom ? "custom-match" : "built-in",
        confidence: 0.93,
        date: details.date,
        puzzleNumber: details.puzzleNumber,
        outcome: matchedExisting.hasWinLoss ? details.outcome : "none",
        scoreValue: details.scoreValue,
        scoreMax: details.scoreMax,
        scoreDisplay: details.scoreDisplay,
        normalizedScore: details.normalizedScore,
        emojiGrid: details.emojiGrid,
        rawText: trimmed,
        metadata: details.metadata,
        detectedNotes: [
          matchedExisting.isCustom
            ? `Matched your custom game "${matchedExisting.name}".`
            : `Matched catalog game "${matchedExisting.name}".`,
        ],
      },
      refDate,
      existingEntries
    );
  }

  const hasSignal =
    Boolean(details.cleanUrl) ||
    details.scoreValue !== null ||
    Boolean(details.date) ||
    Boolean(details.emojiGrid);

  if (!hasSignal) return null;

  return {
    gameId: null,
    parserMode: "universal",
    confidence: 0.85,
    date: details.date,
    puzzleNumber: details.puzzleNumber,
    outcome: details.outcome,
    scoreValue: details.scoreValue,
    scoreMax: details.scoreMax,
    scoreDisplay: details.scoreDisplay,
    normalizedScore: details.normalizedScore,
    emojiGrid: details.emojiGrid,
    rawText: trimmed,
    metadata: details.metadata,
    suggestedGame: {
      name: details.detectedName,
      shortName: details.detectedName.slice(0, 14),
      category: "custom",
      url: details.cleanUrl,
      icon: details.leadingEmoji,
      accentColor: pickAccentForName(details.detectedName),
      scoringKind: details.scoringKind,
      scoreUnit: details.scoreUnit,
      lowerIsBetter: details.lowerIsBetter,
      hasWinLoss: details.hasWinLoss,
      supportsPaste: true,
      description: details.cleanUrl
        ? `Auto-discovered from ${details.cleanUrl.replace(/^https?:\/\//, "")}`
        : "Auto-discovered via Universal Smart Paste.",
    },
    detectedNotes: [
      `Auto-parsed new game "${details.detectedName}" — saving will add it to your Dailydex automatically.`,
    ],
  };
}

/**
 * Fallback helper for raw free-form text that has no recognizable share structure at all.
 */
export function extractFallbackGuess(
  rawText: string,
  refDate: Date = new Date()
): {
  guessedTitle: string;
  guessedUrl: string;
  guessedDate: string | null;
  guessedScoreDisplay: string;
  guessedScoreValue: number | null;
  guessedEmojiGrid: string;
} {
  const details = extractUniversalDetails(rawText, refDate);
  return {
    guessedTitle: details.detectedName,
    guessedUrl: details.cleanUrl,
    guessedDate: details.date,
    guessedScoreDisplay: details.scoreDisplay,
    guessedScoreValue: details.scoreValue,
    guessedEmojiGrid: details.emojiGrid ?? "",
  };
}
