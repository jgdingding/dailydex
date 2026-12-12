#!/usr/bin/env node
/**
 * Automated Postgres migration runner executed during `npm run build` (Vercel deploys).
 *
 * - Reads DATABASE_URL (or Supabase/Vercel POSTGRES_URL_NON_POOLING / POSTGRES_URL).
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

const rawConnectionString =
  process.env.DATABASE_URL?.trim() ||
  process.env.POSTGRES_URL_NON_POOLING?.trim() ||
  process.env.POSTGRES_URL?.trim() ||
  "";

if (!rawConnectionString) {
  console.log(
    "[migrate] DATABASE_URL not set — skipping automatic database migrations."
  );
  process.exit(0);
}

function normalizeConnectionConfig(connStr) {
  try {
    const parsed = new URL(connStr);
    const isLocal =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1";
    // Let our explicit ssl option govern TLS so sslmode query params don't reject pooler certs
    parsed.searchParams.delete("sslmode");
    return {
      connectionString: parsed.toString(),
      ssl: isLocal ? false : { rejectUnauthorized: false },
    };
  } catch {
    return {
      connectionString: connStr,
      ssl: { rejectUnauthorized: false },
    };
  }
}

async function main() {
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

  const config = normalizeConnectionConfig(rawConnectionString);
  const client = new Client({
    ...config,
    connectionTimeoutMillis: 15_000,
  });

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

main().catch((err) => {
  console.error("[migrate] Fatal migration error:", err);
  process.exit(1);
});
