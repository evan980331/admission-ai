import { NextResponse } from "next/server";
import { runQuery } from "@/lib/db";
import { DEPT_NAME_JOIN_ADMISSION, deptNameSelect } from "@/lib/department-name";

/**
 * GET /api/screening-rules
 * Read-only screening subject rules for a specified year/program/department.
 * Query: ?year=115&programType=application&departmentCode=...
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const yearRaw = searchParams.get("year");
  const programType = (searchParams.get("programType") ?? "application").trim();
  const departmentCode = (searchParams.get("departmentCode") ?? "").trim();

  const year = Number(yearRaw);
  if (!Number.isInteger(year) || year < 100 || year > 200) {
    return NextResponse.json(
      { ok: false, error: "year must be an integer between 100 and 200" },
      { status: 400 },
    );
  }

  let sql = `
    SELECT a.year, ap.program_type,
           s.school_code, s.name AS school_name,
           d.department_code, ${deptNameSelect()},
           x.position, x.subject, x.requirement, x.multiplier,
           x.score_method, x.status, x.source_text
    FROM screening_subject_rules x
    JOIN department_admissions a ON a.id = x.admission_id
    JOIN departments d ON d.id = a.department_id
    JOIN schools s ON s.id = d.school_id
    JOIN admission_programs ap ON ap.id = a.program_id
    ${DEPT_NAME_JOIN_ADMISSION}
    WHERE a.year = $1 AND ap.program_type = $2
  `;
  const params: unknown[] = [year, programType];
  if (departmentCode) {
    params.push(departmentCode);
    sql += ` AND d.department_code = $${params.length}`;
  }
  sql += ` ORDER BY s.school_code, d.department_code, x.position`;

  try {
    const { rows } = await runQuery<{
      year: number;
      program_type: string;
      school_code: string;
      school_name: string;
      department_code: string;
      department_name: string;
      department_name_source: string;
      department_name_identity_confidence: number | null;
      position: number;
      subject: string;
      requirement: string | null;
      multiplier: number | null;
      score_method: string | null;
      status: string;
      source_text: string;
    }>(sql, params);
    return NextResponse.json({
      ok: true,
      data: rows,
      meta: { count: rows.length, year, programType, departmentCode: departmentCode || null },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: "database_unavailable" },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
