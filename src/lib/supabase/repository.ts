import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  DailyEntry,
  Friendship,
  GameCategory,
  GameDefinition,
  ScoringKind,
  SkippedGame,
  UserProfile,
} from "@/types/dailydex";
import { DEFAULT_ACTIVE_GAME_IDS } from "@/lib/games/catalog";

interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  avatar_emoji: string;
  accent_color: string;
  tagline?: string | null;
  bio?: string | null;
}

interface GameRow {
  id: string;
  name: string;
  short_name: string;
  variant: string | null;
  publisher: string | null;
  category: string;
  url: string;
  icon: string;
  accent_color: string;
  scoring_kind: string;
  score_unit: string;
  lower_is_better: boolean;
  has_win_loss: boolean;
  supports_paste: boolean;
  description: string;
  is_system: boolean;
}

interface EntryRow {
  id: string;
  user_id: string;
  game_id: string;
  play_date: string;
  puzzle_number: string | null;
  outcome: DailyEntry["outcome"];
  score_value: number | null;
  score_max: number | null;
  score_display: string;
  normalized_score: number | null;
  emoji_grid: string | null;
  raw_text: string | null;
  metadata: DailyEntry["metadata"] | null;
  source: "paste" | "manual";
  created_at: string;
  updated_at: string;
}

interface FriendshipRow {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted" | "blocked";
  created_at: string;
}

interface SkippedRow {
  user_id: string;
  game_id: string;
  skip_date: string;
}

function mapProfile(row: ProfileRow, currentUserId: string): UserProfile {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarEmoji: row.avatar_emoji || "🧩",
    accentColor: row.accent_color || "#10b981",
    tagline: row.tagline ?? row.bio ?? "",
    isCurrentUser: row.id === currentUserId,
  };
}

function mapGame(row: GameRow): GameDefinition {
  return {
    id: row.id,
    name: row.name,
    shortName: row.short_name,
    variant: row.variant ?? undefined,
    publisher: row.publisher ?? undefined,
    category: (row.category as GameCategory) || "custom",
    url: row.url,
    icon: row.icon || "🎮",
    accentColor: row.accent_color || "#10b981",
    scoringKind: (row.scoring_kind as ScoringKind) || "points",
    scoreUnit: row.score_unit || "pts",
    lowerIsBetter: row.lower_is_better,
    hasWinLoss: row.has_win_loss,
    supportsPaste: row.supports_paste,
    description: row.description,
    isCustom: !row.is_system,
  };
}

