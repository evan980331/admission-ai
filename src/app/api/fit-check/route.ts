import pg from "pg";
import dotenv from "dotenv";
import { handleFitCheck, type FitCheckData } from "../../../server/fitcheck/service";
import type { LevelStandards, StandardsTrustInfo } from "../../../domain/eligibility/thresholds";
import { verifiedStandards } from "../../../domain/eligibility/verified-standards";
import { DEPT_NAME_JOIN_ADMISSION, deptNameSelect } from "@/lib/department-name";

dotenv.config({ path: ".env.local" });
dotenv.config();

/**
 * POST /api/fit-check — P1 MVP (read-only).
 * Body: { academicYear, programType, scores, departmentCodes?, interests?, regions?, excludedRegions? }.
 * Returns eligibility (thresholds) + suitability (heuristic) + an explicit
 * null-probability block. SELECTs only: no writes, no training, no
 * accuracy claims.
 */
export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }
  if (!process.env.DATABASE_URL) {
    return Response.json({ error: "DATABASE_URL is not set" }, { status: 500 });
  }
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const data: FitCheckData = {
      admissions: async (academicYear, programType, departmentCodes) => {
        const params: unknown[] = [academicYear, programType];
        let filter = "";
        if (departmentCodes && departmentCodes.length > 0) {
          filter = `AND d.department_code = ANY($${params.length + 1})`;
          params.push(departmentCodes);
        }
        const h = await client.query(
          `SELECT s.school_code, d.department_code, ${deptNameSelect("dept_name")}, a.source_url,
              ds.data_version, g.value AS gender_requirement
            FROM department_admissions a
            JOIN departments d ON d.id = a.department_id
            JOIN schools s ON s.id = d.school_id
            JOIN admission_programs ap ON ap.id = a.program_id
            LEFT JOIN data_sources ds ON ds.id = a.source_id
            LEFT JOIN special_requirements g ON g.admission_id = a.id AND g.kind = 'gender_restriction'
            -- P0-A formal-query isolation: research_only / TEST rows (e.g. TEST-TPU 114)
            -- must never reach user-facing results. Verified 2026-10-16: this
            -- excludes exactly 1 row, 0 official rows affected.
            JOIN data_sources dsf ON dsf.id = a.source_id AND dsf.source_type IN ('official', 'university')
            ${DEPT_NAME_JOIN_ADMISSION}
            WHERE a.year = $1 AND ap.program_type = $2 ${filter}
            ORDER BY s.school_code, d.department_code`,
          params,
        );
        const out = [];
        for (const r of h.rows) {
          const subjects = await client.query(
            `SELECT subject, requirement, multiplier, score_method, status FROM screening_subject_rules x
             JOIN department_admissions a ON a.id = x.admission_id JOIN departments d ON d.id = a.department_id
             WHERE a.year = $1 AND d.department_code = $2 ORDER BY position`,
            [academicYear, r["department_code"]],
          );
          const stage2 = await client.query(
            `SELECT x.name, x.requirement, x.weight FROM second_stage_items x
             JOIN department_admissions a ON a.id = x.admission_id JOIN departments d ON d.id = a.department_id
             WHERE a.year = $1 AND d.department_code = $2 ORDER BY position`,
            [academicYear, r["department_code"]],
          );
          const tech = await client.query(
            `SELECT COUNT(*)::int AS c FROM tech_screening_groups g
             JOIN department_admissions a ON a.id = g.admission_id JOIN departments d ON d.id = a.department_id
             WHERE a.year = $1 AND d.department_code = $2`,
            [academicYear, r["department_code"]],
          );
          // repairA 2026-12-31: apcs_requirements is a disabled fake table
          // (387 header rows, 0 APCS content); presence must come from
          // v_apcs_requirement_flag (116: null_reason token verified against
          // official index names, 63 rows; 115: host presence, 63 depts;
          // department-name APCS as safe-direction fallback). Requires
          // sql/repairA.sql applied before deploying this route.
          const apcs = await client.query(
            `SELECT has_apcs_requirement AS flag FROM v_apcs_requirement_flag
             WHERE academic_year = $1 AND department_code = $2`,
            [academicYear, r["department_code"]],
          );
          out.push({
            academicYear,
            schoolCode: r["school_code"] as string,
            departmentCode: r["department_code"] as string,
            departmentName: (r["dept_name"] as string) ?? null,
            departmentNameSource: (r["dept_name_source"] as string) ?? null,
            sourceUrl: (r["source_url"] as string) ?? null,
            dataVersion: (r["data_version"] as string) ?? null,
            subjects: subjects.rows.map((s) => ({
              subject: s["subject"] as string,
              requirement: (s["requirement"] as string) ?? null,
              multiplier: s["multiplier"] === null ? null : Number(s["multiplier"]),
              scoreMethod: (s["score_method"] as string) ?? null,
              status: s["status"] as "active" | "not_applicable" | "unknown",
            })),
            secondStage: stage2.rows.map((s) => ({
              name: s["name"] as string,
              requirement: (s["requirement"] as string) ?? null,
              weight: (s["weight"] as string) ?? null,
            })),
            genderRequirement: (r["gender_requirement"] as string) ?? null,
            hasTechScreening: Number(tech.rows[0]?.["c"] ?? 0) > 0,
            hasApcsRequirement: apcs.rows[0]?.["flag"] === true,
          });
        }
        return out;
      },
      standards: async (academicYear) => {
        // P0-E: operator-verified tables take precedence for covered years;
        // DB score_statistics (TEST/unverifiable) is never consulted for them.
        const verified = verifiedStandards(academicYear);
        if (verified) return verified.levels;
        const res = await client.query(
          `SELECT subject, top_standard, high_standard, average_standard, low_standard, bottom_standard
           FROM score_statistics WHERE year = $1`,
          [academicYear],
        );
        const rows = res.rows;
        const toInt = (v: unknown): number | null => {
          if (v === null || v === undefined) return null;
          const n = Number(String(v).trim());
          return Number.isInteger(n) ? n : null;
        };
        const map: Record<string, LevelStandards | null> = {};
        for (const r of rows) {
          map[r["subject"] as string] = {
            top: toInt(r["top_standard"]), high: toInt(r["high_standard"]), average: toInt(r["average_standard"]),
            low: toInt(r["low_standard"]), bottom: toInt(r["bottom_standard"]),
          };
        }
        return map;
      },
      // P0-A: score_statistics has NO provenance columns and its 30 rows
      // match TEST seed values. P0-E: operator-verified years bypass the DB
      // table entirely; all other years stay unverified (flips only when the
      // provenance schema lands AND rows carry verified sources).
      standardsTrust: async (academicYear): Promise<StandardsTrustInfo> => {
        const verified = verifiedStandards(academicYear);
        if (verified) return verified.trust;
        const res = await client.query(
          `SELECT COUNT(*)::int AS c FROM score_statistics WHERE year = $1`,
          [academicYear],
        );
        if ((res.rows[0]?.["c"] ?? 0) === 0) {
          return { status: "missing", detail: "no score_statistics rows for this year" };
        }
        return {
          status: "unverified",
          detail: "score_statistics has no source columns; current rows match TEST seed values, never official-verified",
        };
      },
    };
    const res = await handleFitCheck(body as never, data);
    return Response.json(res);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = /must be|unknown|not set/i.test(message) ? 400 : 500;
    return Response.json({ error: message.slice(0, 300) }, { status });
  } finally {
    await client.end();
  }
}
