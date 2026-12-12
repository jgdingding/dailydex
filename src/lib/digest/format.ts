import type {
  DailyEntry,
  DigestOptions,
  GameDefinition,
} from "@/types/dailydex";
import { formatShortDate } from "@/lib/utils/date";

export function buildDailyDigest(
  entries: DailyEntry[],
  gamesById: Record<string, GameDefinition>,
  totalTrackedCount: number,
  currentStreak: number,
  options: DigestOptions
): string {
  const dayEntries = entries
    .filter((e) => e.date === options.date)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const dateLabel = formatShortDate(options.date);
  const streakPart =
    options.includeStreak && currentStreak > 0
      ? ` • 🔥 ${currentStreak}d streak`
      : "";
  const progressPart = options.includeUnplayedCount
    ? ` (${dayEntries.length}/${Math.max(totalTrackedCount, dayEntries.length)})`
    : "";

  const header = `🧩 Dailydex — ${dateLabel}${progressPart}${streakPart}`;

  if (dayEntries.length === 0) {
    return `${header}\nNo games logged for ${dateLabel}.`;
  }

  if (options.format === "full") {
    const blocks = dayEntries.map((entry) => {
      const game = gamesById[entry.gameId];
      const title = game
        ? `${game.icon} ${game.name}${entry.puzzleNumber ? ` #${entry.puzzleNumber}` : ""} — ${entry.scoreDisplay}`
        : `${entry.gameId} — ${entry.scoreDisplay}`;
      const grid = entry.emojiGrid ? `\n${entry.emojiGrid}` : "";
      const link =
        options.includeLinks && game?.url ? `\n${game.url}` : "";
      return `${title}${grid}${link}`;
    });
    return `${header}\n\n${blocks.join("\n\n")}`;
  }

  if (options.format === "spoiler-safe") {
    const lines = dayEntries.map((entry) => {
      const game = gamesById[entry.gameId];
      const badge =
        entry.outcome === "lost"
          ? "✕"
          : entry.normalizedScore !== null && entry.normalizedScore >= 85
            ? "★"
            : "✓";
      const label = game ? `${game.icon} ${game.shortName}` : entry.gameId;
      const link = options.includeLinks && game?.url ? ` (${game.url})` : "";
      return `${badge} ${label}: ${entry.scoreDisplay}${link}`;
    });
    return `${header}\n🔒 Spoiler-safe recap\n${lines.join("\n")}`;
  }

  // Default: compact 1-line summary per game
  const lines = dayEntries.map((entry) => {
    const game = gamesById[entry.gameId];
    const label = game ? `${game.icon} ${game.shortName}` : entry.gameId;
    const puzzleTag = entry.puzzleNumber ? ` #${entry.puzzleNumber}` : "";
    const singleLineGrid =
      entry.emojiGrid &&
      !entry.emojiGrid.includes("\n") &&
      entry.emojiGrid.length <= 56
        ? ` | ${entry.emojiGrid.replace(/\s{2,}/g, " ").trim()}`
        : "";
    const link = options.includeLinks && game?.url ? ` — ${game.url}` : "";
    return `• ${label}${puzzleTag}: ${entry.scoreDisplay}${singleLineGrid}${link}`;
  });

  return `${header}\n${lines.join("\n")}`;
}
