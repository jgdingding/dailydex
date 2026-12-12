export type GameCategory =
  | "geography"
  | "word"
  | "trivia"
  | "logic"
  | "perception"
  | "nyt"
  | "linkedin"
  | "custom";

export type ScoringKind =
  | "points"
  | "attempts"
  | "fraction"
  | "guesses"
  | "hints"
  | "time"
  | "rank"
  | "completion";

export type EntryOutcome = "won" | "lost" | "completed" | "none";

export interface GameDefinition {
  id: string;
  name: string;
  shortName: string;
  variant?: string;
  publisher?: string;
  category: GameCategory;
  url: string;
  icon: string;
  accentColor: string;
  scoringKind: ScoringKind;
  scoreUnit: string;
  lowerIsBetter: boolean;
  /** Whether this game has a meaningful Win/Loss outcome (e.g. Wordle, Routle, DailyOrbs). Score-only games like MapTap or Seedle set this false. */
  hasWinLoss?: boolean;
  supportsPaste: boolean;
  rankOptions?: string[];
  description: string;
  isCustom?: boolean;
  createdBy?: string;
}

export interface DailyEntry {
  id: string;
  userId: string;
  gameId: string;
  /** Local calendar date YYYY-MM-DD */
  date: string;
  puzzleNumber?: string;
  outcome: EntryOutcome;
  scoreValue: number | null;
  scoreMax?: number | null;
  scoreDisplay: string;
  /** 0-100 performance score used for cross-game trends */
  normalizedScore: number | null;
  emojiGrid?: string;
  rawText?: string;
  metadata?: Record<string, string | number | boolean | string[] | number[]>;
  source: "paste" | "manual";
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  avatarEmoji: string;
  accentColor: string;
  tagline?: string;
  isCurrentUser?: boolean;
}

export interface Friendship {
  id: string;
  requesterId: string;
  addresseeId: string;
  friendId: string;
  direction: "incoming" | "outgoing";
  status: "accepted" | "pending";
  addedAt: string;
}

export interface ParsedGameResult {
  /** Existing gameId if matched, or null if universal parser detected a brand-new game */
  gameId: string | null;
  /** Suggested game definition when gameId is null (auto-created on save!) */
  suggestedGame?: Omit<GameDefinition, "id" | "isCustom">;
  parserMode: "built-in" | "custom-match" | "universal";
  confidence: number;
  date: string | null;
  puzzleNumber?: string;
  outcome: EntryOutcome;
  scoreValue: number | null;
  scoreMax?: number | null;
  scoreDisplay: string;
  normalizedScore: number | null;
  emojiGrid?: string;
  rawText: string;
  metadata?: Record<string, string | number | boolean | string[] | number[]>;
  detectedNotes?: string[];
}

export type DigestFormat = "compact" | "full" | "spoiler-safe";

export interface SkippedGame {
  userId: string;
  gameId: string;
  /** Local calendar date YYYY-MM-DD */
  date: string;
}

export interface DigestOptions {
  format: DigestFormat;
  includeLinks: boolean;
  includeStreak: boolean;
  includeUnplayedCount: boolean;
  date: string;
}
