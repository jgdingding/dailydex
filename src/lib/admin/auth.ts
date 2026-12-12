import { createClient } from "@supabase/supabase-js";
import { getServerPgPool } from "@/lib/server/pg";

export interface VerifiedAdmin {
  userId: string;
  email: string | null;
  username: string | null;
}

/**
 * Parses ADMIN_USERS and ADMIN_EMAILS env vars (comma-separated emails or @usernames).
 * Server-only — never exposed to browser JS.
 */
export function getConfiguredAdminSet(): Set<string> {
  const raw = [process.env.ADMIN_USERS ?? "", process.env.ADMIN_EMAILS ?? ""]
    .filter(Boolean)
    .join(",");

  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().replace(/^@/, "").toLowerCase())
      .filter(Boolean)
  );
}

/**
 * Cryptographically verifies the caller's Supabase JWT and checks whether their
 * email OR profiles.username is listed in ADMIN_USERS / ADMIN_EMAILS.
 */
export async function verifyAdminRequest(
  request: Request
): Promise<
  | { ok: true; admin: VerifiedAdmin }
  | { ok: false; status: number; error: string }
> {
  const authHeader = request.headers.get("authorization") ?? "";
  const accessToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!accessToken) {
    return { ok: false, status: 401, error: "Sign in required." };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return { ok: false, status: 500, error: "Supabase is not configured." };
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(accessToken);

  if (error || !user) {
    return { ok: false, status: 401, error: "Invalid or expired session." };
  }

  const email = (user.email ?? "").trim().toLowerCase() || null;
  const derivedUsername =
    email && email.endsWith("@users.dailydex.app")
      ? email.replace(/@users\.dailydex\.app$/, "")
      : null;

  let profileUsername: string | null = derivedUsername;
  const pool = getServerPgPool();
  if (pool) {
    try {
      const res = await pool.query<{ username: string }>(
        "select username from public.profiles where id = $1 limit 1",
        [user.id]
      );
      if (res.rows[0]?.username) {
        profileUsername = res.rows[0].username.toLowerCase();
      }
    } catch {
      // Fallback to derivedUsername / email if DB query fails
    }
  } else {
    // Fallback via authenticated Supabase client
    const authed = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });
    const { data: prof } = await authed
      .from("profiles")
      .select("username")
      .eq("id", user.id)
      .maybeSingle();
    if (prof && typeof (prof as { username?: unknown }).username === "string") {
      profileUsername = (prof as { username: string }).username.toLowerCase();
    }
  }

  const adminSet = getConfiguredAdminSet();
  if (adminSet.size === 0) {
    return {
      ok: false,
      status: 403,
      error:
        "No admins configured yet. Set ADMIN_USERS (or ADMIN_EMAILS) in your Vercel environment variables.",
    };
  }

  const isMatch =
    (email !== null && adminSet.has(email)) ||
    (profileUsername !== null && adminSet.has(profileUsername)) ||
    (derivedUsername !== null && adminSet.has(derivedUsername));

  if (!isMatch) {
    return { ok: false, status: 403, error: "Admin access required." };
  }

  return {
    ok: true,
    admin: {
      userId: user.id,
      email,
      username: profileUsername,
    },
  };
}
