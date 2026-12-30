/**
 * P13.A — provenance / evidence-chain backfill (dry-run by default).
 *
 * A1 115: source_url, source_html_sha256, parser_version, source_captured_at,
 *         acquisition_method from data/raw/official/115/.../*.meta.json
 * A2 116: source_url (and the same fields where still null) from its meta files
 * A3 115: one source_records entry + row_source_links for every official row
 * A4     data_import_runs: book the historical 115 / 116 loads using the
 *         actual created_at range of the rows (no invented timestamps)
 * A5     TEST fixtures: quarantine-mark (never delete), point at the
 *         research_only seed source when source_id is null
 *
 * Only rows whose column is NULL are written (COALESCE), so re-running is a
 * no-op. Nothing is deleted. Run without --apply for a diff summary.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const { Client } = pg;
const APPLY = process.argv.includes("--apply");

interface MetaRow {
  code: string;
  sourceUrl: string | null;
  sha256: string | null;
  capturedAt: string | null;
  parserVersion: string | null;
  acquisitionMethod: string | null;
}

function readMetas(year: number): MetaRow[] {
  const dir = path.join(process.cwd(), "data", "raw", "official", String(year), "application", "departments");
  const out: MetaRow[] = [];
  for (const f of fs.readdirSync(dir)) {
    const m = f.match(new RegExp(`^${year}_(\\d{6})\\.htm\\.meta\\.json$`));
    if (!m) continue;
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      out.push({
        code: m[1],
        sourceUrl: j.sourceUrl ?? null,
        sha256: j.sha256 ?? null,
        capturedAt: j.capturedAt ?? null,
        parserVersion: j.parserVersion ?? null,
        acquisitionMethod: j.acquisitionMethod ?? null,
      });
    } catch {
      /* unreadable meta is left out and reported by the counts */
    }
  }
  return out;
}

