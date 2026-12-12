export interface SqlQueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number | null;
}

export interface SqlClient {
  query: <T = Record<string, unknown>>(
    text: string,
    params?: unknown[]
  ) => Promise<SqlQueryResult<T>>;
}

export interface MergeGamePreview {
  sourceGame: { id: string; name: string };
  targetGame: { id: string; name: string };
  movableEntries: number;
  collidingEntries: number;
  trackedUsers: number;
  skippedDays: number;
}

export interface MergeGameResult {
  sourceGame: { id: string; name: string };
  targetGame: { id: string; name: string };
  movedEntries: number;
  resolvedCollisions: number;
  migratedTrackers: number;
  migratedSkips: number;
}

export class MergeValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "MergeValidationError";
    this.status = status;
  }
}

interface GameLockRow {
  id: string;
  name: string;
  is_system: boolean;
}

function validateIds(sourceGameId: string, targetGameId: string) {
  const src = sourceGameId.trim();
  const tgt = targetGameId.trim();
  if (!src || !tgt) {
    throw new MergeValidationError(
      "Both sourceGameId and targetGameId are required.",
      400
    );
  }
  if (src === tgt) {
    throw new MergeValidationError(
      "Source and target games must be different.",
      400
    );
  }
  return { src, tgt };
}

function validateGameRows(
  rows: GameLockRow[],
  src: string,
  tgt: string
): { source: GameLockRow; target: GameLockRow } {
  const source = rows.find((r) => r.id === src);
  const target = rows.find((r) => r.id === tgt);

  if (!source) {
    throw new MergeValidationError(
      `Source custom game "${src}" was not found.`,
      404
    );
  }
  if (source.is_system) {
    throw new MergeValidationError(
      `Source game "${source.name}" is a global catalog game. Only custom games can be merged.`,
      400
    );
  }
  if (!target) {
    throw new MergeValidationError(
      `Target global game "${tgt}" was not found.`,
      404
    );
  }
  if (!target.is_system) {
    throw new MergeValidationError(
      `Target game "${target.name}" must be a global catalog game.`,
      400
    );
  }
  return { source, target };
}

export async function previewMergeCustomGame(
  client: SqlClient,
  sourceGameId: string,
  targetGameId: string
): Promise<MergeGamePreview> {
  const { src, tgt } = validateIds(sourceGameId, targetGameId);

  const gamesRes = await client.query<GameLockRow>(
    "select id, name, is_system from public.games where id = any($1)",
    [[src, tgt]]
  );
  const { source, target } = validateGameRows(gamesRes.rows, src, tgt);

  const countsRes = await client.query<{
    total_entries: string;
    colliding_entries: string;
    tracked_users: string;
    skipped_days: string;
  }>(
    `
    select
      (select count(*) from public.daily_entries where game_id = $1)::text as total_entries,
      (
        select count(*)
        from public.daily_entries s
        where s.game_id = $1
          and exists (
            select 1 from public.daily_entries t
            where t.user_id = s.user_id
              and t.game_id = $2
              and t.play_date = s.play_date
          )
      )::text as colliding_entries,
      (select count(*) from public.user_games where game_id = $1)::text as tracked_users,
      (select count(*) from public.skipped_games where game_id = $1)::text as skipped_days
    `,
    [src, tgt]
  );

  const c = countsRes.rows[0];
  const totalEntries = Number(c?.total_entries ?? 0);
  const collidingEntries = Number(c?.colliding_entries ?? 0);

  return {
    sourceGame: { id: source.id, name: source.name },
    targetGame: { id: target.id, name: target.name },
    movableEntries: Math.max(0, totalEntries - collidingEntries),
    collidingEntries,
    trackedUsers: Number(c?.tracked_users ?? 0),
    skippedDays: Number(c?.skipped_days ?? 0),
  };
}

