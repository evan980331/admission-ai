/**
 * P11.0 — import verified NCHU 111–114 official records into Neon.
 *
 * Guard rails:
 *  - Only structured XLSX (official university document) is imported. OCR data is
 *    never written to formal admission columns.
 *  - Dry-run by default (same statements, transaction rolled back); `--apply` commits.
 *  - Idempotent: every write is an UPSERT on an existing natural unique key.
 *  - 115 is never touched (scope is 111–114 only, enforced per record).
 *
 * Writes are batched per year with UNNEST to keep the number of round trips low.
 *
 * Usage:
 *   npx tsx scripts/p10/import-nchu-official.ts            # dry-run
 *   npx tsx scripts/p10/import-nchu-official.ts --apply    # write
 */

import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import dotenv from "dotenv";
import {
  NCHU_PARSER_VERSION,
  NCHU_SCHOOL_CODE,
  canonicalName,
  checkNchuConsistency,
  parseNchuWorkbook,
  type NchuDepartmentRecord,
  type NchuYearParse,
} from "../../src/data/historical/nchu-official";

dotenv.config({ path: ".env.local" });
dotenv.config();

const RAW_DIR = path.join(process.cwd(), "data/raw/university/nchu");
const YEARS = [111, 112, 113, 114] as const;
const SOURCE_NAME = "nchu-official-selection-stats";
const PROGRAM_TYPE = "application";
const TARGET_YEARS = new Set<number>(YEARS);

interface FieldRow {
  field: string;
  originalText: string;
  standardized: string;
  sheet: string;
  cell: string;
  status: "verified" | "extracted";
  linkTable: string;
  linkTarget: "rules" | "result";
}

function loadYears(): NchuYearParse[] {
  return YEARS.map((year) => {
    const filePath = path.join(RAW_DIR, `S4-B${year}_selection_stats.xlsx`);
    const meta = JSON.parse(fs.readFileSync(`${filePath}.meta.json`, "utf8"));
    return parseNchuWorkbook({
      academicYear: year,
      filePath,
      documentTitle: meta.document_title,
      sourceUrl: meta.source_url,
      retrievedAt: meta.retrieved_at,
    });
  });
}

const n = (v: number | null): string | null => (v == null ? null : String(v));

/** Field-level evidence rows for one department (official XLSX cells only). */
function buildFieldRows(rec: NchuDepartmentRecord): FieldRow[] {
  const rows: FieldRow[] = [];
  const add = (
    field: string,
    value: string | null,
    evKey: string,
    status: FieldRow["status"],
    linkTable: string,
    linkTarget: FieldRow["linkTarget"],
  ) => {
    if (value == null) return;
    const e = rec.evidence[evKey];
    if (!e) return;
    rows.push({
      field,
      originalText: e.text,
      standardized: value,
      sheet: e.sheet,
      cell: e.cell,
      status,
      linkTable,
      linkTarget,
    });
  };

  const quotaCrossChecked = rec.quota != null && rec.outcomeQuota != null && rec.quota === rec.outcomeQuota;
  const rules = "department_admissions";
  const result = "historical_admission_results";

  add("quota", n(rec.quota), "quota", quotaCrossChecked ? "verified" : "extracted", rules, "rules");
  add("applicants", n(rec.applicants), "applicants", "extracted", result, "result");
  add("first_stage_passed", n(rec.firstStagePassed), "first_stage_passed", "extracted", result, "result");
  add("second_stage_applicants", n(rec.secondStageApplicants), "second_stage_applicants", "extracted", result, "result");
  add("regular_admitted", n(rec.regularAdmitted), "regular_admitted", "extracted", result, "result");
  add("regular_min_score", rec.regularMinScore, "regular_min_score", "extracted", result, "result");
  add("waitlist_admitted", n(rec.waitlistAdmitted), "waitlist_admitted", "extracted", result, "result");
  add("waitlist_min_score", rec.waitlistMinScore, "waitlist_min_score", "extracted", result, "result");
  add("superscreen", rec.superscreen, "superscreen", "extracted", rules, "rules");

  for (const [subject, value] of Object.entries(rec.checkStandards)) {
    add(`check_standard_${subject}`, value, `check_${subject}`, "extracted", rules, "rules");
  }
  for (const [subject, value] of Object.entries(rec.multiplierMinimum)) {
    add(`multiplier_minimum_${subject}`, value, `mult_${subject}`, "extracted", rules, "rules");
  }
  add("subject_combination_score", rec.subjectCombinationScore, "subject_combination", "extracted", rules, "rules");
  return rows;
}

