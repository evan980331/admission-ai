import { NextResponse } from "next/server";
import { runQuery } from "@/lib/db";
import { DEPT_NAME_JOIN_ADMISSION, deptNameSelect } from "@/lib/department-name";

/**
 * GET /api/notices
 * Read-only admission notices.
 * Query: ?admissionId=...&year=...
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const admissionId = (searchParams.get("admissionId") ?? "").trim();
  const yearRaw = searchParams.get("year");

  let sql = `
    SELECT an.position, an.type, an.text, an.source_text,
           a.year, s.school_code, d.department_code, ${deptNameSelect()}
    FROM admission_notices an
    JOIN department_admissions a ON a.id = an.admission_id
    JOIN departments d ON d.id = a.department_id
    JOIN schools s ON s.id = d.school_id
    ${DEPT_NAME_JOIN_ADMISSION}
    WHERE 1 = 1
  `;
  const params: unknown[] = [];
  if (admissionId) {
    params.push(admissionId);
    sql += ` AND an.admission_id = $${params.length}`;
  }
  if (yearRaw) {
    const year = Number(yearRaw);
    if (!Number.isInteger(year) || year < 100 || year > 200) {
      return NextResponse.json(
        { ok: false, error: "year must be an integer between 100 and 200" },
        { status: 400 },
      );
    }
    params.push(year);
    sql += ` AND a.year = $${params.length}`;
  }
  sql += ` ORDER BY s.school_code, d.department_code, a.year, an.position`;

  try {
    const { rows } = await runQuery(sql, params);
    return NextResponse.json({ ok: true, data: rows, meta: { count: rows.length } });
  } catch (err) {
    return NextResponse.json({ ok: false, error: "database_unavailable" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
