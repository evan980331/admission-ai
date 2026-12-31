import { NextResponse } from "next/server";
import { runQuery, safeLimit, safeOffset, safeOrder } from "@/lib/db";
import {
  DEPT_NAME_EXPR, DEPT_NAME_SOURCE_MASTER_FALLBACK, deptNameJoinForYearParam, deptNameSelect,
} from "@/lib/department-name";

/**
 * GET /api/departments
 * Read-only department list with optional school filter and search.
 * Query: ?schoolCode=...&q=...&limit=...&offset=...&orderBy=department_code|name&year=116
 * Without year, `name` is the 115 master name (departments.name) and
 * name_source says so; with year, name is that year's official name from
 * v_department_name_by_year (master fallback labelled per row).
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const schoolCode = (searchParams.get("schoolCode") ?? "").trim();
  const q = (searchParams.get("q") ?? "").trim();
  const limit = safeLimit(searchParams.get("limit"));
  const offset = safeOffset(searchParams.get("offset"));
  const orderBy = safeOrder(searchParams.get("orderBy"), "department_code");
  const yearRaw = searchParams.get("year");
  let year: number | null = null;
  if (yearRaw !== null && yearRaw.trim() !== "") {
    year = Number(yearRaw);
    if (!Number.isInteger(year) || year < 100 || year > 200) {
      return NextResponse.json(
        { ok: false, error: "year must be an integer between 100 and 200" },
        { status: 400 },
      );
    }
  }

  const params: unknown[] = [];
  let nameJoin = "";
  let nameSelect = `d.name, '${DEPT_NAME_SOURCE_MASTER_FALLBACK}' AS name_source`;
  if (year !== null) {
    params.push(year);
    nameJoin = deptNameJoinForYearParam(`$${params.length}`);
    nameSelect = deptNameSelect("name");
  }
  let sql = `
    SELECT d.department_code, ${nameSelect}, d.group_name, d.is_active,
           s.school_code, s.name AS school_name
    FROM departments d
    JOIN schools s ON s.id = d.school_id
    ${nameJoin}
  `;
  const clauses: string[] = [];
  if (schoolCode) {
    params.push(schoolCode);
    clauses.push(`s.school_code = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    const nameExpr = year !== null ? DEPT_NAME_EXPR : "d.name";
    clauses.push(
      `d.department_code ILIKE $${params.length} OR ${nameExpr} ILIKE $${params.length}`,
    );
  }
  if (clauses.length) sql += " WHERE " + clauses.join(" AND ");
  sql += ` ORDER BY ${orderBy} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(limit, offset);

  try {
    const { rows } = await runQuery<{
      department_code: string;
      name: string;
      name_source: string;
      group_name: string | null;
      is_active: boolean;
      school_code: string;
      school_name: string;
    }>(sql, params);
    return NextResponse.json({
      ok: true,
      data: rows,
      meta: { count: rows.length, limit, offset, orderBy, schoolCode: schoolCode || null, query: q || null, year },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: "database_unavailable" },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
