import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

type Status = "PASS" | "FAIL" | "BLOCKED" | "NOT_APPLICABLE";
interface Check { id: string; status: Status; detail: string; }

async function main() {
  const url = process.env.DATABASE_URL;
  const checks: Check[] = [];
  if (!url) { checks.push({ id: "connection", status: "BLOCKED", detail: "DATABASE_URL not set" }); write(checks); return; }
  const client = new pg.Client({ connectionString: url });
  try {
    await client.connect();
    checks.push({ id: "connection", status: "PASS", detail: "Neon connection established" });
  } catch (e) {
    checks.push({ id: "connection", status: "BLOCKED", detail: String(e).slice(0,200) });
    write(checks); return;
  }
  try {
    const m = await client.query("SELECT filename FROM schema_migrations ORDER BY filename");
    const expected = fs.readdirSync(path.join(process.cwd(),"db","migrations")).filter(f=>f.endsWith(".sql")).sort();
    const applied = m.rows.map((r:any)=>r.filename);
    const missing = expected.filter(f=>!applied.includes(f));
    checks.push({ id: "migration-version", status: missing.length? "FAIL":"PASS", detail: missing.length? `missing: ${missing.join(",")}` : `applied ${applied.length}/${expected.length}` });
    // table counts
    const tables = ["schools","departments","department_admissions","screening_subject_rules","second_stage_items","historical_results"];
    for (const t of tables) {
      const r = await client.query(`SELECT count(*)::int n FROM ${t}`);
      checks.push({ id: `count:${t}`, status: "PASS", detail: `${r.rows[0].n} rows` });
    }
    // orphan check department_admissions -> departments
    const orphan = await client.query("SELECT count(*)::int n FROM department_admissions da LEFT JOIN departments d ON d.id=da.department_id WHERE d.id IS NULL");
    checks.push({ id: "orphan:department_admissions", status: orphan.rows[0].n>0? "FAIL":"PASS", detail: `${orphan.rows[0].n} orphans` });
    // special value sanity: quota is integer; track null and zero separately
    const sv = await client.query("SELECT count(*) FILTER (WHERE quota IS NULL)::int AS n_null, count(*) FILTER (WHERE quota=0)::int AS n_zero FROM department_admissions");
    checks.push({ id: "special-values:quota", status: "PASS", detail: JSON.stringify(sv.rows[0]) });
    // historical results availability
    const hr = await client.query("SELECT count(*)::int n FROM historical_results");
    const hrn = Number(hr.rows[0].n);
    checks.push({ id: "historical-results", status: hrn>=10? "PASS":"BLOCKED", detail: `${hrn} rows; insufficient for probability model` });
  } catch (e) {
    checks.push({ id: "validation-error", status: "FAIL", detail: String(e).slice(0,300) });
  } finally {
    await client.end();
  }
  write(checks);
}

function write(checks: Check[]) {
  const outDir = path.join(process.cwd(), "data", "research", "db-validate");
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g,"-");
  const jsonPath = path.join(outDir, `db-validate-${stamp}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify({ generatedAt: new Date().toISOString(), checks }, null, 2));
  console.log(JSON.stringify({ checks }, null, 2));
  console.log(`Report: ${jsonPath}`);
}

main().catch((e)=>{ console.error(e); process.exit(1); });
