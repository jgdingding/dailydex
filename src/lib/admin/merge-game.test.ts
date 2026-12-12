import { describe, expect, it } from "vitest";
import {
  MergeValidationError,
  mergeCustomGameIntoGlobal,
  previewMergeCustomGame,
  type SqlClient,
  type SqlQueryResult,
} from "@/lib/admin/merge-game";

interface FakeGame {
  id: string;
  name: string;
  is_system: boolean;
}

interface FakeEntry {
  id: string;
  user_id: string;
  game_id: string;
  play_date: string;
  puzzle_number: string | null;
  score_value: number | null;
  score_max: number | null;
  score_display: string;
  normalized_score: number | null;
  emoji_grid: string | null;
  raw_text: string | null;
  metadata: Record<string, unknown>;
}

interface FakeUserGame {
  user_id: string;
  game_id: string;
  is_active: boolean;
  sort_order: number;
}

interface FakeSkip {
  user_id: string;
  game_id: string;
  skip_date: string;
}

interface FakeDbState {
  games: FakeGame[];
  daily_entries: FakeEntry[];
  user_games: FakeUserGame[];
  skipped_games: FakeSkip[];
}

/**
 * Stateful in-memory Postgres test double supporting BEGIN/COMMIT/ROLLBACK
 * and enforcing unique constraints identical to supabase/migrations.
 */
