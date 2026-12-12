#!/usr/bin/env node
/**
 * Automated Postgres migration runner executed during `npm run build` (Vercel deploys).
 *
 * - Reads DATABASE_URL (or Supabase/Vercel POSTGRES_URL_NON_POOLING / POSTGRES_URL).
 * - Handles unencoded special characters in passwords (@, #, ?, /, %, :, etc.) and
 *   accidental surrounding quotes without failing with `TypeError: Invalid URL`.
 * - When unset (e.g. local dev / offline builds), exits 0 cleanly without blocking builds.
 * - Uses a transaction-scoped Postgres advisory lock (`pg_advisory_xact_lock`) so it works
 *   safely across Supabase Session Pooler (:5432), Transaction Pooler (:6543), and Direct
 *   connections without concurrent deploy races.
 * - Tracks applied files in `dailydex_internal.schema_migrations` (outside `public`,
 *   invisible to Supabase PostgREST API).
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, "..", "supabase", "migrations");
const ADVISORY_LOCK_KEY = 847291042;

/**
 * Parses a Postgres connection string into discrete pg.Client config fields.
 * Tolerates unencoded special characters in passwords (@, #, ?, /, :, %, etc.)
 * that otherwise cause `new URL()` and `pg-connection-string` to throw `TypeError: Invalid URL`.
 */
export function parsePostgresConfig(rawInput) {
  // Strip whitespace and accidental surrounding quotes from env var pastes
  let cleaned = rawInput.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  const schemeMatch = cleaned.match(/^(postgres(?:ql)?):\/\//i);
  if (!schemeMatch) {
    throw new Error(
      "DATABASE_URL must be a Postgres connection URI starting with postgresql:// (found a different format — make sure you copied the Postgres Connection String from Supabase -> Connect, not the https:// Project URL)."
    );
  }

  const rest = cleaned.slice(schemeMatch[0].length);

  // Separate optional query string from the host/path part, being careful not to
  // split on '?' inside the password (the host portion starts after the LAST '@').
  // First locate the last '@' that precedes the host:port/db segment.
  const atIndex = rest.lastIndexOf("@");
  if (atIndex === -1) {
    throw new Error(
      "DATABASE_URL is missing credentials or host (expected postgresql://user:password@host:port/database)."
    );
  }

  const authPart = rest.slice(0, atIndex);
  const hostPathQuery = rest.slice(atIndex + 1);

  const colonIndex = authPart.indexOf(":");
  if (colonIndex === -1) {
    throw new Error(
      "DATABASE_URL is missing a password (expected postgresql://user:password@host:port/database)."
    );
  }

  const rawUser = authPart.slice(0, colonIndex);
  const rawPassword = authPart.slice(colonIndex + 1);

  if (rawPassword === "[YOUR-PASSWORD]") {
    throw new Error(
      "DATABASE_URL still contains the literal placeholder [YOUR-PASSWORD]. Replace it with your actual Supabase database password."
    );
  }

  // Decode only if already validly percent-encoded; otherwise keep raw password verbatim
  const safeDecode = (val) => {
    try {
      return decodeURIComponent(val);
    } catch {
      return val;
    }
  };

  const user = safeDecode(rawUser);
  const password = safeDecode(rawPassword);

  // Parse host[:port][/database][?query] using standard URL on the sanitized host segment
  let hostUrl;
  try {
    hostUrl = new URL(`postgresql://${hostPathQuery}`);
  } catch {
    throw new Error(
      "DATABASE_URL has an invalid host/port/database segment. Make sure there are no spaces or stray characters after '@'."
    );
  }

  const host = hostUrl.hostname;
  if (!host) {
    throw new Error("DATABASE_URL is missing a hostname.");
  }

  const port = hostUrl.port ? Number(hostUrl.port) : 5432;
  const database = hostUrl.pathname.replace(/^\//, "") || "postgres";

  const isLocal =
    host === "localhost" || host === "127.0.0.1" || host === "::1";

  return {
    host,
    port,
    database,
    user,
    password,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 15_000,
  };
}

async function main() {
  const rawConnectionString =
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL_NON_POOLING?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    "";

  if (!rawConnectionString) {
    console.log(
      "[migrate] DATABASE_URL not set — skipping automatic database migrations."
    );
    return;
  }

  let entries;
  try {
    entries = await fs.readdir(MIGRATIONS_DIR);
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
      console.log("[migrate] No supabase/migrations directory found — skipping.");
      return;
    }
    throw err;
  }

  const sqlFiles = entries
    .filter((f) => f.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  if (sqlFiles.length === 0) {
    console.log("[migrate] No .sql migration files found.");
    return;
  }

  const config = parsePostgresConfig(rawConnectionString);
  console.log(`[migrate] Connecting to ${config.host}:${config.port}/${config.database}...`);

  const client = new Client(config);
  await client.connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [ADVISORY_LOCK_KEY]);

    await client.query(`
      CREATE SCHEMA IF NOT EXISTS dailydex_internal;
      CREATE TABLE IF NOT EXISTS dailydex_internal.schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const appliedRes = await client.query(
      "SELECT name FROM dailydex_internal.schema_migrations"
    );
    const appliedSet = new Set(appliedRes.rows.map((r) => r.name));

    let appliedCount = 0;

    for (const file of sqlFiles) {
      if (appliedSet.has(file)) {
        continue;
      }

      const fullPath = path.join(MIGRATIONS_DIR, file);
      const sql = await fs.readFile(fullPath, "utf8");
      console.log(`[migrate] Applying ${file}...`);
      await client.query(sql);
      await client.query(
        "INSERT INTO dailydex_internal.schema_migrations (name) VALUES ($1)",
        [file]
      );
      appliedCount += 1;
      console.log(`[migrate] Applied ${file}`);
    }

    await client.query("COMMIT");

    if (appliedCount === 0) {
      console.log(
        `[migrate] Database is up to date (${sqlFiles.length} migration${sqlFiles.length === 1 ? "" : "s"} already applied).`
      );
    } else {
      console.log(
        `[migrate] Successfully applied ${appliedCount} new migration${appliedCount === 1 ? "" : "s"}.`
      );
    }
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    await client.end().catch(() => {});
  }
}

// Only auto-run when executed directly as a CLI script (allows unit testing parsePostgresConfig)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  main().catch((err) => {
    console.error("[migrate] Fatal migration error:", err.message || err);
    process.exit(1);
  });
}
