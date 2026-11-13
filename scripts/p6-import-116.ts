/**
 * P6.6: 116 學年度資料正式匯入腳本（bulk insert 優化版）
 *
 * 使用 multi-row INSERT 減少資料庫往返次數，適合高延遲環境（Neon serverless）。
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const { Client } = pg;

const CANDIDATES_PATH = path.join(
  process.cwd(),
  "data",
  "processed",
  "official",
  "116",
  "application",
  "116-import-candidates.json",
);
const OUT_DIR = path.join(
  process.cwd(),
  "data",
  "processed",
  "official",
  "116",
  "application",
);

interface ImportCandidate {
  academic_year: number;
  school_code: string;
  department_code: string;
  school_name: string | null;
  department_name: string | null;
  quality_status: "READY" | "PARTIAL" | "QUARANTINE";
  quality_score: number;
  quota: number | null;
  quota_null_reason: string | null;
  expected_interview_count: number | null;
  gender_requirement: string | null;
  subject_requirements: any[];
  second_stage_items: any[];
  over_quota_rules: string[];
  tie_breaking_rules: string[];
  review_items: string | null;
  interview_notes: string | null;
  extra_quotas: any;
  application_fee: number | null;
  notification_date: string | null;
  material_deadline: string | null;
  second_stage_date: string | null;
  result_date: string | null;
  recheck_deadline: string | null;
  offshore_restriction: string | null;
  apcs: any | null;
  tech_screening: any | null;
  source_html_path: string;
  source_html_sha256: string;
  source_url: string;
  parser_version: string;
  layout_version: string;
  extraction_method: string;
  null_fields: string[];
  null_reasons: Record<string, string>;
  evidence_locator: string | null;
  quality_issues: string[];
  manual_review_required: boolean;
}

function parseRocDate(dateStr: string | null): string | null {
  if (!dateStr) return null;
  const firstPart = dateStr.split(/[至\-–—]/)[0].trim();
  const m = firstPart.match(/^(\d{1,4})\.(\d{1,2})\.(\d{1,2})$/);
  if (!m) return null;
  const rocYear = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const day = parseInt(m[3], 10);
  if (rocYear < 100 || rocYear > 200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const gregYear = rocYear + 1911;
  return `${String(gregYear).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

async function getDbSnapshot(client: pg.Client): Promise<any> {
  const tables = ["schools", "departments", "admission_programs", "department_admissions",
    "historical_results", "screening_subject_rules", "screening_sequences",
    "second_stage_items", "apcs_requirements", "review_requirements",
    "special_requirements", "admission_schedule", "admission_notices",
    "data_sources", "data_import_runs"];
  const snapshot: Record<string, any> = {};
  for (const t of tables) {
    try {
      const r = await client.query(`SELECT count(*)::text as cnt FROM ${t}`);
      snapshot[t] = Number(r.rows[0].cnt);
    } catch { snapshot[t] = "error"; }
  }
  try {
    const r = await client.query(`SELECT count(*)::text as cnt FROM department_admissions WHERE year = 115`);
    snapshot["dept_admissions_115"] = Number(r.rows[0].cnt);
  } catch { snapshot["dept_admissions_115"] = "error"; }
  try {
    const r = await client.query(`SELECT count(*)::text as cnt FROM department_admissions WHERE year = 116`);
    snapshot["dept_admissions_116"] = Number(r.rows[0].cnt);
  } catch { snapshot["dept_admissions_116"] = "error"; }
  return snapshot;
}

function escapeSql(v: any): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "string") return "'" + v.replace(/'/g, "''") + "'";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return String(v);
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const doImport = args.includes("--import");

  if (!dryRun && !doImport) {
    console.error("Usage: tsx scripts/p6-import-116.ts --dry-run | --import");
    process.exit(2);
  }
  if (dryRun && doImport) { console.error("Cannot specify both"); process.exit(2); }

  if (!fs.existsSync(CANDIDATES_PATH)) { console.error("Candidates not found"); process.exit(2); }
  const data = JSON.parse(fs.readFileSync(CANDIDATES_PATH, "utf8")) as { candidates: ImportCandidate[] };
  const candidates = data.candidates.filter((c) => c.quality_status !== "QUARANTINE");
  const readyCount = candidates.filter((c) => c.quality_status === "READY").length;
  const partialCount = candidates.filter((c) => c.quality_status === "PARTIAL").length;
  const quarantineCount = data.candidates.filter((c) => c.quality_status === "QUARANTINE").length;

  console.log(`=== P6.6 116 匯入 ${dryRun ? "DRY-RUN" : "IMPORT"} (bulk) ===`);
  console.log(`READY: ${readyCount}, PARTIAL: ${partialCount}, QUARANTINE: ${quarantineCount}, Total: ${candidates.length}`);

  const url = process.env.DATABASE_URL;
  if (!url) { console.error("DATABASE_URL not set"); process.exit(1); }

  const client = new Client({ connectionString: url });
  await client.connect();

  try {
    const before = await getDbSnapshot(client);
    console.log("\n=== Snapshot (before) ===");
    console.log(JSON.stringify(before, null, 2));

    if (doImport) await client.query("BEGIN");

    let inserted = 0, updated = 0;

    try {
      if (!dryRun) {
        // 1. Ensure admission_programs (116, application)
        await client.query(
          `INSERT INTO admission_programs (year, program_type, name, description)
           VALUES (116, 'application', '個人申請', '116 學年度個人申請入學')
           ON CONFLICT (year, program_type) DO NOTHING`,
        );
        const prog = await client.query(`SELECT id FROM admission_programs WHERE year = 116 AND program_type = 'application'`);
        const programId = prog.rows[0].id;

        // 2. Preload schools & departments
        const schoolByCode = new Map<string, string>();
        for (const s of (await client.query(`SELECT school_code, id FROM schools`)).rows)
          schoolByCode.set(s.school_code, s.id);

        const deptByKey = new Map<string, string>();
        for (const d of (await client.query(`SELECT d.id, s.school_code, d.department_code FROM departments d JOIN schools s ON s.id = d.school_id`)).rows)
          deptByKey.set(`${d.school_code}|${d.department_code}`, d.id);

        // 3. Existing 116 admissions (populated when not dry-run)
        const existing116 = new Set<string>();
        if (!dryRun) {
          for (const a of (await client.query(
            `SELECT d.department_code FROM department_admissions a JOIN departments d ON d.id = a.department_id
             WHERE a.year = 116 AND a.program_id = $1`, [programId])).rows)
            existing116.add(a.department_code);
        }

        // 4. Insert missing schools & departments
        const newSchools = [...new Map(candidates.map((c) => [c.school_code, { code: c.school_code, name: c.school_name ?? c.school_code }])).values()];
        const newDepts = [...new Map(candidates.map((c) => [c.school_code + "|" + c.department_code, {
          schoolCode: c.school_code, deptCode: c.department_code, name: c.department_name ?? c.department_code
        }])).values()];

        for (const s of newSchools) {
          if (!schoolByCode.has(s.code)) {
            const ins = await client.query(`INSERT INTO schools (school_code, name) VALUES ($1, $2) RETURNING id`, [s.code, s.name]);
            schoolByCode.set(s.code, ins.rows[0].id);
          }
        }
        for (const d of newDepts) {
          const key = `${d.schoolCode}|${d.deptCode}`;
          if (!deptByKey.has(key)) {
            const schoolId = schoolByCode.get(d.schoolCode)!;
            const ins = await client.query(`INSERT INTO departments (school_id, department_code, name) VALUES ($1, $2, $3) RETURNING id`, [schoolId, d.deptCode, d.name]);
            deptByKey.set(key, ins.rows[0].id);
          }
        }

        // 5. Source records
        const dsRes = await client.query(
          `INSERT INTO data_sources (source_name, source_type, source_url, parser_version, data_version)
           VALUES ('CAC 116 Detail Page', 'official', 'https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html', 'official-detail-parser-v0.2.0', 'p6.3-reparse-20261113')
           ON CONFLICT (source_name, data_version) DO NOTHING RETURNING id`,
        );
        let dataSourceId: string;
        if (dsRes.rows.length > 0) dataSourceId = dsRes.rows[0].id;
        else {
          const ex = await client.query(`SELECT id FROM data_sources WHERE source_name = 'CAC 116 Detail Page' AND data_version = 'p6.3-reparse-20261113'`);
          dataSourceId = ex.rows[0].id;
        }

        const srRes = await client.query(
          `INSERT INTO source_records (source_name, tier, source_url, academic_year, content_hash, bytes, parser_version, status, verification_level, import_approved, research_only)
           VALUES ('CAC 116 Detail Page', 'official', 'https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html', 116, 'p6-import-batch', 0, 'official-detail-parser-v0.2.0', 'rows_mapped', 'structural', true, false)
           ON CONFLICT (source_name, academic_year, content_hash) DO UPDATE SET status = EXCLUDED.status RETURNING id`,
        );
        let sourceRecordId: string;
        if (srRes.rows.length > 0) sourceRecordId = srRes.rows[0].id;
        else {
          const ex = await client.query(`SELECT id FROM source_records WHERE source_name = 'CAC 116 Detail Page' AND academic_year = 116 AND content_hash = 'p6-import-batch'`);
          sourceRecordId = ex.rows[0].id;
        }

        // 6. Bulk upsert department_admissions using multi-row INSERT ... RETURNING
        const admValues: string[] = [];
        const admDeptIds: string[] = [];
        for (const c of candidates) {
          const deptId = deptByKey.get(`${c.school_code}|${c.department_code}`)!;
          admDeptIds.push(deptId);
          admValues.push(
            `(${escapeSql(116)}, ${escapeSql(deptId)}, ${escapeSql(programId)}, ` +
            `${escapeSql(c.quota)}, ${escapeSql(dataSourceId)}, ${escapeSql(c.quality_status)}, ` +
            `${escapeSql(c.null_fields.length > 0 ? c.null_fields.join(",") : null)}, ` +
            `${escapeSql(c.source_html_sha256)}, ${escapeSql(c.parser_version)}, ` +
            `${escapeSql(c.layout_version)}, ${escapeSql(c.extraction_method)}, ` +
            `${escapeSql(c.evidence_locator)})`
          );
        }

        // Chunk into batches of 500
        const CHUNK = 500;
        const admissionIdMap = new Map<string, string>();
        for (let i = 0; i < admValues.length; i += CHUNK) {
          const chunk = admValues.slice(i, i + CHUNK);
          const res = await client.query(
            `INSERT INTO department_admissions
               (year, department_id, program_id, quota, source_id, quality_status, null_reason,
                source_html_sha256, parser_version, layout_version, extraction_method, evidence_locator)
             VALUES ${chunk.join(",\n")}
             ON CONFLICT (year, department_id, program_id) DO UPDATE SET
               quota = EXCLUDED.quota,
               quality_status = EXCLUDED.quality_status,
               null_reason = EXCLUDED.null_reason,
               source_html_sha256 = EXCLUDED.source_html_sha256,
               parser_version = EXCLUDED.parser_version,
               layout_version = EXCLUDED.layout_version,
               extraction_method = EXCLUDED.extraction_method,
               evidence_locator = EXCLUDED.evidence_locator,
               updated_at = now()
             RETURNING id, department_id, (xmax = 0) as inserted`,
          );
          for (const row of res.rows) {
            const deptCode = candidates.find((c) => deptByKey.get(`${c.school_code}|${c.department_code}`) === row.department_id)?.department_code;
            if (deptCode) admissionIdMap.set(deptCode, row.id);
            if (row.inserted) inserted++; else updated++;
          }
        }

        // 7. Bulk child records
        // Build all child rows
        const subjectRows: string[] = [];
        const stage2Rows: string[] = [];
        const seqRows: string[] = [];
        const genderRows: string[] = [];
        const scheduleRows: string[] = [];
        const noticeRows: string[] = [];
        const linkRows: string[] = [];

        let subjPos = 1, stage2Pos = 1;

        for (const c of candidates) {
          const admId = admissionIdMap.get(c.department_code);
          if (!admId) continue;

          // screening_subject_rules
          let pos = 1;
          for (const s of c.subject_requirements) {
            subjectRows.push(
              `(${escapeSql(admId)}, ${escapeSql(pos++)}, ${escapeSql(s.subject)}, ${escapeSql(s.requirement)}, ` +
              `${escapeSql(s.multiplier)}, ${escapeSql(s.scoreMethod)}, 'active', ${escapeSql(`${s.subject}|${s.requirement ?? ""}|${s.multiplier ?? ""}|${s.scoreMethod ?? ""}`)})`
            );
          }

          // second_stage_items
          pos = 1;
          for (const it of c.second_stage_items) {
            stage2Rows.push(
              `(${escapeSql(admId)}, ${escapeSql(pos++)}, ${escapeSql(it.name)}, ${escapeSql(it.requirement)}, ` +
              `${escapeSql(it.weight)}, NULL, NULL, ${escapeSql(`${it.name}|${it.requirement ?? ""}|${it.weight ?? ""}`)})`
            );
          }

          // screening_sequences (over_quota)
          pos = 1;
          for (const r of c.over_quota_rules) {
            seqRows.push(`(${escapeSql(admId)}, 'over_quota', ${escapeSql(pos++)}, NULL, ${escapeSql(r)}, ${escapeSql(r)})`);
          }
          // screening_sequences (tie_break)
          pos = 1;
          for (const r of c.tie_breaking_rules) {
            seqRows.push(`(${escapeSql(admId)}, 'tie_break', ${escapeSql(pos++)}, NULL, ${escapeSql(r)}, ${escapeSql(r)})`);
          }

          // special_requirements (gender)
          if (c.gender_requirement) {
            genderRows.push(`(${escapeSql(admId)}, 'gender_restriction', ${escapeSql(c.gender_requirement)}, ${escapeSql(c.gender_requirement)})`);
          }

          // admission_schedule
          scheduleRows.push(
            `(${escapeSql(admId)}, ${escapeSql(c.application_fee)}, ` +
            `${escapeSql(parseRocDate(c.notification_date))}, ${escapeSql(parseRocDate(c.material_deadline))}, ` +
            `${escapeSql(parseRocDate(c.second_stage_date))}, ${escapeSql(parseRocDate(c.result_date))}, ` +
            `${escapeSql(parseRocDate(c.recheck_deadline))})`
          );

          // admission_notices
          if (c.review_items) {
            noticeRows.push(`(${escapeSql(admId)}, 1, 'review_items', ${escapeSql(c.review_items)}, ${escapeSql(c.review_items)})`);
          }

          // row_source_links
          linkRows.push(`(${escapeSql(admId)}, 'department_admissions', ${escapeSql(sourceRecordId)}, 'structural', 'P6 import')`);
        }

        // Delete existing child records for 116 admissions
        await client.query(`DELETE FROM screening_subject_rules WHERE admission_id IN (SELECT id FROM department_admissions WHERE year = 116 AND program_id = $1)`, [programId]);
        await client.query(`DELETE FROM second_stage_items WHERE admission_id IN (SELECT id FROM department_admissions WHERE year = 116 AND program_id = $1)`, [programId]);
        await client.query(`DELETE FROM screening_sequences WHERE admission_id IN (SELECT id FROM department_admissions WHERE year = 116 AND program_id = $1)`, [programId]);
        await client.query(`DELETE FROM special_requirements WHERE admission_id IN (SELECT id FROM department_admissions WHERE year = 116 AND program_id = $1) AND kind = 'gender_restriction'`, [programId]);
        await client.query(`DELETE FROM admission_schedule WHERE admission_id IN (SELECT id FROM department_admissions WHERE year = 116 AND program_id = $1)`, [programId]);
        await client.query(`DELETE FROM admission_notices WHERE admission_id IN (SELECT id FROM department_admissions WHERE year = 116 AND program_id = $1)`, [programId]);

        // Bulk insert child records in chunks
        async function bulkInsert(table: string, columns: string, rows: string[]) {
          if (rows.length === 0) return;
          for (let i = 0; i < rows.length; i += CHUNK) {
            const chunk = rows.slice(i, i + CHUNK);
            await client.query(`INSERT INTO ${table} (${columns}) VALUES ${chunk.join(",\n")}`);
          }
        }

        await bulkInsert("screening_subject_rules", "admission_id, position, subject, requirement, multiplier, score_method, status, source_text", subjectRows);
        await bulkInsert("second_stage_items", "admission_id, position, name, requirement, weight, item_type, description, source_text", stage2Rows);
        await bulkInsert("screening_sequences", "admission_id, kind, position, subjects, description, source_text", seqRows);
        await bulkInsert("special_requirements", "admission_id, kind, value, source_text", genderRows);
        await bulkInsert("admission_schedule", "admission_id, application_fee, notification_date, material_deadline, second_stage_date, result_date, recheck_deadline", scheduleRows);
        await bulkInsert("admission_notices", "admission_id, position, type, text, source_text", noticeRows);
        await bulkInsert("row_source_links", "row_id, table_name, source_id, verification_level, notes", linkRows);
      } else {
        // Dry-run counts
        for (const c of candidates) {
          if (existing116.has(c.department_code)) updated++;
          else inserted++;
        }
      }

      if (doImport) {
        await client.query("COMMIT");
        console.log("\n=== Import committed ===");
      }

    } catch (err) {
      if (doImport) { await client.query("ROLLBACK"); console.error("\n=== Rolled back ==="); }
      throw err;
    }

    const after = await getDbSnapshot(client);
    console.log("\n=== Snapshot (after) ===");
    console.log(JSON.stringify(after, null, 2));

    console.log(`\n=== 115 Frozen Data Check ===`);
    console.log(`115 dept_admissions: before=${before["dept_admissions_115"]}, after=${after["dept_admissions_115"]}, unchanged=${before["dept_admissions_115"] === after["dept_admissions_115"]}`);

    const report = {
      academicYear: 116, mode: dryRun ? "dry-run" : "import",
      generatedAt: new Date().toISOString(),
      summary: { totalCandidates: candidates.length, readyCount, partialCount, quarantineCount, inserted, updated },
      dbSnapshotBefore: before, dbSnapshotAfter: after,
    };

    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(path.join(OUT_DIR, dryRun ? "116-import-dry-run.json" : "116-import-audit.json"), JSON.stringify(report, null, 2));
    console.log(`\nInserted: ${inserted}, Updated: ${updated}`);

  } finally { await client.end(); }
}

main().catch((e) => { console.error(e); process.exit(1); });
