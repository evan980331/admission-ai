import { NextResponse } from "next/server";
import { runQuery } from "@/lib/db";

/**
 * GET /api/data-sources
 * Read-only data source registry and verification status.
 * Query: ?year=...&sourceType=...
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const yearRaw = searchParams.get("year");
  const sourceType = (searchParams.get("sourceType") ?? "").trim();

  let sql = `
    SELECT source_name, source_type, source_url, license_note,
           retrieved_at, parser_version, data_version, created_at
    FROM data_sources
    WHERE 1 = 1
  `;
  const params: unknown[] = [];
  if (yearRaw) {
    const year = Number(yearRaw);
    if (!Number.isInteger(year) || year < 100 || year > 200) {
      return NextResponse.json(
        { ok: false, error: "year must be an integer between 100 and 200" },
        { status: 400 },
      );
    }
    params.push(year);
    sql += ` AND EXISTS (SELECT 1 FROM department_admissions a WHERE a.source_id = data_sources.id AND a.year = $${params.length})`;
  }
  if (sourceType) {
    params.push(sourceType);
    sql += ` AND source_type = $${params.length}`;
  }
  sql += ` ORDER BY source_name`;

  try {
    const { rows } = await runQuery(sql, params);
    return NextResponse.json({ ok: true, data: rows, meta: { count: rows.length } });
  } catch (err) {
    return NextResponse.json({ ok: false, error: "database_unavailable" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
