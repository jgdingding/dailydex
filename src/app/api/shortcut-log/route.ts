import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { BUILT_IN_GAMES } from "@/lib/games/catalog";
import { parseGameShareText } from "@/lib/parsers";
import { classifyIncomingShare } from "@/lib/share/classify";
import { fetchGameMetadataSafely } from "@/lib/import/fetch-safe";
import { getServerPgPool } from "@/lib/server/pg";
import { isValidDateKey } from "@/lib/utils/date";
import { sanitizeHttpUrl, urlsMatchSameGame } from "@/lib/utils/url";
import type { GameDefinition } from "@/types/dailydex";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const MAX_BODY_CHARS = 25_000;

const hits = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  if (hits.size > 1000) {
    for (const [k, v] of hits.entries()) {
      if (now > v.resetAt) hits.delete(k);
    }
  }
  const existing = hits.get(key);
  if (!existing || now > existing.resetAt) {
    hits.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) return false;
  existing.count += 1;
  return true;
}

function getDateForTimeZone(tz: string | null): { dateKey: string; refDate: Date } {
  const now = new Date();
  if (tz) {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(now);
      const y = Number(parts.find((p) => p.type === "year")?.value);
      const m = Number(parts.find((p) => p.type === "month")?.value);
      const d = Number(parts.find((p) => p.type === "day")?.value);
      if (y && m && d) {
        const key = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        return { dateKey: key, refDate: new Date(y, m - 1, d) };
      }
    } catch {
      // Invalid timeZone string — fall back to UTC
    }
  }
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const d = now.getUTCDate();
  return {
    dateKey: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    refDate: new Date(y, m - 1, d),
  };
}

function makeCustomGameId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 28);
  return `custom-${slug || "game"}-${Date.now().toString(36)}`;
}

