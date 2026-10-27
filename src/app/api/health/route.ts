import { NextResponse } from "next/server";
import { Client } from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

/**
 * GET /api/health
 * Read-only health check. Verifies DATABASE_URL is configured and the
 * database is reachable. Never exposes credentials or internals.
 */
export async function GET(): Promise<Response> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    return NextResponse.json(
      { ok: false, status: "unconfigured", detail: "DATABASE_URL is not set" },
      { status: 500 },
    );
  }
  const client = new Client({ connectionString: url });
  try {
    await client.connect();
    await client.query("SELECT 1");
    await client.end();
    return NextResponse.json({ ok: true, status: "healthy" });
  } catch (err) {
    try { await client.end(); } catch { /* noop */ }
    return NextResponse.json(
      { ok: false, status: "unhealthy", detail: "database unreachable" },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
