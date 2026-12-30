/**
 * P0-A FIXED VERSION of src/app/api/admissions/route.ts (origin/main 2c8fce8).
 * Do not edit the old working tree; apply this file over the repo path.
 *
 * Bug: `AND (a.quality_status = 'READY' OR a.quality_status IS NULL)` leaked
 * ungraded rows into the public API. quality NULL is the norm for 111-114
 * (never graded) and 198 rows in the frozen baseline; NULL means "not
 * assessed", not "ready" (null != pass, same red line as null != 0).
 * Fix: default = READY only. PARTIAL requires explicit ?includePartial=1.
 * QUARANTINE and NULL are never returned. Response meta echoes includePartial.
 */
import { NextResponse } from "next/server";
import { runQuery, safeLimit, safeOffset, safeOrder } from "@/lib/db";

const KNOWN_PROGRAMS = ["application", "stars", "distribution", "tech_application"];

/**
 * GET /api/admissions
 * Read-only admission records for a specified year/program.
 * Query: ?year=115&programType=application&departmentCode=...&schoolCode=...&limit=...&offset=...
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const yearRaw = searchParams.get("year");
  const programType = (searchParams.get("programType") ?? "application").trim();
  const departmentCode = (searchParams.get("departmentCode") ?? "").trim();
  const schoolCode = (searchParams.get("schoolCode") ?? "").trim();
  const search = (searchParams.get("q") ?? "").trim();
  const includePartial = searchParams.get("includePartial") === "1";
  const limit = safeLimit(searchParams.get("limit"));
  const offset = safeOffset(searchParams.get("offset"));
  const orderBy = safeOrder(
    searchParams.get("orderBy"),
    "school_code,department_code",
  );

  const year = Number(yearRaw);
  if (!Number.isInteger(year) || year < 100 || year > 200) {
    return NextResponse.json(
      { ok: false, error: "year must be an integer between 100 and 200" },
      { status: 400 },
    );
  }
  if (!KNOWN_PROGRAMS.includes(programType)) {
    return NextResponse.json(
      { ok: false, error: "programType must be one of " + KNOWN_PROGRAMS.join(",") },
      { status: 400 },
    );
  }
  if (search.length > 100) {
    return NextResponse.json(
      { ok: false, error: "q must be at most 100 characters" },
      { status: 400 },
    );
  }

  let where = `
    WHERE a.year = $1 AND ap.program_type = $2
    AND (a.quality_status = 'READY'${includePartial ? " OR a.quality_status = 'PARTIAL'" : ""})
  `;
  const filterParams: unknown[] = [year, programType];
  if (departmentCode) {
    filterParams.push(departmentCode);
    where += ` AND d.department_code = $${filterParams.length}`;
  }
  if (schoolCode) {
    filterParams.push(schoolCode);
    where += ` AND s.school_code = $${filterParams.length}`;
  }
  if (search) {
    filterParams.push(search);
    where += ` AND (position(lower($${filterParams.length}) in lower(s.name)) > 0
      OR position(lower($${filterParams.length}) in lower(d.name)) > 0
      OR position(lower($${filterParams.length}) in lower(d.department_code)) > 0)`;
  }

  const sql = `
    SELECT a.id, a.year, ap.program_type, a.quota, a.final_quota,
           a.first_stage_weight, a.second_stage_weight, a.source_url,
           a.quality_status, a.null_reason,
           s.school_code, s.name AS school_name,
           d.department_code, d.name AS department_name, d.group_name,
           ds.source_name, ds.source_type, ds.data_version,
           count(*) OVER()::int AS total_count
    FROM department_admissions a
    JOIN departments d ON d.id = a.department_id
    JOIN schools s ON s.id = d.school_id
    JOIN admission_programs ap ON ap.id = a.program_id
    LEFT JOIN data_sources ds ON ds.id = a.source_id
    ${where}
    ORDER BY ${orderBy}
    LIMIT $${filterParams.length + 1} OFFSET $${filterParams.length + 2}
  `;
  const params = [...filterParams, limit, offset];

  try {
    const { rows } = await runQuery<{
      id: string;
      year: number;
      program_type: string;
      quota: number | null;
      final_quota: number | null;
      first_stage_weight: string | null;
      second_stage_weight: string | null;
      source_url: string | null;
      quality_status: string | null;
      null_reason: string | null;
      school_code: string;
      school_name: string;
      department_code: string;
      department_name: string;
      group_name: string | null;
      source_name: string | null;
      source_type: string | null;
      data_version: string | null;
      total_count: number;
    }>(sql, params);
    return NextResponse.json({
      ok: true,
      data: rows,
      meta: {
        count: rows[0]?.total_count ?? 0, totalCount: rows[0]?.total_count ?? 0, limit, offset, orderBy, year, programType,
        departmentCode: departmentCode || null, schoolCode: schoolCode || null, q: search || null, includePartial,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: "database_unavailable" },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
