import { Pool } from "pg";

/**
 * Parses a Postgres connection string into discrete pg config fields.
 * Tolerates unencoded special characters in passwords (@, #, ?, /, %, :, etc.).
 */
function parsePostgresPoolConfig(rawInput: string) {
  let cleaned = rawInput.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  const schemeMatch = cleaned.match(/^(postgres(?:ql)?):\/\//i);
  if (!schemeMatch) {
    throw new Error("DATABASE_URL must start with postgresql://");
  }

  const rest = cleaned.slice(schemeMatch[0].length);
  const atIndex = rest.lastIndexOf("@");
  if (atIndex === -1) {
    throw new Error("DATABASE_URL is missing credentials or host.");
  }

  const authPart = rest.slice(0, atIndex);
  const hostPathQuery = rest.slice(atIndex + 1);
  const colonIndex = authPart.indexOf(":");
  if (colonIndex === -1) {
    throw new Error("DATABASE_URL is missing password.");
  }

  const safeDecode = (val: string) => {
    try {
      return decodeURIComponent(val);
    } catch {
      return val;
    }
  };

  const user = safeDecode(authPart.slice(0, colonIndex));
  const password = safeDecode(authPart.slice(colonIndex + 1));
  const hostUrl = new URL(`postgresql://${hostPathQuery}`);
  const host = hostUrl.hostname;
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
    max: 4,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 10_000,
  };
}

let cachedPool: Pool | null = null;

export function getServerPgPool(): Pool | null {
  const raw =
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL_NON_POOLING?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    "";
  if (!raw) return null;

  if (!cachedPool) {
    cachedPool = new Pool(parsePostgresPoolConfig(raw));
  }
  return cachedPool;
}