/**
 * Atomically merges a user-created custom game into an existing global catalog game:
 * 1. Moves all non-colliding `daily_entries` to `targetGameId` (preserving IDs, timestamps, scores, grids).
 * 2. On same-day `(user_id, play_date)` collisions, backfills any missing fields on the target entry
 *    from the source entry before removing the duplicate row.
 * 3. Migrates `user_games` rotation entries (`is_active` OR'd so active trackers stay active).
 * 4. Migrates `skipped_games` days cleanly.
 * 5. Deletes the obsolete custom game row.
 *
 * Runs inside a single Postgres transaction with row-level locks; rolls back completely on any error.
 */
export async function mergeCustomGameIntoGlobal(
  client: SqlClient,
  sourceGameId: string,
  targetGameId: string
): Promise<MergeGameResult> {
  const { src, tgt } = validateIds(sourceGameId, targetGameId);

  await client.query("BEGIN");
  try {
    const gamesRes = await client.query<GameLockRow>(
      "select id, name, is_system from public.games where id = any($1) for update",
      [[src, tgt]]
    );
    const { source, target } = validateGameRows(gamesRes.rows, src, tgt);

    // 1. Move all non-colliding daily_entries directly to targetGameId
    const movedRes = await client.query(
      `
      update public.daily_entries src
      set game_id = $2
      where src.game_id = $1
        and not exists (
          select 1 from public.daily_entries tgt
          where tgt.user_id = src.user_id
            and tgt.game_id = $2
            and tgt.play_date = src.play_date
        )
      `,
      [src, tgt]
    );
    const movedEntries = movedRes.rowCount ?? 0;

    // 2. For any remaining same-day collisions, enrich target row if target lacked score/grid/metadata
    await client.query(
      `
      update public.daily_entries tgt
      set
        puzzle_number = coalesce(tgt.puzzle_number, src.puzzle_number),
        score_value = case when tgt.score_value is null then src.score_value else tgt.score_value end,
        score_max = case when tgt.score_value is null then src.score_max else tgt.score_max end,
        score_display = case when tgt.score_value is null and src.score_value is not null then src.score_display else tgt.score_display end,
        normalized_score = coalesce(tgt.normalized_score, src.normalized_score),
        emoji_grid = coalesce(tgt.emoji_grid, src.emoji_grid),
        raw_text = coalesce(tgt.raw_text, src.raw_text),
        metadata = case when tgt.metadata = '{}'::jsonb then src.metadata else tgt.metadata end
      from public.daily_entries src
      where src.game_id = $1
        and tgt.game_id = $2
        and tgt.user_id = src.user_id
        and tgt.play_date = src.play_date
      `,
      [src, tgt]
    );

    const deletedCollisionsRes = await client.query(
      "delete from public.daily_entries where game_id = $1",
      [src]
    );
    const resolvedCollisions = deletedCollisionsRes.rowCount ?? 0;

    // 3. Migrate user_games rotation rows without losing active status
    const trackersRes = await client.query(
      `
      insert into public.user_games (user_id, game_id, is_active, sort_order)
      select user_id, $2, is_active, sort_order
      from public.user_games
      where game_id = $1
      on conflict (user_id, game_id) do update
        set is_active = (public.user_games.is_active or excluded.is_active)
      `,
      [src, tgt]
    );
    const migratedTrackers = trackersRes.rowCount ?? 0;

    await client.query("delete from public.user_games where game_id = $1", [
      src,
    ]);

    // 4. Migrate skipped_games rows cleanly
    const skipsRes = await client.query(
      `
      insert into public.skipped_games (user_id, game_id, skip_date)
      select user_id, $2, skip_date
      from public.skipped_games
      where game_id = $1
      on conflict (user_id, game_id, skip_date) do nothing
      `,
      [src, tgt]
    );
    const migratedSkips = skipsRes.rowCount ?? 0;

    await client.query("delete from public.skipped_games where game_id = $1", [
      src,
    ]);

    // 5. Remove the now-empty obsolete custom game row
    await client.query(
      "delete from public.games where id = $1 and is_system = false",
      [src]
    );

    await client.query("COMMIT");

    return {
      sourceGame: { id: source.id, name: source.name },
      targetGame: { id: target.id, name: target.name },
      movedEntries,
      resolvedCollisions,
      migratedTrackers,
      migratedSkips,
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  }
}