function formatResponse(
  plain: boolean,
  status: number,
  payload: {
    ok: boolean;
    message: string;
    gameId?: string;
    gameName?: string;
    scoreDisplay?: string;
    date?: string;
  }
) {
  if (plain) {
    // Plain text mode makes Apple Shortcuts Show Notification effortless (no JSON parsing needed)
    return new NextResponse(payload.message, {
      status,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return NextResponse.json(payload, { status });
}

export async function POST(request: Request) {
  const reqUrl = new URL(request.url);
  const plain =
    reqUrl.searchParams.get("plain") === "1" ||
    reqUrl.searchParams.get("format") === "text";
  const tz = reqUrl.searchParams.get("tz");

  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!checkRateLimit(clientIp)) {
    return formatResponse(plain, 429, {
      ok: false,
      message: "⚠️ Too many shortcut requests — wait a minute and try again.",
    });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return formatResponse(plain, 500, {
      ok: false,
      message: "⚠️ Cloud sync is not configured on this server.",
    });
  }

  // Parse request body (supports both JSON and raw text/plain from Apple Shortcuts)
  let rawText = "";
  let rawUrl = "";
  let rawTitle = "";
  let bodyToken = "";
  let explicitDate = "";

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  const bodyStr = (await request.text()).slice(0, MAX_BODY_CHARS);

  if (contentType.includes("application/json")) {
    try {
      const parsedBody = JSON.parse(bodyStr) as {
        text?: string;
        url?: string;
        title?: string;
        token?: string;
        date?: string;
      };
      rawText = typeof parsedBody.text === "string" ? parsedBody.text : "";
      rawUrl = typeof parsedBody.url === "string" ? parsedBody.url : "";
      rawTitle = typeof parsedBody.title === "string" ? parsedBody.title : "";
      bodyToken = typeof parsedBody.token === "string" ? parsedBody.token : "";
      explicitDate = typeof parsedBody.date === "string" ? parsedBody.date : "";
    } catch {
      rawText = bodyStr;
    }
  } else {
    rawText = bodyStr;
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const token = (
    bearerToken ||
    request.headers.get("x-dailydex-token") ||
    reqUrl.searchParams.get("token") ||
    bodyToken
  ).trim();

  if (!token) {
    return formatResponse(plain, 401, {
      ok: false,
      message: "⚠️ Missing Dailydex shortcut token. Copy your URL from /me.",
    });
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Validate token & fetch user's existing custom games in one RPC call
  const { data: lookupData, error: lookupErr } = await supabase.rpc(
    "shortcut_get_user_custom_games",
    { p_token: token }
  );

  if (lookupErr) {
    return formatResponse(plain, 500, {
      ok: false,
      message: `⚠️ Sync error: ${lookupErr.message}`,
    });
  }

  const lookup = lookupData as {
    ok?: boolean;
    error?: string;
    games?: GameDefinition[];
  } | null;

  if (!lookup?.ok) {
    return formatResponse(plain, 401, {
      ok: false,
      message:
        "⚠️ Invalid or revoked shortcut token. Copy a fresh URL from /me.",
    });
  }

  const userCustomGames: GameDefinition[] = Array.isArray(lookup.games)
    ? lookup.games
    : [];

  // Also include any dynamic global games added via /admin so shortcuts match them immediately
  let mergedGlobalGames: GameDefinition[] = BUILT_IN_GAMES;
  const pool = getServerPgPool();
  if (pool) {
    try {
      const sysRes = await pool.query<{
        id: string;
        name: string;
        short_name: string;
        variant: string | null;
        publisher: string | null;
        category: GameDefinition["category"];
        url: string;
        icon: string;
        accent_color: string;
        scoring_kind: GameDefinition["scoringKind"];
        score_unit: string;
        lower_is_better: boolean;
        has_win_loss: boolean;
        supports_paste: boolean;
        description: string;
      }>("select * from public.games where is_system = true");
      if (sysRes.rows.length > 0) {
        const builtInIds = new Set(BUILT_IN_GAMES.map((g) => g.id));
        const extra = sysRes.rows
          .filter((r) => !builtInIds.has(r.id))
          .map((r) => ({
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
            isCustom: false,
          }));
        if (extra.length > 0) {
          mergedGlobalGames = [...BUILT_IN_GAMES, ...extra];
        }
      }
    } catch {
      // Non-fatal: fall back to static BUILT_IN_GAMES
    }
  }

  const allGames: GameDefinition[] = [...mergedGlobalGames, ...userCustomGames];
  const gamesById: Record<string, GameDefinition> = Object.fromEntries(
    allGames.map((g) => [g.id, g])
  );

  const classified = classifyIncomingShare({
    title: rawTitle || null,
    text: rawText || null,
    url: rawUrl || null,
  });

  if (classified.kind === "empty") {
    return formatResponse(plain, 400, {
      ok: false,
      message: "⚠️ Nothing was shared to Dailydex.",
    });
  }

  // Case A: Shared a game link (e.g. Listdle page) -> scrape & add/track in rotation
  if (classified.kind === "game-link") {
    const scraped = await fetchGameMetadataSafely(classified.url);
    if (!scraped.ok) {
      return formatResponse(plain, scraped.status, {
        ok: false,
        message: `⚠️ ${scraped.error}`,
      });
    }

    const meta = scraped.game;
    const existing = allGames.find(
      (g) =>
        g.name.trim().toLowerCase() === meta.name.trim().toLowerCase() ||
        urlsMatchSameGame(g.url, meta.url)
    );

    const gameId = existing ? existing.id : makeCustomGameId(meta.name);
    const newGamePayload = existing
      ? null
      : {
          name: meta.name.trim() || "Daily Game",
          shortName: (meta.name.trim() || "Daily Game").slice(0, 14),
          publisher: meta.publisher ?? null,
          category: meta.category,
          url: sanitizeHttpUrl(meta.url),
          icon: meta.icon,
          accentColor: meta.accentColor,
          scoringKind: meta.scoringKind,
          scoreUnit: meta.scoreUnit,
          lowerIsBetter: meta.lowerIsBetter,
          hasWinLoss: meta.hasWinLoss,
          supportsPaste: true,
          description: meta.description,
        };

    const { data: saveData, error: saveErr } = await supabase.rpc(
      "shortcut_log_entry",
      {
        p_token: token,
        p_game_id: gameId,
        p_new_game: newGamePayload,
        p_entry: null,
      }
    );

    const saveRes = saveData as { ok?: boolean; error?: string } | null;
    if (saveErr || !saveRes?.ok) {
      return formatResponse(plain, 500, {
        ok: false,
        message: `⚠️ Could not save game: ${saveErr?.message || saveRes?.error || "Unknown error"}`,
      });
    }

    const finalName = existing ? existing.name : meta.name;
    return formatResponse(plain, 200, {
      ok: true,
      gameId,
      gameName: finalName,
      message: existing
        ? `✅ Enabled ${finalName} in your Dailydex rotation!`
        : `✅ Imported & added ${finalName} to Dailydex!`,
    });
  }

  // Case B: Score Share -> parse & log to user's Supabase account
  const { dateKey: userTodayKey, refDate } = getDateForTimeZone(tz);
  const parsed = parseGameShareText(classified.combinedText, refDate, allGames);

  if (!parsed) {
    return formatResponse(plain, 422, {
      ok: false,
      message:
        "⚠️ Couldn't recognize a game score in that share. Try pasting it inside Dailydex.",
    });
  }

  let gameId = parsed.gameId;
  let gameName = gameId ? gamesById[gameId]?.name ?? "Daily Game" : "Daily Game";
  let newGamePayload: Record<string, unknown> | null = null;

  if (!gameId && parsed.suggestedGame) {
    const sg = parsed.suggestedGame;
    gameId = makeCustomGameId(sg.name);
    gameName = sg.name;
    newGamePayload = {
      name: sg.name,
      shortName: sg.shortName,
      category: sg.category,
      url: sanitizeHttpUrl(sg.url),
      icon: sg.icon,
      accentColor: sg.accentColor,
      scoringKind: sg.scoringKind,
      scoreUnit: sg.scoreUnit,
      lowerIsBetter: sg.lowerIsBetter,
      hasWinLoss: sg.hasWinLoss,
      supportsPaste: true,
      description: sg.description,
    };
  }

  if (!gameId) {
    return formatResponse(plain, 422, {
      ok: false,
      message: "⚠️ Could not determine which game that score belongs to.",
    });
  }

  const targetDate =
    (isValidDateKey(explicitDate) && explicitDate) ||
    (parsed.date && isValidDateKey(parsed.date) ? parsed.date : null) ||
    userTodayKey;

  const { data: saveData, error: saveErr } = await supabase.rpc(
    "shortcut_log_entry",
    {
      p_token: token,
      p_game_id: gameId,
      p_new_game: newGamePayload,
      p_entry: {
        date: targetDate,
        puzzleNumber: parsed.puzzleNumber ?? null,
        outcome: parsed.outcome,
        scoreValue: parsed.scoreValue,
        scoreMax: parsed.scoreMax ?? null,
        scoreDisplay: parsed.scoreDisplay,
        normalizedScore: parsed.normalizedScore,
        emojiGrid: parsed.emojiGrid ?? null,
        rawText: parsed.rawText,
        metadata: parsed.metadata ?? {},
      },
    }
  );

  const saveRes = saveData as { ok?: boolean; error?: string } | null;
  if (saveErr || !saveRes?.ok) {
    return formatResponse(plain, 500, {
      ok: false,
      message: `⚠️ Could not log score: ${saveErr?.message || saveRes?.error || "Unknown error"}`,
    });
  }

  const puzzleSuffix = parsed.puzzleNumber ? ` #${parsed.puzzleNumber}` : "";
  const perfSuffix =
    parsed.normalizedScore !== null ? ` • ${parsed.normalizedScore}/100` : "";
  const dateSuffix =
    targetDate !== userTodayKey ? ` (${targetDate})` : "";
  return formatResponse(plain, 200, {
    ok: true,
    gameId,
    gameName,
    scoreDisplay: parsed.scoreDisplay,
    date: targetDate,
    message: `✅ Logged ${gameName}${puzzleSuffix}: ${parsed.scoreDisplay}${perfSuffix}${dateSuffix}`,
  });
}