function createFakeSqlClient(
  initial: FakeDbState,
  options?: { failOnSqlMatching?: RegExp }
): { client: SqlClient; db: () => FakeDbState; calls: string[] } {
  let state: FakeDbState = structuredClone(initial);
  let snapshot: FakeDbState | null = null;
  const calls: string[] = [];

  const client: SqlClient = {
    async query<T = Record<string, unknown>>(
      text: string,
      params: unknown[] = []
    ): Promise<SqlQueryResult<T>> {
      const normalized = text.replace(/\s+/g, " ").trim().toLowerCase();
      calls.push(normalized);

      if (
        options?.failOnSqlMatching &&
        options.failOnSqlMatching.test(normalized)
      ) {
        throw new Error("Injected mid-transaction DB failure");
      }

      if (normalized === "begin") {
        snapshot = structuredClone(state);
        return { rows: [], rowCount: 0 };
      }
      if (normalized === "commit") {
        snapshot = null;
        return { rows: [], rowCount: 0 };
      }
      if (normalized === "rollback") {
        if (snapshot) {
          state = snapshot;
          snapshot = null;
        }
        return { rows: [], rowCount: 0 };
      }

      // SELECT games by id = any($1)
      if (normalized.startsWith("select id, name, is_system from public.games")) {
        const ids = new Set(params[0] as string[]);
        const rows = state.games.filter((g) => ids.has(g.id));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }

      // Preview counts query
      if (normalized.includes("as colliding_entries")) {
        const [src, tgt] = params as [string, string];
        const srcEntries = state.daily_entries.filter((e) => e.game_id === src);
        const colliding = srcEntries.filter((s) =>
          state.daily_entries.some(
            (t) =>
              t.game_id === tgt &&
              t.user_id === s.user_id &&
              t.play_date === s.play_date
          )
        );
        const tracked = state.user_games.filter((u) => u.game_id === src);
        const skips = state.skipped_games.filter((s) => s.game_id === src);
        return {
          rows: [
            {
              total_entries: String(srcEntries.length),
              colliding_entries: String(colliding.length),
              tracked_users: String(tracked.length),
              skipped_days: String(skips.length),
            },
          ] as unknown as T[],
          rowCount: 1,
        };
      }

      // 1. Move non-colliding daily_entries
      if (
        normalized.startsWith("update public.daily_entries src set game_id = $2")
      ) {
        const [src, tgt] = params as [string, string];
        let count = 0;
        for (const e of state.daily_entries) {
          if (e.game_id !== src) continue;
          const collision = state.daily_entries.some(
            (t) =>
              t.game_id === tgt &&
              t.user_id === e.user_id &&
              t.play_date === e.play_date
          );
          if (!collision) {
            e.game_id = tgt;
            count += 1;
          }
        }
        return { rows: [], rowCount: count };
      }

      // 2. Enrich colliding target daily_entries from source
      if (normalized.startsWith("update public.daily_entries tgt set")) {
        const [src, tgt] = params as [string, string];
        let count = 0;
        for (const s of state.daily_entries.filter((e) => e.game_id === src)) {
          const t = state.daily_entries.find(
            (e) =>
              e.game_id === tgt &&
              e.user_id === s.user_id &&
              e.play_date === s.play_date
          );
          if (!t) continue;
          t.puzzle_number = t.puzzle_number ?? s.puzzle_number;
          if (t.score_value === null && s.score_value !== null) {
            t.score_value = s.score_value;
            t.score_max = s.score_max;
            t.score_display = s.score_display;
          }
          t.normalized_score = t.normalized_score ?? s.normalized_score;
          t.emoji_grid = t.emoji_grid ?? s.emoji_grid;
          t.raw_text = t.raw_text ?? s.raw_text;
          if (Object.keys(t.metadata).length === 0) {
            t.metadata = structuredClone(s.metadata);
          }
          count += 1;
        }
        return { rows: [], rowCount: count };
      }

      // Delete remaining duplicate daily_entries on source
      if (normalized === "delete from public.daily_entries where game_id = $1") {
        const [src] = params as [string];
        const before = state.daily_entries.length;
        state.daily_entries = state.daily_entries.filter(
          (e) => e.game_id !== src
        );
        return { rows: [], rowCount: before - state.daily_entries.length };
      }

      // 3. Upsert user_games into target
      if (normalized.startsWith("insert into public.user_games")) {
        const [src, tgt] = params as [string, string];
        const srcRows = state.user_games.filter((u) => u.game_id === src);
        for (const row of srcRows) {
          const existing = state.user_games.find(
            (u) => u.user_id === row.user_id && u.game_id === tgt
          );
          if (existing) {
            existing.is_active = existing.is_active || row.is_active;
          } else {
            state.user_games.push({
              user_id: row.user_id,
              game_id: tgt,
              is_active: row.is_active,
              sort_order: row.sort_order,
            });
          }
        }
        return { rows: [], rowCount: srcRows.length };
      }

      if (normalized === "delete from public.user_games where game_id = $1") {
        const [src] = params as [string];
        const before = state.user_games.length;
        state.user_games = state.user_games.filter((u) => u.game_id !== src);
        return { rows: [], rowCount: before - state.user_games.length };
      }

      // 4. Upsert skipped_games into target
      if (normalized.startsWith("insert into public.skipped_games")) {
        const [src, tgt] = params as [string, string];
        const srcRows = state.skipped_games.filter((s) => s.game_id === src);
        let inserted = 0;
        for (const row of srcRows) {
          const exists = state.skipped_games.some(
            (s) =>
              s.user_id === row.user_id &&
              s.game_id === tgt &&
              s.skip_date === row.skip_date
          );
          if (!exists) {
            state.skipped_games.push({
              user_id: row.user_id,
              game_id: tgt,
              skip_date: row.skip_date,
            });
            inserted += 1;
          }
        }
        return { rows: [], rowCount: inserted };
      }

      if (normalized === "delete from public.skipped_games where game_id = $1") {
        const [src] = params as [string];
        const before = state.skipped_games.length;
        state.skipped_games = state.skipped_games.filter(
          (s) => s.game_id !== src
        );
        return { rows: [], rowCount: before - state.skipped_games.length };
      }

      // 5. Delete obsolete custom game
      if (
        normalized ===
        "delete from public.games where id = $1 and is_system = false"
      ) {
        const [src] = params as [string];
        const before = state.games.length;
        state.games = state.games.filter(
          (g) => !(g.id === src && !g.is_system)
        );
        return { rows: [], rowCount: before - state.games.length };
      }

      throw new Error(`Unhandled SQL in test double: ${normalized}`);
    },
  };

  return { client, db: () => state, calls };
}

