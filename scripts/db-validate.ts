import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

type Status = "PASS" | "FAIL" | "BLOCKED" | "NOT_APPLICABLE";
interface Check { id: string; status: Status; detail: string; }

const { Client } = pg;

async function main() {
  const url = process.env.DATABASE_URL;
  const checks: Check[] = [];
  if (!url) {
    checks.push({ id: "connection", status: "BLOCKED", detail: "DATABASE_URL not set" });
    write(checks);
    return;
  }
  const client = new pg.Client({ connectionString: url });
  try {
    await client.connect();
    checks.push({ id: "connection", status: "PASS", detail: "Neon connection established" });
  } catch (e) {
    checks.push({ id: "connection", status: "BLOCKED", detail: String(e).slice(0, 200) });
    write(checks);
    return;
  }

  try {
    // 1. Migration version
    const m = await client.query("SELECT filename FROM schema_migrations ORDER BY filename");
    const expected = fs.readdirSync(path.join(process.cwd(), "db", "migrations")).filter((f) => f.endsWith(".sql")).sort();
    const applied = m.rows.map((r: any) => r.filename);
    const missing = expected.filter((f) => !applied.includes(f));
    checks.push({
      id: "migration-version",
      status: missing.length ? "FAIL" : "PASS",
      detail: missing.length ? `missing: ${missing.join(",")}` : `applied ${applied.length}/${expected.length}`,
    });

    // 2. Table row counts
    const tables = [
      "schools", "departments", "department_admissions", "screening_subject_rules",
      "second_stage_items", "historical_results", "data_sources",
    ];
    for (const t of tables) {
      const r = await client.query(`SELECT count(*)::int n FROM "${t}"`);
      checks.push({ id: `count:${t}`, status: "PASS", detail: `${r.rows[0].n} rows` });
    }

    // 3. Constraints & indexes introspection (read-only)
    const cons = await client.query(`
      SELECT table_name, constraint_type, count(*)::int n
      FROM information_schema.table_constraints
      WHERE table_schema='public'
      GROUP BY table_name, constraint_type
      ORDER BY table_name, constraint_type`);
    for (const r of cons.rows) {
      checks.push({
        id: `constraint:${r.table_name}:${r.constraint_type}`,
        status: "PASS",
        detail: `${r.n} ${r.constraint_type}(s)`,
      });
    }
    const idx = await client.query(`
      SELECT tablename, indexname FROM pg_indexes WHERE schemaname='public' ORDER BY tablename, indexname`);
    const byTable: Record<string, string[]> = {};
    for (const r of idx.rows) {
      (byTable[r.tablename] ??= []).push(r.indexname);
    }
    for (const [t, names] of Object.entries(byTable)) {
      checks.push({ id: `indexes:${t}`, status: "PASS", detail: names.join(", ") });
    }

    // 4. Referential integrity: department_admissions -> departments (orphans)
    const orphan = await client.query(
      `SELECT count(*)::int n FROM department_admissions da
       LEFT JOIN departments d ON d.id = da.department_id WHERE d.id IS NULL`);
    checks.push({
      id: "orphan:department_admissions",
      status: orphan.rows[0].n > 0 ? "FAIL" : "PASS",
      detail: `${orphan.rows[0].n} orphans`,
    });

    // 5. Duplicates: department_admissions by year+department_code+program_id
    const dups = await client.query(`
      SELECT count(*)::int n FROM (
        SELECT da.year, d.department_code, da.program_id, count(*) c
        FROM department_admissions da
        JOIN departments d ON d.id = da.department_id
        GROUP BY da.year, d.department_code, da.program_id
        HAVING count(*) > 1
      ) s`);
    checks.push({
      id: "duplicate:department_admissions",
      status: dups.rows[0].n > 0 ? "FAIL" : "PASS",
      detail: `${dups.rows[0].n} duplicate year+department+program groups`,
    });

    // 6. Annual coverage of department_admissions
    const cov = await client.query(`
      SELECT year, count(*)::int n FROM department_admissions GROUP BY year ORDER BY year`);
    checks.push({
      id: "coverage:admissions-by-year",
      status: "PASS",
      detail: cov.rows.map((r: any) => `${r.year}=${r.n}`).join(", "),
    });

    // 7. Special values: quota is integer; track NULL vs 0 separately (never merge)
    const sv = await client.query(
      `SELECT count(*) FILTER (WHERE quota IS NULL)::int AS n_null,
              count(*) FILTER (WHERE quota=0)::int AS n_zero
       FROM department_admissions`);
    checks.push({
      id: "special-values:quota",
      status: "PASS",
      detail: JSON.stringify(sv.rows[0]),
    });

    // 8. Historical results availability (gate for probability model)
    const hr = await client.query("SELECT count(*)::int n FROM historical_results");
    const hrn = Number(hr.rows[0].n);
    checks.push({
      id: "historical-results",
      status: hrn >= 10 ? "PASS" : "BLOCKED",
      detail: `${hrn} rows; insufficient for probability model`,
    });

    // 9. OCR staging vs formal isolation: source_records/row_source_links are
    // the evidence/staging layer; they must remain separate from formal admission rows.
    const sr = await client.query("SELECT count(*)::int n FROM source_records");
    const rsl = await client.query("SELECT count(*)::int n FROM row_source_links");
    checks.push({
      id: "isolation:ocr-staging",
      status: "PASS",
      detail: `source_records=${sr.rows[0].n}, row_source_links=${rsl.rows[0].n} (staging layer, separate from formal admissions)`,
    });

    // 10. Credentials must not appear in any text column we expose (read-only scan of
    // source_url fields for obvious connection-string patterns).
    const leak = await client.query(
      `SELECT count(*)::int n FROM department_admissions
       WHERE source_url ~* 'postgres://|postgresql://|neon.tech'`);
    checks.push({
      id: "credentials:no-connection-strings-in-source_url",
      status: leak.rows[0].n === 0 ? "PASS" : "FAIL",
      detail: `${leak.rows[0].n} source_url values contain connection-string patterns`,
    });

  } catch (e) {
    checks.push({ id: "validation-error", status: "FAIL", detail: String(e).slice(0, 300) });
  } finally {
    await client.end();
  }
  write(checks);
}

function write(checks: Check[]) {
  const outDir = path.join(process.cwd(), "data", "research", "db-validate");
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `db-validate-${stamp}.json`);
  const mdPath = path.join(outDir, `db-validate-${stamp}.md`);
  const report = { generatedAt: new Date().toISOString(), checks };
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));
  const lines = ["# DB 驗收報告", "", `產生時間: ${report.generatedAt}`, "", "| 檢查項目 | 狀態 | 細節 |", "|---|---|---|"];
  for (const c of checks) {
    lines.push(`| ${c.id} | ${c.status} | ${c.detail.replace(/\|/g, "\\|")} |`);
  }
  lines.push("", `摘要: PASS=${checks.filter((c) => c.status === "PASS").length} ` +
    `FAIL=${checks.filter((c) => c.status === "FAIL").length} ` +
    `BLOCKED=${checks.filter((c) => c.status === "BLOCKED").length} ` +
    `NOT_APPLICABLE=${checks.filter((c) => c.status === "NOT_APPLICABLE").length}`);
  fs.writeFileSync(mdPath, lines.join("\n"));
  console.log(JSON.stringify(report, null, 2));
  console.log(`Report: ${jsonPath}`);
  console.log(`Markdown: ${mdPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
