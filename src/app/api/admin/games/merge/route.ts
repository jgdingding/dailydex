import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/admin/auth";
import { getServerPgPool } from "@/lib/server/pg";
import {
  MergeValidationError,
  mergeCustomGameIntoGlobal,
  previewMergeCustomGame,
} from "@/lib/admin/merge-game";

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

  let body: {
    sourceGameId?: string;
    targetGameId?: string;
    preview?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const sourceGameId = body.sourceGameId ?? "";
  const targetGameId = body.targetGameId ?? "";

  const client = await pool.connect();
  try {
    if (body.preview) {
      const preview = await previewMergeCustomGame(
        client,
        sourceGameId,
        targetGameId
      );
      return NextResponse.json({ ok: true, preview });
    }

    const result = await mergeCustomGameIntoGlobal(
      client,
      sourceGameId,
      targetGameId
    );
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    if (err instanceof MergeValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[admin/games/merge] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to merge custom game into global catalog.",
      },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