describe("Admin Custom Game -> Global Game Merge", () => {
  const baseState = (): FakeDbState => ({
    games: [
      { id: "pinpoint-sf", name: "Pinpoint SF", is_system: true },
      { id: "maptap", name: "MapTap", is_system: true },
      {
        id: "custom-pinpointsf-u1",
        name: "pinpointsf",
        is_system: false,
      },
      {
        id: "custom-other-u2",
        name: "Other Custom",
        is_system: false,
      },
    ],
    daily_entries: [
      {
        id: "e1",
        user_id: "user-a",
        game_id: "custom-pinpointsf-u1",
        play_date: "2026-12-09",
        puzzle_number: null,
        score_value: 780,
        score_max: 1000,
        score_display: "780 pts",
        normalized_score: 78,
        emoji_grid: "90🌳80🏘️70🌉90📍60🍴",
        raw_text: "www.pinpointsf.com December 9\nFinal Score: 780",
        metadata: { rounds: [90, 80, 70, 90, 60] },
      },
      {
        id: "e2",
        user_id: "user-a",
        game_id: "custom-pinpointsf-u1",
        play_date: "2026-12-10",
        puzzle_number: null,
        score_value: 820,
        score_max: 1000,
        score_display: "820 pts",
        normalized_score: 82,
        emoji_grid: "100🌳100🏘️94🌉96📍20🍴",
        raw_text: "www.pinpointsf.com December 10\nFinal Score: 820",
        metadata: { rounds: [100, 100, 94, 96, 20] },
      },
      // Same-day collision on 2026-12-10 where global entry lacked score & grid
      {
        id: "e-existing-global",
        user_id: "user-a",
        game_id: "pinpoint-sf",
        play_date: "2026-12-10",
        puzzle_number: null,
        score_value: null,
        score_max: null,
        score_display: "Logged",
        normalized_score: null,
        emoji_grid: null,
        raw_text: null,
        metadata: {},
      },
      // Another user's score on 2026-12-10 with no collision
      {
        id: "e3",
        user_id: "user-b",
        game_id: "custom-pinpointsf-u1",
        play_date: "2026-12-10",
        puzzle_number: null,
        score_value: 910,
        score_max: 1000,
        score_display: "910 pts",
        normalized_score: 91,
        emoji_grid: "100🌳95🏘️90🌉95📍75🍴",
        raw_text: "www.pinpointsf.com December 10\nFinal Score: 910",
        metadata: { rounds: [100, 95, 90, 95, 75] },
      },
    ],
    user_games: [
      // user-a had global game inactive, custom game active -> should become active on global
      {
        user_id: "user-a",
        game_id: "pinpoint-sf",
        is_active: false,
        sort_order: 0,
      },
      {
        user_id: "user-a",
        game_id: "custom-pinpointsf-u1",
        is_active: true,
        sort_order: 2,
      },
      // user-b only tracked custom game -> should now track global game
      {
        user_id: "user-b",
        game_id: "custom-pinpointsf-u1",
        is_active: true,
        sort_order: 1,
      },
    ],
    skipped_games: [
      {
        user_id: "user-b",
        game_id: "custom-pinpointsf-u1",
        skip_date: "2026-12-08",
      },
    ],
  });

  it("previews exact movable entries, collisions, trackers, and skips without mutating DB", async () => {
    const initial = baseState();
    const { client, db } = createFakeSqlClient(initial);

    const preview = await previewMergeCustomGame(
      client,
      "custom-pinpointsf-u1",
      "pinpoint-sf"
    );

    expect(preview).toEqual({
      sourceGame: { id: "custom-pinpointsf-u1", name: "pinpointsf" },
      targetGame: { id: "pinpoint-sf", name: "Pinpoint SF" },
      movableEntries: 2,
      collidingEntries: 1,
      trackedUsers: 2,
      skippedDays: 1,
    });
    // Zero mutations during dry-run preview
    expect(db()).toEqual(initial);
  });

  it("migrates all user scores, enriches same-day collisions, transfers trackers/skips, and deletes custom game", async () => {
    const { client, db } = createFakeSqlClient(baseState());

    const result = await mergeCustomGameIntoGlobal(
      client,
      "custom-pinpointsf-u1",
      "pinpoint-sf"
    );

    expect(result).toEqual({
      sourceGame: { id: "custom-pinpointsf-u1", name: "pinpointsf" },
      targetGame: { id: "pinpoint-sf", name: "Pinpoint SF" },
      movedEntries: 2,
      resolvedCollisions: 1,
      migratedTrackers: 2,
      migratedSkips: 1,
    });

    const after = db();
    // Custom game deleted, global game preserved
    expect(after.games.some((g) => g.id === "custom-pinpointsf-u1")).toBe(false);
    expect(after.games.some((g) => g.id === "pinpoint-sf")).toBe(true);

    // Zero orphaned rows referencing old custom game anywhere
    expect(
      after.daily_entries.some((e) => e.game_id === "custom-pinpointsf-u1")
    ).toBe(false);
    expect(
      after.user_games.some((u) => u.game_id === "custom-pinpointsf-u1")
    ).toBe(false);
    expect(
      after.skipped_games.some((s) => s.game_id === "custom-pinpointsf-u1")
    ).toBe(false);

    // All 3 unique (user_id, play_date) scores preserved under pinpoint-sf
    const globalEntries = after.daily_entries.filter(
      (e) => e.game_id === "pinpoint-sf"
    );
    expect(globalEntries).toHaveLength(3);

    // Colliding entry on 2026-12-10 for user-a was enriched with score 820 + emoji grid!
    const userADec10 = globalEntries.find(
      (e) => e.user_id === "user-a" && e.play_date === "2026-12-10"
    );
    expect(userADec10?.score_value).toBe(820);
    expect(userADec10?.score_display).toBe("820 pts");
    expect(userADec10?.emoji_grid).toBe("100🌳100🏘️94🌉96📍20🍴");
    expect(userADec10?.normalized_score).toBe(82);

    // Both user-a and user-b are now actively tracking pinpoint-sf
    expect(
      after.user_games.find(
        (u) => u.user_id === "user-a" && u.game_id === "pinpoint-sf"
      )?.is_active
    ).toBe(true);
    expect(
      after.user_games.find(
        (u) => u.user_id === "user-b" && u.game_id === "pinpoint-sf"
      )?.is_active
    ).toBe(true);

    // Skip transferred cleanly
    expect(after.skipped_games).toContainEqual({
      user_id: "user-b",
      game_id: "pinpoint-sf",
      skip_date: "2026-12-08",
    });
  });

  it("preserves existing target score when both source and target have scores on the same day", async () => {
    const state = baseState();
    const existingTarget = state.daily_entries.find(
      (e) => e.id === "e-existing-global"
    )!;
    existingTarget.score_value = 950;
    existingTarget.score_display = "950 pts";
    existingTarget.normalized_score = 95;

    const { client, db } = createFakeSqlClient(state);
    await mergeCustomGameIntoGlobal(
      client,
      "custom-pinpointsf-u1",
      "pinpoint-sf"
    );

    const preserved = db().daily_entries.find(
      (e) =>
        e.user_id === "user-a" &&
        e.game_id === "pinpoint-sf" &&
        e.play_date === "2026-12-10"
    );
    expect(preserved?.score_value).toBe(950);
    expect(preserved?.score_display).toBe("950 pts");
    // Missing emoji_grid on target is still backfilled from source
    expect(preserved?.emoji_grid).toBe("100🌳100🏘️94🌉96📍20🍴");
  });

  it("rolls back completely on mid-transaction failure so zero user scores are lost", async () => {
    const initial = baseState();
    const { client, db, calls } = createFakeSqlClient(initial, {
      failOnSqlMatching: /insert into public\.user_games/,
    });

    await expect(
      mergeCustomGameIntoGlobal(client, "custom-pinpointsf-u1", "pinpoint-sf")
    ).rejects.toThrow("Injected mid-transaction DB failure");

    expect(calls).toContain("rollback");
    expect(db()).toEqual(initial);
  });

  it("rejects invalid source/target combinations safely", async () => {
    const { client } = createFakeSqlClient(baseState());

    // Cannot merge a global game as source
    await expect(
      mergeCustomGameIntoGlobal(client, "maptap", "pinpoint-sf")
    ).rejects.toThrow(MergeValidationError);

    // Cannot merge into another custom game
    await expect(
      mergeCustomGameIntoGlobal(
        client,
        "custom-pinpointsf-u1",
        "custom-other-u2"
      )
    ).rejects.toThrow(MergeValidationError);

    // Cannot merge a game into itself
    await expect(
      mergeCustomGameIntoGlobal(client, "pinpoint-sf", "pinpoint-sf")
    ).rejects.toThrow(MergeValidationError);

    // Missing source game
    await expect(
      mergeCustomGameIntoGlobal(client, "custom-does-not-exist", "pinpoint-sf")
    ).rejects.toThrow(MergeValidationError);
  });
});
