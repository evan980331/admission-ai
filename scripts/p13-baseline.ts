/**
 * P13.0 — Baseline reconciliation (read-only).
 *
 * Compares what is on disk against what is in the database, for:
 *   115 / 116 detail HTML + meta  vs department_admissions
 *   111-114 source PNGs + OCR JSON vs p12-ocr state.json
 * and writes data/research/p13-completion/baseline.{md,json}.
 *
 * No DB writes. No file changes outside data/research/p13-completion/.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const { Client } = pg;
const OUT_DIR = path.join(process.cwd(), "data", "research", "p13-completion");
const YEARS = [111, 112, 113, 114];

interface MetaInfo {
  code: string;
  sourceUrl: string | null;
  sha256: string | null;
  capturedAt: string | null;
  parserVersion: string | null;
}

function readDetailDir(year: number) {
  const dir = path.join(process.cwd(), "data", "raw", "official", String(year), "application", "departments");
  const htmCodes = new Set<string>();
  const metas = new Map<string, MetaInfo>();
  if (!fs.existsSync(dir)) return { htmCodes, metas, dir, exists: false };
  for (const f of fs.readdirSync(dir)) {
    const htm = f.match(new RegExp(`^${year}_(\\d{6})\\.htm$`));
    if (htm) htmCodes.add(htm[1]);
    if (f.endsWith(".htm.meta.json")) {
      const code = (f.match(new RegExp(`^${year}_(\\d{6})\\.htm\\.meta\\.json$`)) ?? [])[1];
      if (!code) continue;
      try {
        const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
        metas.set(code, {
          code,
          sourceUrl: j.sourceUrl ?? null,
          sha256: j.sha256 ?? null,
          capturedAt: j.capturedAt ?? null,
          parserVersion: j.parserVersion ?? null,
        });
      } catch {
        /* unreadable meta is reported by absence */
      }
    }
  }
  return { htmCodes, metas, dir, exists: true };
}

