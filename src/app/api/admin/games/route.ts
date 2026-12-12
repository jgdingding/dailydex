import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/admin/auth";
import { getServerPgPool } from "@/lib/server/pg";
import { sanitizeHttpUrl } from "@/lib/utils/url";

const VALID_CATEGORIES = new Set([
  "geography",
  "word",
  "trivia",
  "logic",
  "perception",
  "nyt",
  "linkedin",
  "custom",
]);

const VALID_SCORING_KINDS = new Set([
  "points",
  "attempts",
  "guesses",
  "fraction",
  "hints",
  "time",
  "rank",
  "completion",
]);

interface GlobalGamePayload {
  id?: string;
  name?: string;
  shortName?: string;
  variant?: string | null;
  publisher?: string | null;
  category?: string;
  url?: string;
  icon?: string;
  accentColor?: string;
  scoringKind?: string;
  scoreUnit?: string;
  lowerIsBetter?: boolean;
  hasWinLoss?: boolean;
  description?: string;
}

function slugifyId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 48);
}

export async function POST(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const pool = getServerPgPool();
  if (!pool) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 500 }
    );
  }

  try {
    const body = (await request.json()) as GlobalGamePayload;
    const name = (body.name ?? "").trim();
    if (!name) {
      return NextResponse.json(
        { error: "Game name is required." },
        { status: 400 }
      );
    }

    const id = slugifyId(body.id || name);
    if (!id || id.startsWith("custom-")) {
      return NextResponse.json(
        { error: "Global game ID must be a clean slug (not starting with custom-)." },
        { status: 400 }
      );
    }

    const shortName = (body.shortName ?? "").trim() || name.slice(0, 14);
    const category = VALID_CATEGORIES.has(body.category ?? "")
      ? body.category!
      : "trivia";
    const scoringKind = VALID_SCORING_KINDS.has(body.scoringKind ?? "")
      ? body.scoringKind!
      : "points";
    const url = sanitizeHttpUrl(body.url);
    const icon = (body.icon ?? "").trim().slice(0, 4) || "🎮";
    const accentColor =
      /^#[0-9a-f]{6}$/i.test(body.accentColor ?? "")
        ? body.accentColor!
        : "#10b981";
    const scoreUnit = (body.scoreUnit ?? "").trim() || "pts";
    const lowerIsBetter = Boolean(body.lowerIsBetter);
    const hasWinLoss = Boolean(body.hasWinLoss);
    const description = (body.description ?? "").trim();
    const publisher = (body.publisher ?? "").trim() || null;
    const variant = (body.variant ?? "").trim() || null;

    await pool.query(
      `
      insert into public.games (
        id, name, short_name, variant, publisher, category, url, icon,
        accent_color, scoring_kind, score_unit, lower_is_better, has_win_loss,
        supports_paste, description, is_system, created_by
      )
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true,$14,true,null)
      on conflict (id) do update set
        name = excluded.name,
        short_name = excluded.short_name,
        variant = excluded.variant,
        publisher = excluded.publisher,
        category = excluded.category,
        url = excluded.url,
        icon = excluded.icon,
        accent_color = excluded.accent_color,
        scoring_kind = excluded.scoring_kind,
        score_unit = excluded.score_unit,
        lower_is_better = excluded.lower_is_better,
        has_win_loss = excluded.has_win_loss,
        description = excluded.description,
        is_system = true
      `,
      [
        id,
        name,
        shortName,
        variant,
        publisher,
        category,
        url,
        icon,
        accentColor,
        scoringKind,
        scoreUnit,
        lowerIsBetter,
        hasWinLoss,
        description,
      ]
    );

    return NextResponse.json({
      ok: true,
      game: {
        id,
        name,
        shortName,
        variant,
        publisher,
        category,
        url,
        icon,
        accentColor,
        scoringKind,
        scoreUnit,
        lowerIsBetter,
        hasWinLoss,
        supportsPaste: true,
        description,
      },
    });
  } catch (err) {
    console.error("[admin/games POST] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save global game." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const pool = getServerPgPool();
  if (!pool) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 500 }
    );
  }

  try {
    const reqUrl = new URL(request.url);
    const id = reqUrl.searchParams.get("id")?.trim() ?? "";
    if (!id) {
      return NextResponse.json({ error: "Game id is required." }, { status: 400 });
    }

    const res = await pool.query(
      "delete from public.games where id = $1 and is_system = true returning id",
      [id]
    );
    if (res.rowCount === 0) {
      return NextResponse.json(
        { error: "Global game not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("[admin/games DELETE] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete global game." },
      { status: 500 }
    );
  }
}