function manifestHash(rows: MetaRow[]): string {
  const lines = rows
    .map((r) => `${r.code}:${r.sha256 ?? ""}`)
    .sort()
    .join("\n");
  return crypto.createHash("sha256").update(lines).digest("hex");
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }
  const client = new Client({ connectionString: url });
  await client.connect();

  const metas115 = readMetas(115);
  const metas116 = readMetas(116);
  console.log(`metas: 115=${metas115.length} 116=${metas116.length} mode=${APPLY ? "apply" : "dry-run"}`);

  const q = async (sql: string, params: any[] = []) => (await client.query(sql, params)).rows;

  const before = {
    y115: (await q(`SELECT count(*)::int total,
        count(*) FILTER (WHERE source_url IS NULL)::int url_null,
        count(*) FILTER (WHERE source_html_sha256 IS NULL)::int sha_null,
        count(*) FILTER (WHERE parser_version IS NULL)::int parser_null,
        count(*) FILTER (WHERE source_captured_at IS NULL)::int cap_null
      FROM department_admissions WHERE year = 115`))[0],
    y116: (await q(`SELECT count(*)::int total,
        count(*) FILTER (WHERE source_url IS NULL)::int url_null,
        count(*) FILTER (WHERE source_html_sha256 IS NULL)::int sha_null,
        count(*) FILTER (WHERE parser_version IS NULL)::int parser_null,
        count(*) FILTER (WHERE source_captured_at IS NULL)::int cap_null
      FROM department_admissions WHERE year = 116`))[0],
    links115: Number((await q(`SELECT count(*)::int n FROM row_source_links l JOIN department_admissions da ON da.id=l.row_id WHERE da.year=115`))[0].n),
    runs: Number((await q(`SELECT count(*)::int n FROM data_import_runs`))[0].n),
  };
  console.log("before:", JSON.stringify(before));

  async function backfillYear(year: number, metas: MetaRow[]) {
    const codes = metas.map((m) => m.code);
    const urls = metas.map((m) => m.sourceUrl);
    const shas = metas.map((m) => m.sha256);
    const parsers = metas.map((m) => m.parserVersion);
    const caps = metas.map((m) => m.capturedAt);
    const methods = metas.map((m) => m.acquisitionMethod);
    const sql = `
      UPDATE department_admissions da
      SET source_url         = COALESCE(da.source_url, s.url),
          source_html_sha256 = COALESCE(da.source_html_sha256, s.sha),
          parser_version     = COALESCE(da.parser_version, s.parser),
          source_captured_at = COALESCE(da.source_captured_at, s.cap::timestamptz),
          acquisition_method = COALESCE(da.acquisition_method, s.method),
          updated_at = now()
      FROM (
        SELECT unnest($1::text[]) AS code, unnest($2::text[]) AS url,
               unnest($3::text[]) AS sha, unnest($4::text[]) AS parser,
               unnest($5::text[]) AS cap, unnest($6::text[]) AS method
      ) s
      JOIN departments d ON d.department_code = s.code
      WHERE da.year = $7 AND da.department_id = d.id
        AND (da.source_url IS NULL OR da.source_html_sha256 IS NULL
             OR da.parser_version IS NULL OR da.source_captured_at IS NULL
             OR da.acquisition_method IS NULL)`;
    if (!APPLY) {
      const preview = await q(
        `SELECT count(*)::int n FROM department_admissions da JOIN departments d ON d.id = da.department_id
         WHERE da.year = $1 AND d.department_code = ANY($2::text[])
           AND (da.source_url IS NULL OR da.source_html_sha256 IS NULL
                OR da.parser_version IS NULL OR da.source_captured_at IS NULL
                OR da.acquisition_method IS NULL)`,
        [year, codes],
      );
      console.log(`[dry-run] ${year}: would update ${preview[0].n} rows`);
      return 0;
    }
    const res = await client.query(sql, [codes, urls, shas, parsers, caps, methods, year]);
    console.log(`[apply] ${year}: updated ${res.rowCount} rows`);
    return res.rowCount ?? 0;
  }

  async function ensureSourceRecord(year: number, metas: MetaRow[]) {
    const name = `CAC ${year} Detail Page`;
    const existing = await q(`SELECT id, content_hash FROM source_records WHERE source_name=$1 AND academic_year=$2`, [name, year]);
    if (existing.length > 0) {
      console.log(`source_records ${year}: exists ${existing[0].id}`);
      return existing[0].id as string;
    }
    const hash = manifestHash(metas);
    const sourceUrl = metas.find((m) => m.sourceUrl)?.sourceUrl ?? null;
    const parserVersion = metas.find((m) => m.parserVersion)?.parserVersion ?? null;
    if (!APPLY) {
      console.log(`[dry-run] source_records ${year}: would insert ${name} hash=${hash.slice(0, 12)}…`);
      return null;
    }
    const ins = await client.query(
      `INSERT INTO source_records
         (source_name, tier, source_url, academic_year, content_hash, parser_version,
          status, verification_level, import_approved, research_only, notes)
       VALUES ($1,'official',$2,$3,$4,$5,'rows_mapped','structural',TRUE,FALSE,$6)
       ON CONFLICT (source_name, academic_year, content_hash) DO UPDATE SET updated_at = now()
       RETURNING id`,
      [name, sourceUrl, year, hash, parserVersion,
       `P13 provenance backfill: manifest hash over ${metas.length} captured detail pages (code:sha256 sorted)`],
    );
    console.log(`[apply] source_records ${year}: ${ins.rows[0].id}`);
    return ins.rows[0].id as string;
  }

  async function linkRows(year: number, sourceId: string | null) {
    if (!sourceId) {
      const n = Number((await q(
        `SELECT count(*)::int n FROM department_admissions da JOIN departments d ON d.id=da.department_id
         JOIN schools s ON s.id=d.school_id WHERE da.year=$1 AND s.school_code NOT LIKE 'TEST%'`, [year]))[0].n);
      console.log(`[dry-run] row_source_links ${year}: would link ${n} official rows`);
      return;
    }
    const res = await client.query(
      `INSERT INTO row_source_links (row_id, table_name, source_id, verification_level, notes)
       SELECT da.id, 'department_admissions', $1, 'structural', 'P13 provenance backfill'
       FROM department_admissions da
       JOIN departments d ON d.id = da.department_id
       JOIN schools s ON s.id = d.school_id
       WHERE da.year = $2 AND s.school_code NOT LIKE 'TEST%'
       ON CONFLICT (row_id, table_name, source_id) DO NOTHING`,
      [sourceId, year],
    );
    console.log(`[apply] row_source_links ${year}: inserted ${res.rowCount}`);
  }

  async function bookImportRun(year: number) {
    const info = (await q(
      `SELECT count(*)::int n, min(created_at) AS started, max(created_at) AS finished,
              (SELECT source_id FROM department_admissions
                 WHERE year = $1 AND source_id IS NOT NULL
                 GROUP BY source_id ORDER BY count(*) DESC LIMIT 1) AS source_id,
              (SELECT parser_version FROM department_admissions
                 WHERE year = $1 AND parser_version IS NOT NULL
                 GROUP BY parser_version ORDER BY count(*) DESC LIMIT 1) AS parser_version,
              (SELECT dsv.data_version FROM department_admissions a
                 JOIN data_sources dsv ON dsv.id = a.source_id
                 WHERE a.year = $1 GROUP BY dsv.data_version ORDER BY count(*) DESC LIMIT 1) AS data_version
       FROM department_admissions WHERE year = $1`, [year]))[0];
    if (!info?.source_id) {
      console.log(`data_import_runs ${year}: no source to book against — skipped`);
      return;
    }
    const dup = await q(
      `SELECT id FROM data_import_runs WHERE academic_year=$1 AND source_id=$2 AND data_version IS NOT DISTINCT FROM $3`,
      [year, info.source_id, info.data_version],
    );
    if (dup.length > 0) {
      console.log(`data_import_runs ${year}: already booked (${dup[0].id})`);
      return;
    }
    if (!APPLY) {
      console.log(`[dry-run] data_import_runs ${year}: would book ${info.n} rows ${String(info.started).slice(0, 10)}..${String(info.finished).slice(0, 10)} source=${info.source_id} data_version=${info.data_version}`);
      return;
    }
    const ins = await client.query(
      `INSERT INTO data_import_runs
         (source_id, academic_year, started_at, finished_at, status,
          records_processed, records_inserted, records_updated, error_count,
          parser_version, data_version)
       VALUES ($1,$2,$3,$4,'succeeded',$5,$5,0,0,$6,$7) RETURNING id`,
      [info.source_id, year, info.started, info.finished, info.n, info.parser_version, info.data_version],
    );
    console.log(`[apply] data_import_runs ${year}: ${ins.rows[0].id} (booked from created_at range)`);
  }

  async function quarantineTestFixtures() {
    const rows = await q(
      `SELECT da.id, s.school_code, d.department_code, da.year, da.source_id, da.quality_status
       FROM department_admissions da
       JOIN departments d ON d.id = da.department_id
       JOIN schools s ON s.id = d.school_id
       WHERE s.school_code LIKE 'TEST%' ORDER BY da.year`);
    console.log(`TEST fixture rows: ${rows.length}`);
    for (const r of rows) console.log(`  ${r.year} ${r.school_code}/${r.department_code} source=${r.source_id ?? "NULL"} quality=${r.quality_status ?? "NULL"}`);
    const seed = await q(`SELECT id FROM data_sources WHERE source_name = 'p1-test-seed' LIMIT 1`);
    if (!APPLY) {
      console.log("[dry-run] would set quality_status='QUARANTINE', null_reason='test_fixture_not_official'"
        + `${seed.length ? ", and attach p1-test-seed where source_id IS NULL" : ""}`);
      return;
    }
    const res = await client.query(
      `UPDATE department_admissions da
       SET quality_status = 'QUARANTINE',
           null_reason = 'test_fixture_not_official',
           source_id = COALESCE(da.source_id, $1),
           updated_at = now()
       FROM departments d JOIN schools s ON s.id = d.school_id
       WHERE da.department_id = d.id AND s.school_code LIKE 'TEST%'`,
      [seed.length ? seed[0].id : null],
    );
    console.log(`[apply] TEST rows marked: ${res.rowCount}`);
  }

  try {
    if (APPLY) await client.query("BEGIN");
    await backfillYear(115, metas115);
    await backfillYear(116, metas116);
    const src115 = await ensureSourceRecord(115, metas115);
    await ensureSourceRecord(116, metas116);
    await linkRows(115, src115);
    const src116 = (await q(`SELECT id FROM source_records WHERE source_name='CAC 116 Detail Page' AND academic_year=116 LIMIT 1`))[0]?.id ?? null;
    await linkRows(116, src116);
    await bookImportRun(115);
    await bookImportRun(116);
    await quarantineTestFixtures();
    if (APPLY) {
      await client.query("COMMIT");
      console.log("committed");
    } else {
      console.log("dry-run complete (no writes)");
    }
  } catch (e) {
    if (APPLY) await client.query("ROLLBACK");
    throw e;
  }

  if (APPLY) {
    const after = {
      y115: (await q(`SELECT count(*)::int total,
          count(*) FILTER (WHERE source_url IS NULL)::int url_null,
          count(*) FILTER (WHERE source_html_sha256 IS NULL)::int sha_null,
          count(*) FILTER (WHERE parser_version IS NULL)::int parser_null,
          count(*) FILTER (WHERE source_captured_at IS NULL)::int cap_null
        FROM department_admissions WHERE year = 115`))[0],
      y116: (await q(`SELECT count(*)::int total,
          count(*) FILTER (WHERE source_url IS NULL)::int url_null,
          count(*) FILTER (WHERE source_html_sha256 IS NULL)::int sha_null,
          count(*) FILTER (WHERE parser_version IS NULL)::int parser_null,
          count(*) FILTER (WHERE source_captured_at IS NULL)::int cap_null
        FROM department_admissions WHERE year = 116`))[0],
      links115: Number((await q(`SELECT count(*)::int n FROM row_source_links l JOIN department_admissions da ON da.id=l.row_id WHERE da.year=115`))[0].n),
      runs: Number((await q(`SELECT count(*)::int n FROM data_import_runs`))[0].n),
    };
    console.log("after:", JSON.stringify(after));
  }
  await client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
