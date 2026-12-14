import type { DailyEntry, GameDefinition } from "@/types/dailydex";
import { addDays, getLastNDays } from "@/lib/utils/date";

export interface RankBreakdown {
  bestRank: string | null;
  geniusCount: number;
  queenBeeCount: number;
  counts: Record<string, number>;
}

export interface GameStats {
  gameId: string;
  plays: number;
  wins: number;
  winRate: number;
  currentStreak: number;
  bestStreak: number;
  averageScore: number | null;
  bestScore: number | null;
  averageNormalized: number | null;
  rankBreakdown?: RankBreakdown;
  recentEntries: DailyEntry[];
}

export interface HeatmapDay {
  date: string;
  count: number;
  avgNormalized: number | null;
}

export function computeOverallStreak(
  entries: DailyEntry[],
  todayKey: string
): { current: number; best: number } {
  const uniqueDates = Array.from(new Set(entries.map((e) => e.date))).sort();
  if (uniqueDates.length === 0) return { current: 0, best: 0 };

  const dateSet = new Set(uniqueDates);

  // Best streak
  let best = 0;
  let running = 0;
  for (let i = 0; i < uniqueDates.length; i++) {
    if (i === 0) {
      running = 1;
    } else {
      const expectedNext = addDays(uniqueDates[i - 1], 1);
      running = uniqueDates[i] === expectedNext ? running + 1 : 1;
    }
    if (running > best) best = running;
  }

  // Current streak (counts if played today or yesterday)
  let cursor = dateSet.has(todayKey) ? todayKey : addDays(todayKey, -1);
  let current = 0;
  while (dateSet.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  return { current, best };
}

function extractEntryRank(
  entry: DailyEntry,
  rankOptions?: string[]
): string | null {
  const metaRank = entry.metadata?.rank;
  if (typeof metaRank === "string" && metaRank.trim()) {
    return metaRank.trim();
  }
  const orderedOptions = [...(rankOptions ?? [])].sort(
    (a, b) => b.length - a.length
  );
  for (const opt of orderedOptions) {
    if (entry.scoreDisplay.toLowerCase().includes(opt.toLowerCase())) {
      return opt;
    }
  }
  return null;
}

export function computeGameStats(
  entries: DailyEntry[],
  game: GameDefinition,
  todayKey: string
): GameStats {
  const gameEntries = entries
    .filter((e) => e.gameId === game.id)
    .sort((a, b) => a.date.localeCompare(b.date));

  const plays = gameEntries.length;
  const wins = game.hasWinLoss
    ? gameEntries.filter((e) => e.outcome === "won").length
    : gameEntries.filter((e) => e.outcome !== "lost").length;
  const winRate = plays > 0 ? Math.round((wins / plays) * 100) : 0;

  const streaks = computeOverallStreak(gameEntries, todayKey);

  const numericScores = gameEntries
    .map((e) => e.scoreValue)
    .filter((v): v is number => v !== null && !Number.isNaN(v));

  // Exclude lost attempts from personal best so a lost 0 never crowns bestScore
  const eligibleBestScores = gameEntries
    .filter((e) => e.outcome !== "lost")
    .map((e) => e.scoreValue)
    .filter((v): v is number => v !== null && !Number.isNaN(v));

  const averageScore =
    numericScores.length > 0
      ? Number(
          (
            numericScores.reduce((acc, n) => acc + n, 0) / numericScores.length
          ).toFixed(1)
        )
      : null;

  const bestScore =
    eligibleBestScores.length > 0
      ? game.lowerIsBetter
        ? Math.min(...eligibleBestScores)
        : Math.max(...eligibleBestScores)
      : null;

  const normScores = gameEntries
    .map((e) => e.normalizedScore)
    .filter((v): v is number => v !== null && !Number.isNaN(v));

  const averageNormalized =
    normScores.length > 0
      ? Math.round(normScores.reduce((a, b) => a + b, 0) / normScores.length)
      : null;

  let rankBreakdown: RankBreakdown | undefined;
  if (game.scoringKind === "rank") {
    const counts: Record<string, number> = {};
    let bestRank: string | null = null;
    let bestIdx = -1;
    let geniusCount = 0;
    let queenBeeCount = 0;
    const options = game.rankOptions ?? [];

    for (const entry of gameEntries) {
      const rank = extractEntryRank(entry, options);
      if (!rank) continue;
      counts[rank] = (counts[rank] ?? 0) + 1;
      const lower = rank.toLowerCase();
      if (lower === "genius") geniusCount += 1;
      if (lower === "queen bee") queenBeeCount += 1;

      const optIdx = options.findIndex((o) => o.toLowerCase() === lower);
      if (optIdx > bestIdx) {
        bestIdx = optIdx;
        bestRank = options[optIdx];
      } else if (bestRank === null) {
        bestRank = rank;
      }
    }

    rankBreakdown = {
      bestRank,
      geniusCount,
      queenBeeCount,
      counts,
    };
  }

  return {
    gameId: game.id,
    plays,
    wins,
    winRate,
    currentStreak: streaks.current,
    bestStreak: streaks.best,
    averageScore,
    bestScore,
    averageNormalized,
    ...(rankBreakdown ? { rankBreakdown } : {}),
    recentEntries: gameEntries.slice(-14),
  };
}

export interface RankedHeadToHead {
  sorted: DailyEntry[];
  winnerEntryIds: Set<string>;
}

/**
 * Ranks head-to-head entries for a single game on a given day and identifies
 * all winners (including ties). Respects `game.lowerIsBetter` (e.g., solve
 * time in seconds for NYT Mini/Midi/Crossword, guesses for Wordle/Routle).
 */
export function rankHeadToHeadEntries(
  entries: DailyEntry[],
  game?: Pick<GameDefinition, "lowerIsBetter">
): RankedHeadToHead {
  const sorted = [...entries].sort((a, b) => {
    if (a.outcome === "lost" && b.outcome !== "lost") return 1;
    if (b.outcome === "lost" && a.outcome !== "lost") return -1;
    const aHasScore = a.scoreValue !== null;
    const bHasScore = b.scoreValue !== null;
    if (aHasScore && bHasScore) {
      const diff = game?.lowerIsBetter
        ? (a.scoreValue as number) - (b.scoreValue as number)
        : (b.scoreValue as number) - (a.scoreValue as number);
      if (diff !== 0) return diff;
    } else if (aHasScore !== bHasScore) {
      return aHasScore ? -1 : 1;
    }
    return (b.normalizedScore ?? 0) - (a.normalizedScore ?? 0);
  });

  const winnerEntryIds = new Set<string>();
  if (sorted.length > 1 && sorted[0].outcome !== "lost") {
    const top = sorted[0];
    const topHasScore = top.scoreValue !== null;
    for (const entry of sorted) {
      if (entry.outcome === "lost") continue;
      const entryHasScore = entry.scoreValue !== null;
      if (topHasScore !== entryHasScore) continue;
      const tied = topHasScore
        ? entry.scoreValue === top.scoreValue
        : (entry.normalizedScore ?? 0) === (top.normalizedScore ?? 0);
      if (tied) winnerEntryIds.add(entry.id);
    }
  }

  return { sorted, winnerEntryIds };
}

export function computeActivityHeatmap(
  entries: DailyEntry[],
  endDateKey: string,
  days = 42
): HeatmapDay[] {
  const keys = getLastNDays(endDateKey, days);
  const byDate = new Map<string, DailyEntry[]>();

  for (const entry of entries) {
    const arr = byDate.get(entry.date);
    if (arr) arr.push(entry);
    else byDate.set(entry.date, [entry]);
  }

  return keys.map((date) => {
    const dayEntries = byDate.get(date) ?? [];
    const norms = dayEntries
      .map((e) => e.normalizedScore)
      .filter((v): v is number => v !== null);
    const avgNormalized =
      norms.length > 0
        ? Math.round(norms.reduce((a, b) => a + b, 0) / norms.length)
        : null;
    return {
      date,
      count: dayEntries.length,
      avgNormalized,
    };
  });
}
