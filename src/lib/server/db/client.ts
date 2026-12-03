import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { AppError } from "../../errors";
import * as schema from "./schema";

/**
 * PostgreSQL connection management.
 *
 * A single small pool is created lazily per server instance and reused across
 * requests. Connection strings are read from the environment only.
 */

export type Db = NodePgDatabase<typeof schema>;

interface Handle {
  pool: Pool;
  db: Db;
  url: string;
}

let handle: Handle | null = null;
let connecting: Promise<Handle> | null = null;

function candidateUrls(): string[] {
  const primary = process.env.DATABASE_URL?.trim();
  const fallbacks = (process.env.DATABASE_FALLBACK_URLS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return [primary, ...fallbacks].filter((value): value is string => Boolean(value));
}

function createPool(url: string): Pool {
  const isLocal = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
  const requiresSsl = !isLocal && (/sslmode=require/.test(url) || /\.supabase\.co|\.pooler\.supabase\.com/.test(url));
  const max = Number(process.env.DATABASE_POOL_MAX);
  return new Pool({
    connectionString: url,
    max: Number.isFinite(max) && max > 0 ? max : 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: Number(process.env.DATABASE_CONNECT_TIMEOUT_MS) || 6_000,
    allowExitOnIdle: true,
    ssl: requiresSsl ? { rejectUnauthorized: false } : undefined,
  });
}

async function connect(): Promise<Handle> {
  const urls = candidateUrls();
  if (!urls.length) {
    throw new AppError(
      "database_not_configured",
      "The application database is not configured. Set DATABASE_URL to a PostgreSQL connection string.",
      503,
    );
  }
  let lastError: unknown = null;
  for (const url of urls) {
    const pool = createPool(url);
    try {
      await pool.query("select 1");
      const db = drizzle(pool, { schema });
      const created = { pool, db, url };
      handle = created;
      return created;
    } catch (error) {
      lastError = error;
      await pool.end().catch(() => undefined);
    }
  }
  throw new AppError(
    "database_unavailable",
    "The application could not connect to its database. Please try again shortly.",
    503,
    process.env.NODE_ENV === "production" ? undefined : lastError instanceof Error ? lastError.message : String(lastError),
  );
}

/** Get the shared database handle, connecting on first use. */
export async function getDb(): Promise<Db> {
  if (handle) return handle.db;
  if (!connecting) {
    connecting = connect().finally(() => {
      connecting = null;
    });
  }
  const result = await connecting;
  return result.db;
}

/** For tests and local tooling. */
export function setDbForTesting(db: Db | null): void {
  handle = db ? { pool: null as unknown as Pool, db, url: "test" } : null;
  connecting = null;
}

export function describeConnection(): { configured: boolean; host: string | null } {
  const url = handle?.url ?? candidateUrls()[0] ?? null;
  if (!url) return { configured: false, host: null };
  try {
    return { configured: true, host: new URL(url).host };
  } catch {
    return { configured: true, host: null };
  }
}
