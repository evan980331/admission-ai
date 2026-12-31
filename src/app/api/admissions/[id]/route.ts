import { NextResponse } from "next/server";
import { runQuery } from "@/lib/db";
import { DEPT_NAME_JOIN_ADMISSION, deptNameSelect } from "@/lib/department-name";

/**
 * GET /api/admissions/[id]
 * Read-only full admission detail for one admission record.
 * Includes screening subjects, second-stage items, tech screening, special
 * requirements, review requirements, schedule, notices.
 * APCS detail: 116 rows are official 甄選會 APCS 校系一覽表 values
 * (residual lane5, 2026-12-31) and are exposed; 115 rows remain disabled
 * fake headers and are never served (requirements null + detailStatus
 * unavailable). Presence/detail status via v_apcs_requirement_flag.
 */
export async function GET(
  req: Request,
  { params }: { params: { id: string } },
): Promise<Response> {
  const id = (params as { id: string }).id;
  try {
    const admission = await runQuery<{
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
      department_name_source: string;
      department_name_identity_confidence: number | null;
      group_name: string | null;
      source_name: string | null;
      source_type: string | null;
      data_version: string | null;
    }>(
      `SELECT a.id, a.year, ap.program_type, a.quota, a.final_quota,
              a.first_stage_weight, a.second_stage_weight, a.source_url,
              a.quality_status, a.null_reason,
              s.school_code, s.name AS school_name,
              d.department_code, ${deptNameSelect()}, d.group_name,
              ds.source_name, ds.source_type, ds.data_version
       FROM department_admissions a
       JOIN departments d ON d.id = a.department_id
       JOIN schools s ON s.id = d.school_id
       JOIN admission_programs ap ON ap.id = a.program_id
       LEFT JOIN data_sources ds ON ds.id = a.source_id
       ${DEPT_NAME_JOIN_ADMISSION}
       WHERE a.id = $1 AND (a.quality_status = 'READY' OR a.quality_status IS NULL)`,
      [id],
    );
    if (admission.rows.length === 0) {
      return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
    }

    const subjects = await runQuery<{
      position: number;
      subject: string;
      requirement: string | null;
      multiplier: number | null;
      score_method: string | null;
      status: string;
      source_text: string;
    }>(
      `SELECT position, subject, requirement, multiplier, score_method, status, source_text
       FROM screening_subject_rules
       WHERE admission_id = $1 ORDER BY position`,
      [id],
    );
    const secondStage = await runQuery<{
      position: number;
      name: string;
      requirement: string | null;
      weight: string | null;
      item_type: string | null;
      description: string | null;
      source_text: string;
    }>(
      `SELECT position, name, requirement, weight, item_type, description, source_text
       FROM second_stage_items
       WHERE admission_id = $1 ORDER BY position`,
      [id],
    );
    const tech = await runQuery<{
      weight: string | null;
      weight_status: string;
      source_text: string;
    }>(
      `SELECT weight, weight_status, source_text
       FROM tech_screening_groups
       WHERE admission_id = $1`,
      [id],
    );
    // APCS: read requirements only for 116 (official table). 115 rows are
    // disabled fake headers; the year filter is the guard, do not remove.
    const apcsRequirements = await runQuery<{
      position: number;
      subject: string;
      requirement: string | null;
      multiplier: string | null;
      source_text: string | null;
    }>(
      `SELECT x.position, x.subject, x.requirement, x.multiplier, x.source_text
       FROM apcs_requirements x
       JOIN department_admissions a ON a.id = x.admission_id
       WHERE x.admission_id = $1 AND a.year = 116
       ORDER BY x.position`,
      [id],
    );
    const apcsFlag = await runQuery<{
      has_apcs_requirement: boolean;
      flag_basis: string;
      apcs_detail_status: string;
    }>(
      `SELECT has_apcs_requirement, flag_basis, apcs_detail_status
       FROM v_apcs_requirement_flag WHERE admission_id = $1`,
      [id],
    );
    const special = await runQuery<{
      kind: string;
      value: string | null;
      source_text: string | null;
    }>(
      `SELECT kind, value, source_text
       FROM special_requirements
       WHERE admission_id = $1`,
      [id],
    );
    const review = await runQuery<{
      position: number;
      category_code: string | null;
      category_name: string | null;
      required: string;
      minimum_count: number | null;
      maximum_count: number | null;
      description: string | null;
      restriction: string | null;
      source_text: string;
    }>(
      `SELECT position, category_code, category_name, required, minimum_count,
              maximum_count, description, restriction, source_text
       FROM review_requirements
       WHERE admission_id = $1 ORDER BY position`,
      [id],
    );
    const schedule = await runQuery<{
      application_fee: number | null;
      application_fee_source: string | null;
      notification_date: string | null;
      notification_source: string | null;
      material_deadline: string | null;
      material_deadline_source: string | null;
      second_stage_date: string | null;
      second_stage_date_source: string | null;
      result_date: string | null;
      result_date_source: string | null;
      recheck_deadline: string | null;
      recheck_deadline_source: string | null;
    }>(
      `SELECT application_fee, application_fee_source, notification_date,
              notification_source, material_deadline, material_deadline_source,
              second_stage_date, second_stage_date_source, result_date,
              result_date_source, recheck_deadline, recheck_deadline_source
       FROM admission_schedule
       WHERE admission_id = $1`,
      [id],
    );
    const notices = await runQuery<{
      position: number;
      type: string;
      text: string;
      source_text: string;
    }>(
      `SELECT position, type, text, source_text
       FROM admission_notices
       WHERE admission_id = $1 ORDER BY position`,
      [id],
    );

    return NextResponse.json({
      ok: true,
      data: {
        admission: admission.rows[0],
        screeningSubjects: subjects.rows,
        secondStageItems: secondStage.rows,
        techScreening: tech.rows,
        apcsRequirementStatus: {
          hasApcsRequirement: apcsFlag.rows[0]?.has_apcs_requirement ?? false,
          flagBasis: apcsFlag.rows[0]?.flag_basis ?? "none",
          detailStatus: apcsFlag.rows[0]?.apcs_detail_status ?? "unavailable_disabled_fake_table",
          // 116 official rows, or null when detail unavailable (115 fake
          // table / not captured). null = 缺漏，永不補假值；requirement /
          // multiplier 個別 null = 官方「--」未設，不補 0。
          requirements:
            apcsFlag.rows[0]?.apcs_detail_status ===
            "available_official_116_table"
              ? apcsRequirements.rows
              : null,
        },
        specialRequirements: special.rows,
        reviewRequirements: review.rows,
        schedule: schedule.rows[0] ?? null,
        notices: notices.rows,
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
