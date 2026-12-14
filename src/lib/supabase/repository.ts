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
import { addDays, toLocalDateKey } from "@/lib/utils/date";
import { sanitizeHttpUrl } from "@/lib/utils/url";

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
  created_by: string | null;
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

export interface SyncResult {
  ok: boolean;
  error?: string;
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
    url: sanitizeHttpUrl(row.url),
    icon: row.icon || "🎮",
    accentColor: row.accent_color || "#10b981",
    scoringKind: (row.scoring_kind as ScoringKind) || "points",
    scoreUnit: row.score_unit || "pts",
    lowerIsBetter: row.lower_is_better,
    hasWinLoss: row.has_win_loss,
    supportsPaste: row.supports_paste,
    description: row.description,
    isCustom: !row.is_system,
    createdBy: row.created_by ?? undefined,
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
  systemGames: GameDefinition[];
  customGames: GameDefinition[];
  friendCustomGames: GameDefinition[];
  activeGameIds: string[];
  entries: DailyEntry[];
  friendships: Friendship[];
  skippedGames: SkippedGame[];
}

export async function ensureUserProfile(
  supabase: SupabaseClient,
  user: { id: string; email?: string | null; fullName?: string | null }
): Promise<SyncResult> {
  // Check if profile already exists first so we don't risk unnecessary username collisions
  const existing = await supabase
    .from("profiles")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();

  if (existing.error) {
    return { ok: false, error: existing.error.message };
  }
  if (existing.data) {
    return { ok: true };
  }

  const rawBase = (user.email ?? "player")
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 24);
  const baseHandle = rawBase.length >= 2 ? rawBase : "player";
  const displayName =
    user.fullName?.trim() ||
    (baseHandle
      ? baseHandle.charAt(0).toUpperCase() + baseHandle.slice(1)
      : "Player");

  // Try claiming the clean email-prefix handle first (only fall back on collision)
  const candidates = [
    baseHandle,
    `${baseHandle.slice(0, 28)}2`,
    `${baseHandle.slice(0, 22)}_${user.id.replace(/-/g, "").slice(0, 4)}`,
    `p_${user.id.replace(/-/g, "").slice(0, 16)}`,
  ];

  for (const candidate of candidates) {
    const { error } = await supabase.from("profiles").upsert(
      {
        id: user.id,
        username: candidate,
        display_name: displayName,
        avatar_emoji: "🧩",
      },
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (!error) return { ok: true };
    if (error.code !== "23505") {
      return { ok: false, error: error.message };
    }
  }

  return { ok: false, error: "Could not allocate a unique username." };
}

