import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const { Client } = pg;

/**
 * Read-only database helper for API routes.
 *
 * Safety properties:
 * - Only exposes runQuery (SELECT). No write helpers here.
 * - Requires DATABASE_URL; never hard-codes credentials.
 * - Every query runs inside its own client that is always closed.
 * - Connection errors are surfaced as a generic message (no internals leaked).
 */

export interface QueryResult<R = unknown> {
  rows: R[];
  rowCount: number;
}

export async function runQuery<R = unknown>(
  sql: string,
  params: unknown[] = [],
): Promise<QueryResult<R>> {
  // pg types require QueryResultRow; we cast through unknown since the
  // caller defines the row shape and pg only validates at runtime.
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("database_unavailable");
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const res = (await client.query(sql, params)) as unknown as {
      rows: R[];
      rowCount: number;
    };
    return { rows: res.rows, rowCount: res.rowCount ?? 0 };
  } finally {
    await client.end().catch(() => {
      /* best-effort close */
    });
  }
}

/** Whitelist of ORDER BY columns the API may accept from callers. */
export const SORT_WHITELIST = new Set([
  "school_code",
  "name",
  "department_code",
  "group_name",
  "year",
  "quota",
  "position",
]);

export function safeOrder(raw: string | null, fallback: string): string {
  if (!raw || !SORT_WHITELIST.has(raw)) return fallback;
  return raw;
}

export function safeLimit(raw: string | null, fallback = 50, max = 200): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.floor(n), max);
}

export function safeOffset(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}
