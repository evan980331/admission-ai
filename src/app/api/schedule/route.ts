import { NextResponse } from "next/server";
import { runQuery } from "@/lib/db";
import { DEPT_NAME_JOIN_ADMISSION, deptNameSelect } from "@/lib/department-name";

/**
 * GET /api/schedule
 * Read-only admission schedule/timeline.
 * Query: ?admissionId=...&year=...
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const admissionId = (searchParams.get("admissionId") ?? "").trim();
  const yearRaw = searchParams.get("year");

  let sql = `
    SELECT application_fee, application_fee_source, notification_date,
           notification_source, material_deadline, material_deadline_source,
           second_stage_date, second_stage_date_source, result_date,
           result_date_source, recheck_deadline, recheck_deadline_source,
           a.year, s.school_code, d.department_code, ${deptNameSelect()}
    FROM admission_schedule sc
    JOIN department_admissions a ON a.id = sc.admission_id
    JOIN departments d ON d.id = a.department_id
    JOIN schools s ON s.id = d.school_id
    ${DEPT_NAME_JOIN_ADMISSION}
    WHERE 1 = 1
  `;
  const params: unknown[] = [];
  if (admissionId) {
    params.push(admissionId);
    sql += ` AND sc.admission_id = $${params.length}`;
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
  sql += ` ORDER BY s.school_code, d.department_code, a.year`;

  try {
    const { rows } = await runQuery(sql, params);
    return NextResponse.json({ ok: true, data: rows, meta: { count: rows.length } });
  } catch (err) {
    return NextResponse.json({ ok: false, error: "database_unavailable" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