function mapEntry(row: EntryRow): DailyEntry {
  return {
    id: row.id,
    userId: row.user_id,
    gameId: row.game_id,
    date: row.play_date,
    puzzleNumber: row.puzzle_number ?? undefined,
    outcome: row.outcome,
    scoreValue: row.score_value !== null ? Number(row.score_value) : null,
    scoreMax: row.score_max !== null ? Number(row.score_max) : null,
    scoreDisplay: row.score_display,
    normalizedScore:
      row.normalized_score !== null ? Number(row.normalized_score) : null,
    emojiGrid: row.emoji_grid ?? undefined,
    rawText: row.raw_text ?? undefined,
    metadata: row.metadata ?? undefined,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface RemoteWorkspaceSnapshot {
  users: UserProfile[];
  customGames: GameDefinition[];
  activeGameIds: string[];
  entries: DailyEntry[];
  friendships: Friendship[];
  skippedGames: SkippedGame[];
}

export async function ensureUserProfile(
  supabase: SupabaseClient,
  user: { id: string; email?: string | null; fullName?: string | null }
): Promise<{ ok: boolean; error?: string }> {
  const baseHandle = (user.email ?? "player")
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "");
  const cleanHandle = `${baseHandle || "player"}_${user.id.slice(0, 4)}`;
  const displayName =
    user.fullName?.trim() ||
    (baseHandle
      ? baseHandle.charAt(0).toUpperCase() + baseHandle.slice(1)
      : "Player");

  const { error } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      username: cleanHandle,
      display_name: displayName,
      avatar_emoji: "🧩",
    },
    { onConflict: "id", ignoreDuplicates: true }
  );

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function fetchRemoteWorkspace(
  supabase: SupabaseClient,
  userId: string
): Promise<{ snapshot: RemoteWorkspaceSnapshot | null; error?: string }> {
  const [
    profilesRes,
    customGamesRes,
    userGamesRes,
    entriesRes,
    friendshipsRes,
    skippedRes,
  ] = await Promise.all([
    supabase.from("profiles").select("*").limit(50),
    supabase.from("games").select("*").eq("is_system", false),
    supabase
      .from("user_games")
      .select("game_id, is_active")
      .eq("user_id", userId),
    supabase
      .from("daily_entries")
      .select("*")
      .order("play_date", { ascending: false })
      .limit(500),
    supabase
      .from("friendships")
      .select("*")
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`),
    supabase.from("skipped_games").select("*").eq("user_id", userId),
  ]);

  if (profilesRes.error) {
    return { snapshot: null, error: profilesRes.error.message };
  }

  const users = ((profilesRes.data ?? []) as ProfileRow[]).map((p) =>
    mapProfile(p, userId)
  );
  const customGames = ((customGamesRes.data ?? []) as GameRow[]).map(mapGame);
  const userGameRows = (userGamesRes.data ?? []) as Array<{
    game_id: string;
    is_active: boolean;
  }>;

  let activeGameIds: string[];
  if (userGameRows.length === 0 && DEFAULT_ACTIVE_GAME_IDS.length > 0) {
    activeGameIds = DEFAULT_ACTIVE_GAME_IDS;
    await supabase.from("user_games").upsert(
      DEFAULT_ACTIVE_GAME_IDS.map((gameId, idx) => ({
        user_id: userId,
        game_id: gameId,
        is_active: true,
        sort_order: idx,
      })),
      { onConflict: "user_id,game_id" }
    );
  } else {
    activeGameIds = userGameRows
      .filter((r) => r.is_active)
      .map((r) => r.game_id);
  }

  const entries = ((entriesRes.data ?? []) as EntryRow[]).map(mapEntry);
  const friendships: Friendship[] = (
    (friendshipsRes.data ?? []) as FriendshipRow[]
  )
    .filter((f) => f.status !== "blocked")
    .map((f) => ({
      id: f.id,
      friendId: f.requester_id === userId ? f.addressee_id : f.requester_id,
      status: f.status === "pending" ? "pending" : "accepted",
      addedAt: f.created_at,
    }));

  const skippedGames: SkippedGame[] = (
    (skippedRes.data ?? []) as SkippedRow[]
  ).map((s) => ({
    userId: s.user_id,
    gameId: s.game_id,
    date: s.skip_date,
  }));

  const firstError =
    customGamesRes.error?.message ||
    userGamesRes.error?.message ||
    entriesRes.error?.message ||
    friendshipsRes.error?.message ||
    skippedRes.error?.message;

  return {
    snapshot: {
      users,
      customGames,
      activeGameIds,
      entries,
      friendships,
      skippedGames,
    },
    error: firstError,
  };
}

export async function syncUpsertEntry(
  supabase: SupabaseClient,
  entry: DailyEntry
) {
  await supabase.from("daily_entries").upsert(
    {
      user_id: entry.userId,
      game_id: entry.gameId,
      play_date: entry.date,
      puzzle_number: entry.puzzleNumber ?? null,
      outcome: entry.outcome,
      score_value: entry.scoreValue,
      score_max: entry.scoreMax ?? null,
      score_display: entry.scoreDisplay,
      normalized_score: entry.normalizedScore,
      emoji_grid: entry.emojiGrid ?? null,
      raw_text: entry.rawText ?? null,
      metadata: entry.metadata ?? {},
      source: entry.source,
    },
    { onConflict: "user_id,game_id,play_date" }
  );
}

export async function syncDeleteEntry(
  supabase: SupabaseClient,
  userId: string,
  gameId: string,
  date: string
) {
  await supabase
    .from("daily_entries")
    .delete()
    .eq("user_id", userId)
    .eq("game_id", gameId)
    .eq("play_date", date);
}

export async function syncUserGame(
  supabase: SupabaseClient,
  userId: string,
  gameId: string,
  isActive: boolean
) {
  await supabase.from("user_games").upsert(
    {
      user_id: userId,
      game_id: gameId,
      is_active: isActive,
    },
    { onConflict: "user_id,game_id" }
  );
}

export async function syncSkipGame(
  supabase: SupabaseClient,
  userId: string,
  gameId: string,
  date: string,
  skipped: boolean
) {
  if (skipped) {
    await supabase.from("skipped_games").upsert(
      { user_id: userId, game_id: gameId, skip_date: date },
      { onConflict: "user_id,game_id,skip_date" }
    );
  } else {
    await supabase
      .from("skipped_games")
      .delete()
      .eq("user_id", userId)
      .eq("game_id", gameId)
      .eq("skip_date", date);
  }
}

export async function syncCreateCustomGame(
  supabase: SupabaseClient,
  userId: string,
  game: GameDefinition
) {
  await supabase.from("games").upsert(
    {
      id: game.id,
      name: game.name,
      short_name: game.shortName,
      category: game.category,
      url: game.url,
      icon: game.icon,
      accent_color: game.accentColor,
      scoring_kind: game.scoringKind,
      score_unit: game.scoreUnit,
      lower_is_better: game.lowerIsBetter,
      has_win_loss: Boolean(game.hasWinLoss),
      supports_paste: game.supportsPaste,
      description: game.description,
      is_system: false,
      created_by: userId,
    },
    { onConflict: "id" }
  );
  await syncUserGame(supabase, userId, game.id, true);
}

export async function syncDeleteCustomGame(
  supabase: SupabaseClient,
  userId: string,
  gameId: string
) {
  await supabase
    .from("games")
    .delete()
    .eq("id", gameId)
    .eq("created_by", userId);
}

export async function syncUpdateProfile(
  supabase: SupabaseClient,
  userId: string,
  fullProfile: {
    displayName: string;
    username: string;
    avatarEmoji: string;
    tagline: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  const payload = {
    id: userId,
    display_name: fullProfile.displayName,
    username: fullProfile.username,
    avatar_emoji: fullProfile.avatarEmoji,
    tagline: fullProfile.tagline,
  };

  const { error } = await supabase
    .from("profiles")
    .upsert(payload, { onConflict: "id" })
    .select("id")
    .single();

  if (!error) {
    return { ok: true };
  }

  // Fallback for schemas that used `bio` instead of `tagline`
  if (/tagline/i.test(error.message)) {
    const retry = await supabase
      .from("profiles")
      .upsert(
        {
          id: userId,
          display_name: fullProfile.displayName,
          username: fullProfile.username,
          avatar_emoji: fullProfile.avatarEmoji,
          bio: fullProfile.tagline,
        },
        { onConflict: "id" }
      )
      .select("id")
      .single();

    if (!retry.error) return { ok: true };
    return { ok: false, error: retry.error.message };
  }

  return { ok: false, error: error.message };
}

export async function syncAddFriendship(
  supabase: SupabaseClient,
  userId: string,
  friendId: string
) {
  await supabase.from("friendships").upsert(
    {
      requester_id: userId,
      addressee_id: friendId,
      status: "accepted",
    },
    { onConflict: "requester_id,addressee_id" }
  );
}

export async function syncRemoveFriendship(
  supabase: SupabaseClient,
  userId: string,
  friendId: string
) {
  await supabase
    .from("friendships")
    .delete()
    .or(
      `and(requester_id.eq.${userId},addressee_id.eq.${friendId}),and(requester_id.eq.${friendId},addressee_id.eq.${userId})`
    );
}