function completenessFields(rec: NchuDepartmentRecord): { field: string; status: string; value: string | null }[] {
  const out: { field: string; status: string; value: string | null }[] = [];
  const push = (field: string, status: string, value: string | null) => out.push({ field, status, value });
  const extracted = (v: string | null) => (v != null ? "extracted" : "missing_source");

  push("quota", rec.quota != null ? (rec.outcomeQuota === rec.quota ? "verified" : "extracted") : "missing_source", n(rec.quota));
  push("applicants", extracted(n(rec.applicants)), n(rec.applicants));
  push("first_stage_passed", extracted(n(rec.firstStagePassed)), n(rec.firstStagePassed));
  push("second_stage_applicants", extracted(n(rec.secondStageApplicants)), n(rec.secondStageApplicants));
  push("regular_admitted", extracted(n(rec.regularAdmitted)), n(rec.regularAdmitted));
  push("regular_minimum_score", extracted(rec.regularMinScore), rec.regularMinScore);
  push("waitlist_admitted", extracted(n(rec.waitlistAdmitted)), n(rec.waitlistAdmitted));
  push("waitlist_minimum_score", extracted(rec.waitlistMinScore), rec.waitlistMinScore);
  push("check_standards", Object.keys(rec.checkStandards).length > 0 ? "extracted" : "missing_source", null);
  push("multiplier_minimum", Object.keys(rec.multiplierMinimum).length > 0 ? "extracted" : "missing_source", null);
  push("subject_combination_score", extracted(rec.subjectCombinationScore), rec.subjectCombinationScore);
  push("superscreen", extracted(rec.superscreen), rec.superscreen);
  push("screening_subjects", extracted(rec.screeningSubjects), rec.screeningSubjects);
  // 篩選倍率 lives in the 簡章, not in this statistics workbook.
  push("screening_ratio", "missing_source", null);
  // 個人申請 final enrollment (放棄/報到) is not published in this workbook.
  push("final_admission_count", "missing_source", null);
  return out;
}

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const parses = loadYears();

  for (const p of parses) {
    const issues = checkNchuConsistency(p);
    if (issues.length > 0) {
      console.error(`ABORT: ${p.academicYear} has ${issues.length} cross-sheet conflicts`);
      for (const i of issues) console.error(`  ${i.departmentCode} ${i.field}: ${i.detail}`);
      process.exit(1);
    }
    if (p.records.some((r) => !r.departmentCode)) {
      console.error(`ABORT: ${p.academicYear} has records without a 6-digit department code`);
      process.exit(1);
    }
  }

  const totalRecords = parses.reduce((s, p) => s + p.records.length, 0);
  console.log(`years=${YEARS.join(",")} records=${totalRecords} mode=${apply ? "APPLY" : "DRY-RUN"}`);

  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set");
    process.exit(2);
  }
  const reset = process.argv.includes("--reset");

  // Bound every statement so a stale lock fails fast instead of hanging the run.
  const client = new pg.Client({ connectionString: url, statement_timeout: 60_000 });
  await client.connect();

  const counts = {
    dataSources: 0,
    departmentsCreated: 0,
    admissionsUpserted: 0,
    historicalResultsUpserted: 0,
    admissionResultsUpserted: 0,
    identityUpserted: 0,
    evidenceUpserted: 0,
    evidenceLinked: 0,
    completenessUpserted: 0,
  };

  try {
    // Dry-run executes the exact same statements inside a transaction that is
    // rolled back, so the SQL itself is validated without persisting anything.
    await client.query("BEGIN");

    const school = await client.query("SELECT id FROM schools WHERE school_code = $1", [NCHU_SCHOOL_CODE]);
    if (school.rowCount !== 1) throw new Error(`school ${NCHU_SCHOOL_CODE} not found`);
    const schoolId: string = school.rows[0].id;

    // Remove rows written by an earlier run of this importer (never touches other
    // sources such as the p1 research seed).
    if (reset) {
      const del = async (sql: string) => (await client.query(sql)).rowCount ?? 0;
      const removed = {
        links: await del(
          `DELETE FROM historical_source_evidence_link l USING historical_source_evidence e
            WHERE l.evidence_id = e.id AND e.admission_year BETWEEN 111 AND 114 AND e.school_code = '003'`,
        ),
        evidence: await del(
          "DELETE FROM historical_source_evidence WHERE admission_year BETWEEN 111 AND 114 AND school_code = '003'",
        ),
        completeness: await del(
          "DELETE FROM historical_field_completeness WHERE admission_year BETWEEN 111 AND 114 AND school_code = '003'",
        ),
        identity: await del(
          "DELETE FROM department_year_identity WHERE academic_year BETWEEN 111 AND 114 AND school_code = '003'",
        ),
        historicalResults: await del(
          `DELETE FROM historical_results h USING data_sources ds
            WHERE h.source_id = ds.id AND ds.source_name = '${SOURCE_NAME}' AND h.year BETWEEN 111 AND 114`,
        ),
        admissions: await del(
          `DELETE FROM department_admissions da USING data_sources ds
            WHERE da.source_id = ds.id AND ds.source_name = '${SOURCE_NAME}' AND da.year BETWEEN 111 AND 114`,
        ),
      };
      console.log(`reset removed: ${JSON.stringify(removed)}`);
    }

    // Department identity is resolved by NAME, not by 6-digit code: CAC codes are
    // reassigned when new programs appear (e.g. 111 003082 = 會計學系, while the
    // 115 catalog uses 003082 for 資訊管理學系(APCS組)). The year-specific code is
    // preserved in department_year_identity.department_code_year.
    const catalogRows = await client.query(
      "SELECT department_code, id, name FROM departments WHERE school_id = $1",
      [schoolId],
    );
    const catalogByName = new Map<string, { id: string; name: string; code: string }>();
    for (const r of catalogRows.rows) {
      catalogByName.set(canonicalName(r.name), { id: r.id, name: r.name, code: r.department_code });
    }

    for (const parse of parses) {
      const year = parse.academicYear;
      if (!TARGET_YEARS.has(year)) throw new Error(`refusing year ${year}`);

      // ---- data_sources (unique: source_name, data_version) ----
      const dataVersion = `S4-B${year}-${parse.sha256.slice(0, 12)}`;
      const src = await client.query(
        `INSERT INTO data_sources (source_name, source_type, source_url, license_note, retrieved_at, parser_version, data_version)
         VALUES ($1, 'official', $2, $3, $4, $5, $6)
         ON CONFLICT (source_name, data_version) DO UPDATE
           SET source_url = EXCLUDED.source_url,
               license_note = EXCLUDED.license_note,
               retrieved_at = EXCLUDED.retrieved_at,
               parser_version = EXCLUDED.parser_version
         RETURNING id`,
        [
          SOURCE_NAME,
          parse.sourceUrl,
          `NCHU public official statistics page. sha256=${parse.sha256}. Re-hashed at parse time and matched against .meta.json.`,
          parse.retrievedAt,
          NCHU_PARSER_VERSION,
          dataVersion,
        ],
      );
      const sourceId: string = src.rows[0].id;
      counts.dataSources++;

      // ---- admission_programs (unique: year, program_type) ----
      const prog = await client.query(
        `INSERT INTO admission_programs (year, program_type, name)
         VALUES ($1, $2, '大學個人申請')
         ON CONFLICT (year, program_type) DO UPDATE SET name = admission_programs.name
         RETURNING id`,
        [year, PROGRAM_TYPE],
      );
      const programId: string = prog.rows[0].id;

      // ---- departments (unique: school_id, department_code) ----
      // Resolve by canonical name; fall back to the year code only for a department
      // that does not exist in the catalog yet.
      const deptByCode = new Map<string, { id: string; name: string }>();
      const codeDiffers = new Map<string, { yearCode: string; catalogCode: string }>();
      for (const rec of parse.records) {
        const yearCode = rec.departmentCode!;
        const byName = catalogByName.get(canonicalName(rec.departmentName));
        if (byName) {
          deptByCode.set(yearCode, { id: byName.id, name: byName.name });
          if (byName.code !== yearCode) {
            codeDiffers.set(yearCode, { yearCode, catalogCode: byName.code });
          }
          continue;
        }
        const ins = await client.query(
          `INSERT INTO departments (school_id, department_code, name, academic_year)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (school_id, department_code) DO NOTHING
           RETURNING id, name`,
          [schoolId, yearCode, rec.departmentName, year],
        );
        if (ins.rowCount === 1) {
          deptByCode.set(yearCode, { id: ins.rows[0].id, name: ins.rows[0].name });
          catalogByName.set(canonicalName(rec.departmentName), {
            id: ins.rows[0].id,
            name: ins.rows[0].name,
            code: yearCode,
          });
          counts.departmentsCreated++;
        } else {
          const again = await client.query(
            "SELECT id, name FROM departments WHERE school_id = $1 AND department_code = $2",
            [schoolId, yearCode],
          );
          deptByCode.set(yearCode, again.rows[0]);
        }
      }
      const unresolved = parse.records.filter((r) => !deptByCode.has(r.departmentCode!));
      if (unresolved.length > 0) {
        throw new Error(`unresolved departments: ${unresolved.map((r) => r.departmentCode).join(",")}`);
      }

      // ---- department_admissions (rules; unique: year, department_id, program_id) ----
      // Requirement columns are intentionally NOT written: NCHU publishes numeric
      // minimum grades, while those columns hold CEEC 檢定標 labels (頂標/前標/…).
      // Mixing the two would be a semantic error; numeric values are kept in
      // historical_source_evidence under explicit field names.
      const adm = await client.query(
        `INSERT INTO department_admissions (year, department_id, program_id, quota, superscreen_marker, source_id, source_url)
         SELECT $1, x.dept, $3, x.quota, x.superscreen, $4, $5
           FROM unnest($2::uuid[], $6::int[], $7::text[]) AS x(dept, quota, superscreen)
         ON CONFLICT (year, department_id, program_id) DO UPDATE
           SET quota = EXCLUDED.quota,
               superscreen_marker = EXCLUDED.superscreen_marker,
               source_id = EXCLUDED.source_id,
               source_url = EXCLUDED.source_url,
               updated_at = now()
         RETURNING id, department_id`,
        [
          year,
          parse.records.map((r) => deptByCode.get(r.departmentCode!)!.id),
          programId,
          sourceId,
          parse.sourceUrl,
          parse.records.map((r) => r.quota),
          parse.records.map((r) => r.superscreen),
        ],
      );
      counts.admissionsUpserted += adm.rowCount ?? 0;
      const admissionIdByDept = new Map<string, string>();
      for (const r of adm.rows) admissionIdByDept.set(r.department_id, r.id);

      // ---- historical_results (unique: year, department_id, program_id) ----
      const hist = await client.query(
        `INSERT INTO historical_results
           (year, department_id, program_id, quota, applicants, screened, second_stage,
            admitted, waitlisted, minimum_score, source_id, admission_result_type, result_year, result_source)
         SELECT $1, x.dept, $3, x.quota, x.applicants, x.screened, x.second_stage,
                x.admitted, x.waitlisted, x.minimum_score, $4, 'aggregate', $1, $5
           FROM unnest($2::uuid[], $6::int[], $7::int[], $8::int[], $9::int[],
                       $10::int[], $11::int[], $12::text[]) AS x(dept, quota, applicants, screened,
                       second_stage, admitted, waitlisted, minimum_score)
         ON CONFLICT (year, department_id, program_id) DO UPDATE
           SET quota = EXCLUDED.quota,
               applicants = EXCLUDED.applicants,
               screened = EXCLUDED.screened,
               second_stage = EXCLUDED.second_stage,
               admitted = EXCLUDED.admitted,
               waitlisted = EXCLUDED.waitlisted,
               minimum_score = EXCLUDED.minimum_score,
               source_id = EXCLUDED.source_id,
               admission_result_type = EXCLUDED.admission_result_type,
               result_year = EXCLUDED.result_year,
               result_source = EXCLUDED.result_source
         RETURNING id, department_id`,
        [
          year,
          parse.records.map((r) => deptByCode.get(r.departmentCode!)!.id),
          programId,
          sourceId,
          `NCHU S4-B${year} 個人申請錄取標準`,
          parse.records.map((r) => r.quota),
          parse.records.map((r) => r.applicants),
          parse.records.map((r) => r.firstStagePassed),
          parse.records.map((r) => r.secondStageApplicants),
          parse.records.map((r) => r.regularAdmitted),
          parse.records.map((r) => r.waitlistAdmitted),
          parse.records.map((r) => r.regularMinScore),
        ],
      );
      counts.historicalResultsUpserted += hist.rowCount ?? 0;

      // ---- historical_admission_results (unique: year, school, dept, program_type, result_type) ----
      const har = await client.query(
        `INSERT INTO historical_admission_results
           (admission_year, school_code, department_code, program_type, result_type,
            quota, applicants_count, first_stage_pass_count, second_stage_registered_count,
            admitted_count, regular_admission_count, waitlist_count, final_admission_count,
            minimum_admission_score, source_id)
         SELECT $1, $2, x.code, $3, 'aggregate', x.quota, x.applicants, x.screened, x.second_stage,
                x.admitted, x.admitted, x.waitlisted, NULL, x.minimum_score, $4
           FROM unnest($5::text[], $6::int[], $7::int[], $8::int[], $9::int[],
                       $10::int[], $11::int[], $12::text[]) AS x(code, quota, applicants, screened,
                       second_stage, admitted, waitlisted, minimum_score)
         ON CONFLICT (admission_year, school_code, department_code, program_type, result_type) DO UPDATE
           SET quota = EXCLUDED.quota,
               applicants_count = EXCLUDED.applicants_count,
               first_stage_pass_count = EXCLUDED.first_stage_pass_count,
               second_stage_registered_count = EXCLUDED.second_stage_registered_count,
               admitted_count = EXCLUDED.admitted_count,
               regular_admission_count = EXCLUDED.regular_admission_count,
               waitlist_count = EXCLUDED.waitlist_count,
               final_admission_count = EXCLUDED.final_admission_count,
               minimum_admission_score = EXCLUDED.minimum_admission_score,
               source_id = EXCLUDED.source_id,
               updated_at = now()
         RETURNING id, department_code`,
        [
          year,
          NCHU_SCHOOL_CODE,
          PROGRAM_TYPE,
          sourceId,
          parse.records.map((r) => r.departmentCode!),
          parse.records.map((r) => r.quota),
          parse.records.map((r) => r.applicants),
          parse.records.map((r) => r.firstStagePassed),
          parse.records.map((r) => r.secondStageApplicants),
          parse.records.map((r) => r.regularAdmitted),
          parse.records.map((r) => r.waitlistAdmitted),
          parse.records.map((r) => r.regularMinScore),
        ],
      );
      counts.admissionResultsUpserted += har.rowCount ?? 0;
      const resultIdByCode = new Map<string, string>();
      for (const r of har.rows) resultIdByCode.set(r.department_code, r.id);

      // ---- department_year_identity ----
      const idn = await client.query(
        `INSERT INTO department_year_identity
           (department_id, academic_year, school_code, department_code_year, department_name_year,
            group_name_year, identity_confidence, identity_notes, source_image_id, source_hash)
         SELECT x.dept, $1, $2, x.code, x.name, NULL, x.confidence, x.notes, $3, $4
           FROM unnest($5::uuid[], $6::text[], $7::text[], $8::int[], $9::text[])
                AS x(dept, code, name, confidence, notes)
         ON CONFLICT (department_id, academic_year, department_code_year) DO UPDATE
           SET department_name_year = EXCLUDED.department_name_year,
               school_code = EXCLUDED.school_code,
               identity_confidence = EXCLUDED.identity_confidence,
               identity_notes = EXCLUDED.identity_notes,
               source_image_id = EXCLUDED.source_image_id,
               source_hash = EXCLUDED.source_hash,
               updated_at = now()`,
        [
          year,
          NCHU_SCHOOL_CODE,
          `nchu-xlsx-${year}`,
          parse.sha256,
          parse.records.map((r) => deptByCode.get(r.departmentCode!)!.id),
          parse.records.map((r) => r.departmentCode!),
          parse.records.map((r) => r.departmentName),
          parse.records.map(() => 100),
          parse.records.map((r) => {
            const m = codeDiffers.get(r.departmentCode!);
            return m
              ? `名稱比對一致；該年度校系代碼為 ${m.yearCode}，現行 catalog 代碼為 ${m.catalogCode}（代碼隨新增組別逐年重編，NCHU 官方統計 XLSX）`
              : "名稱與校系代碼皆與現行 catalog 一致（NCHU 官方統計 XLSX）";
          }),
        ],
      );
      counts.identityUpserted += idn.rowCount ?? 0;

      // ---- historical_source_evidence (unique: year, school, dept, field, source_image_id) ----
      const evRows: FieldRow[] = [];
      const evOwner: { code: string; rec: NchuDepartmentRecord }[] = [];
      for (const rec of parse.records) {
        for (const f of buildFieldRows(rec)) {
          evRows.push(f);
          evOwner.push({ code: rec.departmentCode!, rec });
        }
      }
      const ev = await client.query(
        `INSERT INTO historical_source_evidence
           (admission_year, school_code, department_code, field_name, source_image_id, source_hash,
            source_type, source_url, page_number, extraction_method, original_text, standardized_value, field_status)
         SELECT $1, $2, x.code, x.field, x.image_id, $3, 'university_doc', $4, NULL,
                'xlsx_structured', x.original, x.standardized, x.status
           FROM unnest($5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::text[])
                AS x(code, field, image_id, original, standardized, status)
         ON CONFLICT (admission_year, school_code, department_code, field_name, source_image_id) DO UPDATE
           SET source_hash = EXCLUDED.source_hash,
               source_url = EXCLUDED.source_url,
               extraction_method = EXCLUDED.extraction_method,
               original_text = EXCLUDED.original_text,
               standardized_value = EXCLUDED.standardized_value,
               field_status = EXCLUDED.field_status,
               updated_at = now()
         RETURNING id, department_code, field_name`,
        [
          year,
          NCHU_SCHOOL_CODE,
          parse.sha256,
          parse.sourceUrl,
          evRows.map((_, i) => evOwner[i].code),
          evRows.map((f) => f.field),
          evRows.map((f) => `nchu-xlsx-${year}-${f.sheet}`),
          evRows.map((f) => f.originalText),
          evRows.map((f) => f.standardized),
          evRows.map((f) => f.status),
        ],
      );
      counts.evidenceUpserted += ev.rowCount ?? 0;
      const evidenceIdByKey = new Map<string, string>();
      for (const r of ev.rows) evidenceIdByKey.set(`${r.department_code}|${r.field_name}`, r.id);

      // ---- historical_source_evidence_link ----
      // field_name is always set (not NULL) so the UNIQUE constraint actually
      // deduplicates: NULLs are distinct in Postgres unique indexes.
      const linkEvidence: string[] = [];
      const linkTable: string[] = [];
      const linkRow: string[] = [];
      const linkField: string[] = [];
      const linkLevel: string[] = [];
      const linkNotes: string[] = [];
      for (let i = 0; i < evRows.length; i++) {
        const f = evRows[i];
        const code = evOwner[i].code;
        const evidenceId = evidenceIdByKey.get(`${code}|${f.field}`);
        if (!evidenceId) continue;
        const targetId = f.linkTarget === "rules" ? admissionIdByDept.get(deptByCode.get(code)!.id) : resultIdByCode.get(code);
        if (!targetId) continue;
        linkEvidence.push(evidenceId);
        linkTable.push(f.linkTable);
        linkRow.push(targetId);
        linkField.push(f.field);
        linkLevel.push(f.status === "verified" ? "primary_verified" : "structural");
        linkNotes.push(`${f.sheet}!${f.cell}`);
      }
      if (linkEvidence.length > 0) {
        const links = await client.query(
          `INSERT INTO historical_source_evidence_link
             (evidence_id, table_name, row_id, field_name, verification_level, notes)
           SELECT * FROM unnest($1::uuid[], $2::text[], $3::uuid[], $4::text[], $5::text[], $6::text[])
           ON CONFLICT DO NOTHING`,
          [linkEvidence, linkTable, linkRow, linkField, linkLevel, linkNotes],
        );
        counts.evidenceLinked += links.rowCount ?? 0;
      }

      // ---- historical_field_completeness ----
      const comp: { code: string; field: string; status: string; value: string | null }[] = [];
      for (const rec of parse.records) {
        for (const f of completenessFields(rec)) {
          comp.push({ code: rec.departmentCode!, ...f });
        }
      }
      const com = await client.query(
        `INSERT INTO historical_field_completeness
           (admission_year, school_code, department_code, program_type, field_name, field_status,
            standardized_value, source_image_id, source_hash, verification_source)
         SELECT $1, $2, x.code, $3, x.field, x.status, x.value, $4, $5, $6
           FROM unnest($7::text[], $8::text[], $9::text[], $10::text[]) AS x(code, field, status, value)
         ON CONFLICT (admission_year, school_code, department_code, program_type, field_name) DO UPDATE
           SET field_status = EXCLUDED.field_status,
               standardized_value = EXCLUDED.standardized_value,
               source_image_id = EXCLUDED.source_image_id,
               source_hash = EXCLUDED.source_hash,
               verification_source = EXCLUDED.verification_source,
               updated_at = now()`,
        [
          year,
          NCHU_SCHOOL_CODE,
          PROGRAM_TYPE,
          `nchu-xlsx-${year}`,
          parse.sha256,
          `NCHU S4-B${year} official XLSX (${NCHU_PARSER_VERSION})`,
          comp.map((c) => c.code),
          comp.map((c) => c.field),
          comp.map((c) => c.status),
          comp.map((c) => c.value),
        ],
      );
      counts.completenessUpserted += com.rowCount ?? 0;

      console.log(`  ${year}: admissions=${adm.rowCount} hist=${hist.rowCount} results=${har.rowCount} evidence=${ev.rowCount} links=${counts.evidenceLinked} completeness=${com.rowCount}`);
    }

    if (apply) {
      await client.query("COMMIT");
    } else {
      await client.query("ROLLBACK");
    }
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }

  console.log(JSON.stringify(counts, null, 2));
  if (!apply) {
    console.log("DRY-RUN complete (transaction rolled back, nothing written)");
  } else {
    const verify = await client.query(
      `SELECT admission_year, count(*)::int AS rows
         FROM historical_admission_results
        WHERE school_code = $1 AND result_type = 'aggregate'
        GROUP BY 1 ORDER BY 1`,
      [NCHU_SCHOOL_CODE],
    );
    console.log("historical_admission_results for 003:", JSON.stringify(verify.rows));
    console.log("APPLY complete");
  }

  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
