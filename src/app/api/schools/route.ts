import { NextResponse } from "next/server";
import { runQuery, safeLimit, safeOffset, safeOrder } from "@/lib/db";

/**
 * GET /api/schools
 * Read-only school list with optional search and pagination.
 * Query: ?q=...&limit=...&offset=...&orderBy=school_code|name
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  const limit = safeLimit(searchParams.get("limit"));
  const offset = safeOffset(searchParams.get("offset"));
  const orderBy = safeOrder(searchParams.get("orderBy"), "school_code");

  let sql = `
    SELECT school_code, name, short_name, school_type, location
    FROM schools
  `;
  const params: unknown[] = [];
  if (q) {
    params.push(`%${q}%`);
    sql += ` WHERE school_code ILIKE $${params.length} OR name ILIKE $${params.length} OR short_name ILIKE $${params.length}`;
  }
  sql += ` ORDER BY ${orderBy} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(limit, offset);

  try {
    const { rows, rowCount } = await runQuery<{
      school_code: string;
      name: string;
      short_name: string | null;
      school_type: string | null;
      location: string | null;
    }>(sql, params);
    return NextResponse.json({
      ok: true,
      data: rows,
      meta: { count: rows.length, limit, offset, orderBy, query: q || null },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: "database_unavailable" },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
