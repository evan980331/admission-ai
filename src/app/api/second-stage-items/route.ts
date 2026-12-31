import { NextResponse } from "next/server";
import { runQuery } from "@/lib/db";
import { DEPT_NAME_JOIN_ADMISSION, deptNameSelect } from "@/lib/department-name";

/**
 * GET /api/second-stage-items
 * Read-only second-stage (interview/portfolio) items.
 * Query: ?admissionId=...&year=...&departmentCode=...
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const admissionId = (searchParams.get("admissionId") ?? "").trim();
  const yearRaw = searchParams.get("year");
  const departmentCode = (searchParams.get("departmentCode") ?? "").trim();

  let sql = `
    SELECT ssi.id, ssi.position, ssi.name, ssi.requirement, ssi.weight,
           ssi.item_type, ssi.description, ssi.source_text,
           a.year, ap.program_type,
           s.school_code, d.department_code, ${deptNameSelect()}
    FROM second_stage_items ssi
    JOIN department_admissions a ON a.id = ssi.admission_id
    JOIN departments d ON d.id = a.department_id
    JOIN schools s ON s.id = d.school_id
    JOIN admission_programs ap ON ap.id = a.program_id
    ${DEPT_NAME_JOIN_ADMISSION}
    WHERE 1 = 1
  `;
  const params: unknown[] = [];
  if (admissionId) {
    params.push(admissionId);
    sql += ` AND ssi.admission_id = $${params.length}`;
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
  if (departmentCode) {
    params.push(departmentCode);
    sql += ` AND d.department_code = $${params.length}`;
  }
  sql += ` ORDER BY s.school_code, d.department_code, a.year, ssi.position`;

  try {
    const { rows } = await runQuery(sql, params);
    return NextResponse.json({
      ok: true,
      data: rows,
      meta: { count: rows.length },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: "database_unavailable" },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
