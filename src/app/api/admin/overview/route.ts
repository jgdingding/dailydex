import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/admin/auth";
import { getServerPgPool } from "@/lib/server/pg";

export async function GET(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const pool = getServerPgPool();
  if (!pool) {
    return NextResponse.json(
      {
        error:
          "DATABASE_URL is not configured on this server. Add DATABASE_URL in Vercel Environment Variables to power the Admin Dashboard.",
      },
      { status: 500 }
    );
  }

  try {
    const [
      kpisRes,
      topGamesRes,
      customGamesRes,
      usersRes,
      globalGamesRes,
    ] = await Promise.all([
      pool.query<{
        total_users: string;
        total_entries: string;
        active_today: string;
        active_7d: string;
        active_30d: string;
        global_games: string;
        custom_games: string;
      }>(`
        select
          (select count(*) from public.profiles)::text as total_users,
          (select count(*) from public.daily_entries)::text as total_entries,
          (select count(distinct user_id) from public.daily_entries where play_date >= current_date - interval '1 day')::text as active_today,
          (select count(distinct user_id) from public.daily_entries where play_date >= current_date - interval '7 days')::text as active_7d,
          (select count(distinct user_id) from public.daily_entries where play_date >= current_date - interval '30 days')::text as active_30d,
          (select count(*) from public.games where is_system = true)::text as global_games,
          (select count(*) from public.games where is_system = false)::text as custom_games
      `),
      pool.query<{
        id: string;
        name: string;
        icon: string;
        category: string;
        is_system: boolean;
        play_count: string;
        unique_players: string;
        tracked_by: string;
      }>(`
        select
          g.id,
          g.name,
          g.icon,
          g.category,
          g.is_system,
          count(distinct e.id)::text as play_count,
          count(distinct e.user_id)::text as unique_players,
          (select count(*) from public.user_games ug where ug.game_id = g.id and ug.is_active = true)::text as tracked_by
        from public.games g
        left join public.daily_entries e on e.game_id = g.id
        group by g.id
        having count(e.id) > 0
          or exists (select 1 from public.user_games ug where ug.game_id = g.id and ug.is_active = true)
        order by count(distinct e.id) desc, count(distinct e.user_id) desc
        limit 25
      `),
      pool.query<{
        id: string;
        name: string;
        short_name: string;
        category: string;
        url: string;
        icon: string;
        accent_color: string;
        scoring_kind: string;
        score_unit: string;
        lower_is_better: boolean;
        has_win_loss: boolean;
        description: string;
        creator_username: string | null;
        play_count: string;
        created_at: string;
      }>(`
        select
          g.id,
          g.name,
          g.short_name,
          g.category,
          g.url,
          g.icon,
          g.accent_color,
          g.scoring_kind,
          g.score_unit,
          g.lower_is_better,
          g.has_win_loss,
          g.description,
          p.username as creator_username,
          count(e.id)::text as play_count,
          g.created_at
        from public.games g
        left join public.profiles p on p.id = g.created_by
        left join public.daily_entries e on e.game_id = g.id
        where g.is_system = false
        group by g.id, p.username
        order by count(e.id) desc, g.created_at desc
        limit 40
      `),
      pool.query<{
        id: string;
        username: string;
        display_name: string;
        avatar_emoji: string;
        created_at: string;
        entry_count: string;
        tracked_count: string;
        last_play_date: string | null;
      }>(`
        select
          p.id,
          p.username,
          p.display_name,
          p.avatar_emoji,
          p.created_at,
          count(distinct e.id)::text as entry_count,
          (select count(*) from public.user_games ug where ug.user_id = p.id and ug.is_active = true)::text as tracked_count,
          max(e.play_date)::text as last_play_date
        from public.profiles p
        left join public.daily_entries e on e.user_id = p.id
        group by p.id
        order by max(e.play_date) desc nulls last, p.created_at desc
        limit 100
      `),
      pool.query<{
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
        created_at: string;
      }>(`
        select
          id, name, short_name, variant, publisher, category, url, icon,
          accent_color, scoring_kind, score_unit, lower_is_better, has_win_loss,
          supports_paste, description, created_at
        from public.games
        where is_system = true
        order by created_at desc, name asc
      `),
    ]);

    const k = kpisRes.rows[0];
    return NextResponse.json({
      admin: auth.admin,
      kpis: {
        totalUsers: Number(k?.total_users ?? 0),
        totalEntries: Number(k?.total_entries ?? 0),
        activeToday: Number(k?.active_today ?? 0),
        active7d: Number(k?.active_7d ?? 0),
        active30d: Number(k?.active_30d ?? 0),
        globalGames: Number(k?.global_games ?? 0),
        customGames: Number(k?.custom_games ?? 0),
      },
      topGames: topGamesRes.rows.map((r) => ({
        id: r.id,
        name: r.name,
        icon: r.icon,
        category: r.category,
        isSystem: r.is_system,
        playCount: Number(r.play_count),
        uniquePlayers: Number(r.unique_players),
        trackedBy: Number(r.tracked_by),
      })),
      customGames: customGamesRes.rows.map((r) => ({
        id: r.id,
        name: r.name,
        shortName: r.short_name,
        category: r.category,
        url: r.url,
        icon: r.icon,
        accentColor: r.accent_color,
        scoringKind: r.scoring_kind,
        scoreUnit: r.score_unit,
        lowerIsBetter: r.lower_is_better,
        hasWinLoss: r.has_win_loss,
        description: r.description,
        creatorUsername: r.creator_username,
        playCount: Number(r.play_count),
        createdAt: r.created_at,
      })),
      users: usersRes.rows.map((r) => ({
        id: r.id,
        username: r.username,
        displayName: r.display_name,
        avatarEmoji: r.avatar_emoji,
        createdAt: r.created_at,
        entryCount: Number(r.entry_count),
        trackedCount: Number(r.tracked_count),
        lastPlayDate: r.last_play_date,
      })),
      globalGames: globalGamesRes.rows.map((r) => ({
        id: r.id,
        name: r.name,
        shortName: r.short_name,
        variant: r.variant ?? undefined,
        publisher: r.publisher ?? undefined,
        category: r.category,
        url: r.url,
        icon: r.icon,
        accentColor: r.accent_color,
        scoringKind: r.scoring_kind,
        scoreUnit: r.score_unit,
        lowerIsBetter: r.lower_is_better,
        hasWinLoss: r.has_win_loss,
        supportsPaste: r.supports_paste,
        description: r.description,
      })),
    });
  } catch (err) {
    console.error("[admin/overview] DB error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load admin overview." },
      { status: 500 }
    );
  }
}
