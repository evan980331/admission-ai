import { NextResponse } from "next/server";
import { runQuery } from "@/lib/db";

/**
 * GET /api/apcs-requirements?admissionId=...
 * 116 rows are official 甄選會「116 APCS 校系一覽表」values (63 depts x
 * 程式識讀/程式實作, residual lane5 2026-12-31) and are served.
 * 115 rows in apcs_requirements are mis-ingested 分則 table headers
 * (387 rows, zero APCS content, repairA) and must never be served:
 * the year = 116 filter is the guard. For non-116 / no-detail cases
 * this returns 410 with dataStatus unavailable, never fake rows.
 * requirement/multiplier null = official "--" not set, never 0.
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const admissionId = (searchParams.get("admissionId") ?? "").trim();
  if (!admissionId) {
    return NextResponse.json(
      { ok: false, error: "admissionId is required" },
      { status: 400 },
    );
  }
  try {
    const flag = await runQuery<{
      academic_year: number;
      has_apcs_requirement: boolean;
      apcs_detail_status: string;
    }>(
      `SELECT academic_year, has_apcs_requirement, apcs_detail_status
       FROM v_apcs_requirement_flag WHERE admission_id = $1`,
      [admissionId],
    );
    if (flag.rows.length === 0) {
      return NextResponse.json(
        { ok: false, error: "not_found" },
        { status: 404 },
      );
    }
    const { academic_year, has_apcs_requirement, apcs_detail_status } =
      flag.rows[0];
    if (apcs_detail_status !== "available_official_116_table") {
      return NextResponse.json(
        {
          ok: false,
          error: "apcs_requirements_unavailable",
          detail: has_apcs_requirement
            ? "本校系含 APCS 篩選規則，但級分門檻明細未取得（115 資料為誤灌表頭已下架）；不以假資料呈現，請以官方簡章為準。"
            : "本校系無 APCS 篩選要求明細。",
          data: [],
          meta: {
            count: 0,
            academicYear: academic_year,
            hasApcsRequirement: has_apcs_requirement,
            dataStatus: apcs_detail_status,
          },
        },
        { status: 410 },
      );
    }
    const { rows } = await runQuery(
      `SELECT x.position, x.subject, x.requirement, x.multiplier, x.note,
              x.source_text
       FROM apcs_requirements x
       JOIN department_admissions a ON a.id = x.admission_id
       WHERE x.admission_id = $1 AND a.year = 116
       ORDER BY x.position`,
      [admissionId],
    );
    return NextResponse.json({
      ok: true,
      data: rows,
      meta: {
        count: rows.length,
        academicYear: academic_year,
        hasApcsRequirement: true,
        dataStatus: apcs_detail_status,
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