function ocrInventory(year: number) {
  const dir = path.join(process.cwd(), "data", "raw", "official", String(year), "apply-sieve", "report");
  const out = { year, dirExists: fs.existsSync(dir), png: [] as string[], ocr: [] as string[], totalLines: 0, totalWords: 0, emptyOcr: 0 };
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith(".png")) out.png.push(f.replace(/\.png$/, ""));
    if (f.endsWith(".ocr.json")) {
      const stem = f.replace(/\.ocr\.json$/, "");
      out.ocr.push(stem);
      try {
        const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
        const blocks = Array.isArray(j) ? j : [];
        let lines = 0;
        let words = 0;
        for (const b of blocks) {
          lines += Array.isArray(b?.lines) ? b.lines.length : 0;
          words += Array.isArray(b?.words) ? b.words.length : 0;
        }
        out.totalLines += lines;
        out.totalWords += words;
        if (lines === 0 && words === 0) out.emptyOcr++;
      } catch {
        out.emptyOcr++;
      }
    }
  }
  return out;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }
  const client = new Client({ connectionString: url });
  await client.connect();

  const q = async (sql: string, params: any[] = []) => (await client.query(sql, params)).rows;

  const dbCounts = {
    schools: Number((await q(`SELECT count(*)::int n FROM schools`))[0].n),
    departments: Number((await q(`SELECT count(*)::int n FROM departments`))[0].n),
    admissionsByYear: await q(`SELECT year, count(*)::int n FROM department_admissions GROUP BY 1 ORDER BY 1`),
    nullsByYear: await q(`
      SELECT year, count(*)::int total,
        count(*) FILTER (WHERE source_url IS NULL)::int url_null,
        count(*) FILTER (WHERE source_html_sha256 IS NULL)::int sha_null,
        count(*) FILTER (WHERE parser_version IS NULL)::int parser_null,
        count(*) FILTER (WHERE quality_status IS NULL)::int quality_null,
        count(*) FILTER (WHERE source_id IS NULL)::int source_null
      FROM department_admissions GROUP BY 1 ORDER BY 1`),
    testSchools: await q(`SELECT school_code, name FROM schools WHERE school_code LIKE '%TEST%' ORDER BY 1`),
    testAdmissions: await q(`
      SELECT s.school_code, d.department_code, da.year, da.source_id, da.quality_status
      FROM department_admissions da
      JOIN departments d ON d.id = da.department_id
      JOIN schools s ON s.id = d.school_id
      WHERE s.school_code LIKE '%TEST%' ORDER BY da.year`),
    importRuns: await q(`SELECT id, academic_year, status, records_processed, data_version FROM data_import_runs ORDER BY started_at`),
    sourceRecords: await q(`SELECT source_name, academic_year, status, research_only FROM source_records`),
    rowLinksByYear: await q(`
      SELECT da.year, count(*)::int n FROM row_source_links l
      JOIN department_admissions da ON da.id = l.row_id GROUP BY 1 ORDER BY 1`),
    children: await q(`
      SELECT da.year,
        (SELECT count(*)::int FROM screening_subject_rules x JOIN department_admissions a ON a.id=x.admission_id WHERE a.year=da.year) rules,
        (SELECT count(*)::int FROM second_stage_items x JOIN department_admissions a ON a.id=x.admission_id WHERE a.year=da.year) stage2,
        (SELECT count(*)::int FROM review_requirements x JOIN department_admissions a ON a.id=x.admission_id WHERE a.year=da.year) review,
        (SELECT count(*)::int FROM tech_screening_groups x JOIN department_admissions a ON a.id=x.admission_id WHERE a.year=da.year) tech_groups,
        (SELECT count(*)::int FROM apcs_requirements x JOIN department_admissions a ON a.id=x.admission_id WHERE a.year=da.year) apcs,
        (SELECT count(*)::int FROM special_requirements x JOIN department_admissions a ON a.id=x.admission_id WHERE a.year=da.year) special
      FROM (SELECT DISTINCT year FROM department_admissions) da ORDER BY da.year`),
  };

  // ---- per-year HTML/meta vs DB diff ----
  const detail: Record<string, any> = {};
  for (const year of [115, 116]) {
    const { htmCodes, metas, dir, exists } = readDetailDir(year);
    const dbCodesRows = await q(
      `SELECT d.department_code code FROM department_admissions da
       JOIN departments d ON d.id = da.department_id WHERE da.year = $1`, [year]);
    const dbCodes = new Set(dbCodesRows.map((r: any) => r.code));
    const inFileNotDb = [...htmCodes].filter((c) => !dbCodes.has(c)).sort();
    const inDbNotFile = [...dbCodes].filter((c) => !htmCodes.has(c)).sort();
    const metaMissing = [...htmCodes].filter((c) => !metas.has(c)).sort();
    detail[String(year)] = {
      dir,
      dirExists: exists,
      htm: htmCodes.size,
      meta: metas.size,
      db: dbCodes.size,
      inFileNotDb: { count: inFileNotDb.length, codes: inFileNotDb },
      inDbNotFile: { count: inDbNotFile.length, codes: inDbNotFile },
      metaMissing: { count: metaMissing.length, codes: metaMissing },
    };
  }

  // ---- historical OCR inventory ----
  const ocr = YEARS.map(ocrInventory);
  let state: any = null;
  const statePath = path.join(process.cwd(), "data", "research", "p12-ocr", "state.json");
  if (fs.existsSync(statePath)) {
    state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  }
  const stateStems = new Set<string>(
    Object.values(state?.completedImages ?? {}).map((v: any) => String(v.stem)),
  );
  const ocrRecon = ocr.map((o) => {
    const disk = new Set(o.ocr);
    const missing = o.png.filter((s) => !disk.has(s));
    const stateOnly = [...stateStems].filter((s) => s.startsWith(`${o.year}_`) && !disk.has(s));
    const stateCompleted = [...stateStems].filter((s) => s.startsWith(`${o.year}_`)).length;
    return {
      year: o.year,
      png: o.png.length,
      ocr: o.ocr.length,
      emptyOcr: o.emptyOcr,
      totalLines: o.totalLines,
      totalWords: o.totalWords,
      stateCompleted,
      missing: { count: missing.length, stems: missing.sort() },
      stateClaimsCompletedButNoArtifact: { count: stateOnly.length, stems: stateOnly.sort() },
    };
  });
  const remaining = ocrRecon.reduce((n, o) => n + o.missing.count, 0);

  await client.end();

  const report = {
    generatedAt: new Date().toISOString(),
    dbCounts,
    detail,
    ocr: ocrRecon,
    ocrRemainingImages: remaining,
    p12State: state
      ? {
          pipelineVersion: state.version,
          completedBatches: state.completedBatches?.length ?? 0,
          completedImages: Object.keys(state.completedImages ?? {}).length,
        }
      : null,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "baseline.json"), JSON.stringify(report, null, 2));

  const md: string[] = [];
  md.push("# P13.0 Baseline reconciliation", "", `Generated: ${report.generatedAt}`, "");
  md.push("## DB counts", "", "| year | admissions | url NULL | sha NULL | parser NULL | quality NULL | source NULL |", "|---|---|---|---|---|---|---|");
  for (const r of dbCounts.nullsByYear as any[]) {
    md.push(`| ${r.year} | ${r.total} | ${r.url_null} | ${r.sha_null} | ${r.parser_null} | ${r.quality_null} | ${r.source_null} |`);
  }
  md.push("", "## Child table coverage", "", "| year | rules | stage2 | review | tech groups | apcs | special |", "|---|---|---|---|---|---|---|");
  for (const r of dbCounts.children as any[]) {
    md.push(`| ${r.year} | ${r.rules} | ${r.stage2} | ${r.review} | ${r.tech_groups} | ${r.apcs} | ${r.special} |`);
  }
  md.push("", "## Detail HTML/meta vs DB", "");
  for (const year of ["115", "116"]) {
    const d = detail[year];
    md.push(`### ${year}`, "", `- disk: ${d.htm} htm / ${d.meta} meta (dir ${d.dirExists ? "exists" : "MISSING"})`,
      `- DB: ${d.db} rows`, `- in file, not in DB: ${d.inFileNotDb.count}`,
      `  - ${d.inFileNotDb.codes.join(", ") || "(none)"}`,
      `- in DB, not in file: ${d.inDbNotFile.count}`,
      `  - ${d.inDbNotFile.codes.join(", ") || "(none)"}`,
      `- htm without meta: ${d.metaMissing.count}`, "");
  }
  md.push("## Historical OCR inventory", "", "| year | PNG | pipeline-completed | OCR JSON on disk | missing (disk) | state-only |", "|---|---|---|---|---|---|");
  for (const o of ocrRecon) {
    md.push(`| ${o.year} | ${o.png} | ${o.stateCompleted} | ${o.ocr} | ${o.missing.count} | ${o.stateClaimsCompletedButNoArtifact.count} |`);
  }
  md.push("", `- PNGs without an OCR JSON artifact in data/raw/official/*/apply-sieve/report: **${remaining}**.`,
    "- Note: `scripts/p12/batch-ocr.mjs` processes images in memory and writes evidence/completeness rows to the DB; it does not persist per-image OCR JSON under batches/. `pipeline-completed` (from state.json) is therefore the authoritative OCR progress, and the DB coverage tables are the authoritative output.");
  if (report.p12State) {
    md.push(`- p12 state.json claims ${report.p12State.completedImages} images across ${report.p12State.completedBatches} batches (pipeline ${report.p12State.pipelineVersion}); disk artifacts differ — see state-only column.`);
  }
  md.push("", "### OCR missing stems", "");
  for (const o of ocrRecon) {
    if (o.missing.count) md.push(`- ${o.year} (${o.missing.count}): ${o.missing.stems.join(", ")}`);
  }
  md.push("", "## Provenance infrastructure", "",
    `- source_records: ${dbCounts.sourceRecords.length}`,
    `- row_source_links by year: ${(dbCounts.rowLinksByYear as any[]).map((r) => `${r.year}=${r.n}`).join(", ") || "(none)"}`,
    `- data_import_runs: ${dbCounts.importRuns.length}`, "");
  md.push("## TEST fixtures present in formal tables", "");
  for (const r of dbCounts.testAdmissions as any[]) {
    md.push(`- ${r.year} ${r.school_code}/${r.department_code} source_id=${r.source_id ?? "NULL"} quality=${r.quality_status ?? "NULL"}`);
  }
  md.push("", "## Notes", "",
    "- 116 index has 2,240 codes; 44 captured pages are CAC 404; the rest of the difference is the 78 never-captured pages (see 116-index-reconciliation.md).",
    "- All numbers above are read-only observations; no writes were performed by this script.",
    "");
  fs.writeFileSync(path.join(OUT_DIR, "baseline.md"), md.join("\n"));
  console.log(JSON.stringify({ admissionsByYear: dbCounts.admissionsByYear, detail: { y115: detail["115"], y116: detail["116"] }, ocrRemaining: remaining, ocr: ocrRecon.map((o) => ({ year: o.year, png: o.png, ocr: o.ocr, missing: o.missing.count })) }, null, 2));
  console.log(`report: ${path.join(OUT_DIR, "baseline.md")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
