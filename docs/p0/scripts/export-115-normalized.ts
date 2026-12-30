/**
 * P0-A: export 115 child-row source data for gen-child-rebuild-sql.py.
 *
 * Run INSIDE the desktop repo checkout (where the gitignored raw HTML lives):
 *   cp <p0-work>/scripts/export-115-normalized.ts scripts/
 *   npx tsx scripts/export-115-normalized.ts
 * Reads data/raw/official/115/application/departments/115_<code>.htm (2206),
 * re-parses with the repo's own parser (same path as normalize-admission-115.ts
 * gate), and writes normalized-115.json = [{schoolCode, departmentCode, records}]
 * where records is toDbRecords() output. No DB connection, no writes to raw/.
 *
 * NOTE on 001012 drift: re-parse yields 3 second_stage_items (official page),
 * while the frozen DB had 55 (duplicate-import drift). This export is the
 * official-page truth; the rebuild therefore produces 4228-52=4176 stage2 rows
 * for 115 if the gate childTotals were DB-sourced, NOT 4231. Decide before
 * loading; do not silently "fix" either side. See reports/116-reconciliation.md.
 */
import fs from "node:fs";
import path from "node:path";
import { parseDetailHtml } from "../src/data/importers/official/application115/detail/parser";
import { fromDetailRecord } from "../src/domain/admission/fromDetail";
import { toDbRecords } from "../src/domain/admission/toDbRecords";

const dir = path.join(process.cwd(), "data", "raw", "official", "115", "application", "departments");
const out: unknown[] = [];
const failures: string[] = [];

for (const f of fs.readdirSync(dir).sort()) {
  const m = f.match(/^115_(\d{6})\.htm$/);
  if (!m) continue;
  const code = m[1];
  try {
    const html = fs.readFileSync(path.join(dir, f), "utf8");
    const parsed = parseDetailHtml(html, { sourceUrl: `local-file:115_${code}.htm`, dataVersion: "p0-rebuild" });
    const { canonical } = fromDetailRecord(parsed.record);
    out.push({ schoolCode: code.slice(0, 3), departmentCode: code, records: toDbRecords(canonical) });
  } catch (e) {
    failures.push(`${code}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

fs.writeFileSync("normalized-115.json", JSON.stringify({ generatedAt: new Date().toISOString(), count: out.length, failures, records: out }, null, 1));
console.log(`exported ${out.length} records, failures ${failures.length} -> normalized-115.json`);
if (failures.length) console.log(failures.join("\n"));
