import { NextResponse } from "next/server";
import { runQuery, safeLimit, safeOffset, safeOrder } from "@/lib/db";

/**
 * GET /api/departments
 * Read-only department list with optional school filter and search.
 * Query: ?schoolCode=...&q=...&limit=...&offset=...&orderBy=department_code|name
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const schoolCode = (searchParams.get("schoolCode") ?? "").trim();
  const q = (searchParams.get("q") ?? "").trim();
  const limit = safeLimit(searchParams.get("limit"));
  const offset = safeOffset(searchParams.get("offset"));
  const orderBy = safeOrder(searchParams.get("orderBy"), "department_code");

  let sql = `
    SELECT d.department_code, d.name, d.group_name, d.is_active,
           s.school_code, s.name AS school_name
    FROM departments d
    JOIN schools s ON s.id = d.school_id
  `;
  const params: unknown[] = [];
  const clauses: string[] = [];
  if (schoolCode) {
    params.push(schoolCode);
    clauses.push(`s.school_code = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    clauses.push(
      `d.department_code ILIKE $${params.length} OR d.name ILIKE $${params.length}`,
    );
  }
  if (clauses.length) sql += " WHERE " + clauses.join(" AND ");
  sql += ` ORDER BY ${orderBy} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(limit, offset);

  try {
    const { rows } = await runQuery<{
      department_code: string;
      name: string;
      group_name: string | null;
      is_active: boolean;
      school_code: string;
      school_name: string;
    }>(sql, params);
    return NextResponse.json({
      ok: true,
      data: rows,
      meta: { count: rows.length, limit, offset, orderBy, schoolCode: schoolCode || null, query: q || null },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: "database_unavailable" },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