export async function fetchRemoteWorkspace(
  supabase: SupabaseClient,
  userId: string
): Promise<{ snapshot: RemoteWorkspaceSnapshot | null; error?: string }> {
  // Step 1: Fetch friendships, own rotation, own custom games, skipped games, and own entries
  const friendEntriesSince = addDays(toLocalDateKey(), -30);

  const [
    friendshipsRes,
    gamesRes,
    userGamesRes,
    myEntriesRes,
    skippedRes,
  ] = await Promise.all([
    supabase
      .from("friendships")
      .select("*")
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`),
    supabase.from("games").select("*"),
    supabase
      .from("user_games")
      .select("game_id, is_active, sort_order")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("daily_entries")
      .select("*")
      .eq("user_id", userId)
      .order("play_date", { ascending: false })
      .limit(2000),
    supabase.from("skipped_games").select("*").eq("user_id", userId),
  ]);

  // If critical core queries failed, fail cleanly instead of clobbering UI with empty arrays
  const coreError =
    friendshipsRes.error?.message ||
    gamesRes.error?.message ||
    userGamesRes.error?.message ||
    myEntriesRes.error?.message ||
    skippedRes.error?.message;

  if (coreError) {
    return { snapshot: null, error: coreError };
  }

  const friendships: Friendship[] = (
    (friendshipsRes.data ?? []) as FriendshipRow[]
  )
    .filter((f) => f.status !== "blocked")
    .map((f) => ({
      id: f.id,
      requesterId: f.requester_id,
      addresseeId: f.addressee_id,
      friendId: f.requester_id === userId ? f.addressee_id : f.requester_id,
      direction: f.requester_id === userId ? "outgoing" : "incoming",
      status: f.status === "pending" ? "pending" : "accepted",
      addedAt: f.created_at,
    }));

  const partnerIds = Array.from(
    new Set([userId, ...friendships.map((f) => f.friendId)])
  );
  const acceptedFriendIds = friendships
    .filter((f) => f.status === "accepted")
    .map((f) => f.friendId);

  // Step 2: Fetch ONLY needed profiles (self + friendship partners) & friends' recent entries
  const [profilesRes, friendEntriesRes] = await Promise.all([
    supabase.from("profiles").select("*").in("id", partnerIds),
    acceptedFriendIds.length > 0
      ? supabase
          .from("daily_entries")
          .select("*")
          .in("user_id", acceptedFriendIds)
          .gte("play_date", friendEntriesSince)
          .order("play_date", { ascending: false })
          .limit(1000)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (profilesRes.error) {
    return { snapshot: null, error: profilesRes.error.message };
  }

  const users = ((profilesRes.data ?? []) as ProfileRow[]).map((p) =>
    mapProfile(p, userId)
  );

  // Separate global system games, own custom games, and friends' custom games (C6 fix)
  const allGameRows = ((gamesRes.data ?? []) as GameRow[]).map(mapGame);
  const systemGames = allGameRows.filter((g) => !g.isCustom);
  const customGames = allGameRows.filter(
    (g) => g.isCustom && g.createdBy === userId
  );
  const friendCustomGames = allGameRows.filter(
    (g) => g.isCustom && g.createdBy && g.createdBy !== userId
  );

  const userGameRows = (userGamesRes.data ?? []) as Array<{
    game_id: string;
    is_active: boolean;
    sort_order: number;
  }>;
  const activeGameIds = userGameRows
    .filter((r) => r.is_active)
    .map((r) => r.game_id);

  const myEntries = ((myEntriesRes.data ?? []) as EntryRow[]).map(mapEntry);
  const friendEntries = (
    (friendEntriesRes.data ?? []) as EntryRow[]
  ).map(mapEntry);

  const skippedGames: SkippedGame[] = (
    (skippedRes.data ?? []) as SkippedRow[]
  ).map((s) => ({
    userId: s.user_id,
    gameId: s.game_id,
    date: s.skip_date,
  }));

  return {
    snapshot: {
      users,
      systemGames,
      customGames,
      friendCustomGames,
      activeGameIds,
      entries: [...myEntries, ...friendEntries],
      friendships,
      skippedGames,
    },
    error: friendEntriesRes.error?.message,
  };
}

export async function findProfileByHandle(
  supabase: SupabaseClient,
  handle: string,
  currentUserId: string
): Promise<{ profile: UserProfile | null; error?: string }> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("username", handle.trim().toLowerCase())
    .maybeSingle();

  if (error) return { profile: null, error: error.message };
  if (!data) return { profile: null };
  return { profile: mapProfile(data as ProfileRow, currentUserId) };
}

export async function searchProfilesByQuery(
  supabase: SupabaseClient,
  rawQuery: string,
  currentUserId: string,
  limit = 6
): Promise<{ profiles: UserProfile[]; error?: string }> {
  // Strip leading @ and PostgREST filter syntax characters so the .or() expression stays safe
  const cleaned = rawQuery
    .trim()
    .replace(/^@+/, "")
    .replace(/[,()*%\\]/g, "")
    .trim();

  if (!cleaned) return { profiles: [] };

  const pattern = `%${cleaned}%`;
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .neq("id", currentUserId)
    .or(`username.ilike.${pattern},display_name.ilike.${pattern}`)
    .limit(limit * 2);

  if (error) return { profiles: [], error: error.message };

  const lower = cleaned.toLowerCase();
  const mapped = ((data ?? []) as ProfileRow[])
    .map((row) => mapProfile(row, currentUserId))
    .sort((a, b) => {
      const aU = a.username.toLowerCase();
      const bU = b.username.toLowerCase();
      const aD = a.displayName.toLowerCase();
      const bD = b.displayName.toLowerCase();
      const score = (u: string, d: string) => {
        if (u === lower) return 0;
        if (u.startsWith(lower)) return 1;
        if (d.startsWith(lower)) return 2;
        if (u.includes(lower)) return 3;
        return 4;
      };
      const diff = score(aU, aD) - score(bU, bD);
      return diff !== 0 ? diff : aU.localeCompare(bU);
    })
    .slice(0, limit);

  return { profiles: mapped };
}

export async function fetchFriendEntriesAndGames(
  supabase: SupabaseClient,
  friendId: string
): Promise<{
  entries: DailyEntry[];
  games: GameDefinition[];
  error?: string;
}> {
  const since = addDays(toLocalDateKey(), -30);
  const [entriesRes, gamesRes] = await Promise.all([
    supabase
      .from("daily_entries")
      .select("*")
      .eq("user_id", friendId)
      .gte("play_date", since)
      .order("play_date", { ascending: false })
      .limit(300),
    supabase
      .from("games")
      .select("*")
      .eq("is_system", false)
      .eq("created_by", friendId),
  ]);

  return {
    entries: ((entriesRes.data ?? []) as EntryRow[]).map(mapEntry),
    games: ((gamesRes.data ?? []) as GameRow[]).map(mapGame),
    error: entriesRes.error?.message || gamesRes.error?.message,
  };
}

export async function syncUpsertEntry(
  supabase: SupabaseClient,
  entry: DailyEntry
): Promise<SyncResult> {
  const { error } = await supabase.from("daily_entries").upsert(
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
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncDeleteEntry(
  supabase: SupabaseClient,
  userId: string,
  gameId: string,
  date: string
): Promise<SyncResult> {
  const { error } = await supabase
    .from("daily_entries")
    .delete()
    .eq("user_id", userId)
    .eq("game_id", gameId)
    .eq("play_date", date);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncUserGame(
  supabase: SupabaseClient,
  userId: string,
  gameId: string,
  isActive: boolean,
  sortOrder = 0
): Promise<SyncResult> {
  const { error } = await supabase.from("user_games").upsert(
    {
      user_id: userId,
      game_id: gameId,
      is_active: isActive,
      sort_order: sortOrder,
    },
    { onConflict: "user_id,game_id" }
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncSkipGame(
  supabase: SupabaseClient,
  userId: string,
  gameId: string,
  date: string,
  skipped: boolean
): Promise<SyncResult> {
  if (skipped) {
    const { error } = await supabase.from("skipped_games").upsert(
      { user_id: userId, game_id: gameId, skip_date: date },
      { onConflict: "user_id,game_id,skip_date" }
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }
  const { error } = await supabase
    .from("skipped_games")
    .delete()
    .eq("user_id", userId)
    .eq("game_id", gameId)
    .eq("skip_date", date);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncCreateCustomGame(
  supabase: SupabaseClient,
  userId: string,
  game: GameDefinition,
  sortOrder = 0
): Promise<SyncResult> {
  const { error } = await supabase.from("games").upsert(
    {
      id: game.id,
      name: game.name,
      short_name: game.shortName,
      variant: game.variant ?? null,
      publisher: game.publisher ?? null,
      category: game.category,
      url: sanitizeHttpUrl(game.url),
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
  if (error) return { ok: false, error: error.message };
  return syncUserGame(supabase, userId, game.id, true, sortOrder);
}

export async function syncUpdateCustomGame(
  supabase: SupabaseClient,
  userId: string,
  game: GameDefinition
): Promise<SyncResult> {
  const { error } = await supabase
    .from("games")
    .update({
      name: game.name,
      short_name: game.shortName,
      variant: game.variant ?? null,
      publisher: game.publisher ?? null,
      category: game.category,
      url: sanitizeHttpUrl(game.url),
      icon: game.icon,
      accent_color: game.accentColor,
      scoring_kind: game.scoringKind,
      score_unit: game.scoreUnit,
      lower_is_better: game.lowerIsBetter,
      has_win_loss: Boolean(game.hasWinLoss),
      supports_paste: game.supportsPaste,
      description: game.description,
    })
    .eq("id", game.id)
    .eq("created_by", userId)
    .eq("is_system", false);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncDeleteCustomGame(
  supabase: SupabaseClient,
  userId: string,
  gameId: string
): Promise<SyncResult> {
  const { error } = await supabase
    .from("games")
    .delete()
    .eq("id", gameId)
    .eq("created_by", userId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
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
): Promise<SyncResult> {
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

export async function syncSendFriendRequest(
  supabase: SupabaseClient,
  userId: string,
  targetUserId: string
): Promise<{ ok: boolean; friendshipId?: string; error?: string }> {
  const { data, error } = await supabase
    .from("friendships")
    .insert({
      requester_id: userId,
      addressee_id: targetUserId,
      status: "pending",
    })
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };
  return { ok: true, friendshipId: (data as { id: string })?.id };
}

export async function syncAcceptFriendRequest(
  supabase: SupabaseClient,
  friendshipId: string,
  currentUserId: string
): Promise<SyncResult> {
  const { error } = await supabase
    .from("friendships")
    .update({ status: "accepted" })
    .eq("id", friendshipId)
    .eq("addressee_id", currentUserId)
    .eq("status", "pending");

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncRemoveFriendship(
  supabase: SupabaseClient,
  userId: string,
  friendId: string
): Promise<SyncResult> {
  const { error } = await supabase
    .from("friendships")
    .delete()
    .or(
      `and(requester_id.eq.${userId},addressee_id.eq.${friendId}),and(requester_id.eq.${friendId},addressee_id.eq.${userId})`
    );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function fetchOrCreateShortcutToken(
  supabase: SupabaseClient
): Promise<{ token: string | null; error?: string }> {
  const { data, error } = await supabase.rpc("get_or_create_shortcut_token");
  if (error) return { token: null, error: error.message };
  return { token: typeof data === "string" ? data : null };
}

export async function rotateShortcutToken(
  supabase: SupabaseClient
): Promise<{ token: string | null; error?: string }> {
  const { data, error } = await supabase.rpc("rotate_shortcut_token");
  if (error) return { token: null, error: error.message };
  return { token: typeof data === "string" ? data : null };
}
