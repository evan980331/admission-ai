/**
 * P2 — export the first-stage screening RULE dataset (no results, no writes).
 *
 * Sources:
 *   115 (official, CAC 校系分則): read-only from Neon inside BEGIN READ ONLY,
 *        joined across department_admissions / screening_subject_rules /
 *        screening_sequences / second_stage_items. Rolled back, never committed.
 *   111-114 (third_party): local research TSV dumps already in the workdir
 *        (data/research/p5r/acquired/<source>/records.json). These stay
 *        third_party forever — the manifest forbids promotion.
 *
 * Output: data/processed/rules/application-rules-<year>.json
 *
 * Hard rules honoured here:
 *   * rules_only: nothing in this file is an admission RESULT.
 *   * null stays missing; '' / '--' / 0 are never merged.
 *   * every record carries source_type + verification_status + raw text.
 *   * no INSERT/UPDATE/DELETE; the DB session is read-only and rolled back.
 *
 * Usage: npx tsx scripts/p2-export-rules.ts
 */
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const ROOT = process.cwd();
const EXPORTER_VERSION = "p2-export-rules-v1.0.0";
const OUT_DIR = path.join(ROOT, "data", "processed", "rules");

const THIRD_PARTY: Record<string, string> = {
  "111": "cac-111-sieve-results",
  "112": "cac-112-sieve-results",
  "113": "cac-113-sieve-results",
  "114": "university-tw-114-results",
  "115": "university-tw-115-full",
};

export type VerificationStatus =
  | "verified_result"
  | "partial_result"
  | "rules_only"
  | "not_public"
  | "source_unresolved"
  | "parse_failed";

export interface RuleRecord {
  admission_year: number;
  admission_channel: "application";
  school_code: string | null;
  school_name: string | null;
  department_code: string;
  department_name: string | null;
  variant_index: number | null;
  quota: number | null;
  quota_missing_reason: string | null;
  /** Announced screening rules. NEVER a result. */
  checks: Array<{ subject: string | null; requirement: string | null; raw: string | null }>;
  rates: Array<{ subject: string | null; multiplier: number | null; raw: string | null }>;
  over_quota_rules: Array<{ position: number; subjects: string | null; description: string; raw: string }>;
  tie_break_rules: Array<{ position: number; subjects: string | null; description: string; raw: string }>;
  second_stage_items: Array<{ position: number; name: string; weight: string | null; raw: string }>;
  source_type: "official" | "third_party";
  source_name: string;
  source_url: string | null;
  data_type: "screening_rule";
  verification_status: VerificationStatus;
  raw_fields: Record<string, unknown>;
  missing_reason: string | null;
  notes: string | null;
}

function blankToNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const t = String(value).trim();
  if (t === "" || t === "--" || t === "---" || t === "-----" || t === "*") return null;
  return t;
}

async function exportOfficial115(): Promise<{ records: RuleRecord[]; meta: Record<string, unknown> }> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    return { records: [], meta: { skipped: "DATABASE_URL not configured" } };
  }
  const client = new Client({ connectionString: url });
  const records: RuleRecord[] = [];
  let meta: Record<string, unknown> = {};
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const sql = `
      SELECT da.id::text AS admission_id,
             da.year,
             da.quota,
             d.department_code,
             d.name AS department_name,
             s.school_code,
             s.name AS school_name
      FROM department_admissions da
      JOIN departments d ON d.id = da.department_id
      JOIN schools s ON s.id = d.school_id
      WHERE da.year = 115
      ORDER BY d.department_code
    `;
    const headers = await client.query(sql);
    const rules = await client.query(
      `SELECT admission_id::text AS aid, position, subject, requirement, multiplier::text AS multiplier, source_text
         FROM screening_subject_rules ORDER BY admission_id, position`,
    );
    const seqs = await client.query(
      `SELECT admission_id::text AS aid, kind, position, subjects, description, source_text
         FROM screening_sequences ORDER BY admission_id, kind, position`,
    );
    const stage2 = await client.query(
      `SELECT admission_id::text AS aid, position, name, weight, source_text
         FROM second_stage_items ORDER BY admission_id, position`,
    );

    const byAid = new Map<string, typeof rules.rows>();
    for (const r of rules.rows) {
      const list = byAid.get(r.aid) ?? [];
      list.push(r);
      byAid.set(r.aid, list);
    }
    const seqByAid = new Map<string, typeof seqs.rows>();
    for (const r of seqs.rows) {
      const list = seqByAid.get(r.aid) ?? [];
      list.push(r);
      seqByAid.set(r.aid, list);
    }
    const s2ByAid = new Map<string, typeof stage2.rows>();
    for (const r of stage2.rows) {
      const list = s2ByAid.get(r.aid) ?? [];
      list.push(r);
      s2ByAid.set(r.aid, list);
    }

    for (const h of headers.rows) {
      const deptRules = byAid.get(h.admission_id) ?? [];
      const deptSeqs = seqByAid.get(h.admission_id) ?? [];
      const deptS2 = s2ByAid.get(h.admission_id) ?? [];
      records.push({
        admission_year: 115,
        admission_channel: "application",
        school_code: h.school_code,
        school_name: h.school_name,
        department_code: h.department_code,
        department_name: h.department_name,
        variant_index: null,
        quota: typeof h.quota === "number" ? h.quota : Number(h.quota),
        quota_missing_reason: h.quota === null ? "not_published" : null,
        checks: deptRules.map((r) => ({
          subject: r.subject,
          requirement: blankToNull(r.requirement),
          raw: r.source_text,
        })),
        rates: deptRules
          .filter((r) => r.multiplier !== null && r.multiplier !== undefined)
          .map((r) => ({
            subject: r.subject,
            multiplier: Number(r.multiplier),
            raw: r.source_text,
          })),
        over_quota_rules: deptSeqs
          .filter((r) => r.kind === "over_quota")
          .map((r) => ({
            position: r.position,
            subjects: blankToNull(r.subjects),
            description: r.description,
            raw: r.source_text,
          })),
        tie_break_rules: deptSeqs
          .filter((r) => r.kind === "tie_break")
          .map((r) => ({
            position: r.position,
            subjects: blankToNull(r.subjects),
            description: r.description,
            raw: r.source_text,
          })),
        second_stage_items: deptS2.map((r) => ({
          position: r.position,
          name: r.name,
          weight: blankToNull(r.weight),
          raw: r.source_text,
        })),
        source_type: "official",
        source_name: "cac-115-application-detail",
        source_url: "https://www.cac.edu.tw/apply115/system/ColQry_115xappLyfOrStu_Azd5gP29/TotalGsdShow.htm",
        data_type: "screening_rule",
        verification_status: "rules_only",
        raw_fields: {},
        missing_reason: null,
        notes: "rule text only; no outcome data in this dataset",
      });
    }
    meta = {
      dept_headers: headers.rows.length,
      screening_subject_rules: rules.rows.length,
      screening_sequences: seqs.rows.length,
      second_stage_items: stage2.rows.length,
    };
    await client.query("ROLLBACK");
  } finally {
    await client.end();
  }
  return { records, meta };
}

function exportThirdParty(year: string): { records: RuleRecord[]; meta: Record<string, unknown> } {
  const sourceName = THIRD_PARTY[year];
  const dir = path.join(ROOT, "data", "research", "p5r", "acquired", sourceName);
  const recPath = path.join(dir, "records.json");
  const manPath = path.join(dir, "manifest.json");
  if (!fs.existsSync(recPath)) return { records: [], meta: { skipped: `missing ${recPath}` } };
  const doc = JSON.parse(fs.readFileSync(recPath, "utf8")) as {
    research_only: boolean;
    candidates: Array<Record<string, unknown>>;
  };
  const manifest = fs.existsSync(manPath)
    ? (JSON.parse(fs.readFileSync(manPath, "utf8")) as Record<string, unknown>)
    : {};

  const records: RuleRecord[] = doc.candidates.map((c) => {
    const raw = (c.raw ?? {}) as Record<string, string>;
    const checks = ["chinese", "english", "math_a", "math_b", "social", "science", "eng_listen"]
      .map((k) => ({ key: k, value: raw[`check_${k}`] ?? "" }))
      .filter((x) => String(x.value).trim() !== "")
      .map((x) => ({ subject: x.key, requirement: blankToNull(String(x.value)), raw: String(x.value) }));
    const rates = ["chinese", "english", "math_a", "math_b", "social", "science", "combined"]
      .map((k) => ({ key: k, value: raw[`rate_${k}`] ?? "" }))
      .filter((x) => String(x.value).trim() !== "")
      .map((x) => ({
        subject: x.key,
        multiplier: Number(String(x.value).trim()) || null,
        raw: String(x.value),
      }));
    const filters = ((c.filters ?? []) as unknown[])
      .filter((f) => f !== null && f !== undefined && String(f).trim() !== "")
      .map((f) => String(f));

    const hasRule = checks.length + rates.length + filters.length > 0;
    return {
      admission_year: Number(year),
      admission_channel: "application" as const,
      school_code: (c.schoolKey as string) ?? null,
      school_name: blankToNull(raw.school_name ?? null),
      department_code: String(c.depKey ?? ""),
      department_name: blankToNull((c.depName as string) ?? raw.dep_name ?? null),
      variant_index: typeof c.variantIndex === "number" ? c.variantIndex : null,
      quota: raw.enrollment !== undefined && String(raw.enrollment).trim() !== ""
        ? Number(String(raw.enrollment).trim()) || null
        : null,
      quota_missing_reason: raw.enrollment === undefined || String(raw.enrollment).trim() === ""
        ? "not_in_source"
        : null,
      checks,
      rates,
      over_quota_rules: [],
      tie_break_rules: [],
      second_stage_items: [],
      source_type: "third_party" as const,
      source_name: sourceName,
      source_url: (manifest.sourceUrl as string) ?? null,
      data_type: "screening_rule" as const,
      verification_status: hasRule ? ("rules_only" as const) : ("parse_failed" as const),
      raw_fields: raw,
      missing_reason: hasRule ? null : "no_rule_text_in_source_row",
      notes:
        `filters(raw, order-preserved)=${JSON.stringify(filters)}; ` +
        "third_party aggregator gsat.fingertipsuniverse.com — never official, never a result",
    };
  });

  return {
    records,
    meta: {
      source: sourceName,
      source_url: manifest.sourceUrl ?? null,
      source_sha256: manifest.sha256 ?? null,
      tier: manifest.tier ?? null,
      rows: records.length,
    },
  };
}

function summarise(records: RuleRecord[]) {
  const withChecks = records.filter((r) => r.checks.length > 0).length;
  const withRates = records.filter((r) => r.rates.length > 0).length;
  const withQuota = records.filter((r) => r.quota !== null).length;
  const withOverQuota = records.filter((r) => r.over_quota_rules.length > 0).length;
  const withTieBreak = records.filter((r) => r.tie_break_rules.length > 0).length;
  const withStage2 = records.filter((r) => r.second_stage_items.length > 0).length;
  const codes = new Set(records.map((r) => `${r.department_code}#${r.variant_index ?? 1}`));
  return {
    rows: records.length,
    unique_department_codes: codes.size,
    with_checks: withChecks,
    with_rates: withRates,
    with_quota: withQuota,
    with_over_quota_rules: withOverQuota,
    with_tie_break_rules: withTieBreak,
    with_second_stage_items: withStage2,
    parse_failed: records.filter((r) => r.verification_status === "parse_failed").length,
    coverage_checks: records.length ? withChecks / records.length : 0,
    coverage_quota: records.length ? withQuota / records.length : 0,
  };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const report: Record<string, unknown> = {
    dataset: "application-screening-rules",
    research_only: true,
    data_type: "screening_rule",
    exporter_version: EXPORTER_VERSION,
    warning: "RULES ONLY. This dataset contains no admission results.",
    years: {},
  };

  const official = await exportOfficial115();
  for (const year of ["111", "112", "113", "114", "115"]) {
    const isOfficial = year === "115";
    const { records, meta } = isOfficial ? official : exportThirdParty(year);
    const payload = {
      dataset: "application-screening-rules",
      research_only: true,
      admission_year: Number(year),
      admission_channel: "application",
      data_type: "screening_rule",
      verification_status: "rules_only" as VerificationStatus,
      source_type: isOfficial ? "official" : "third_party",
      source_meta: meta,
      exporter_version: EXPORTER_VERSION,
      summary: summarise(records),
      records,
    };
    const outPath = path.join(OUT_DIR, `application-rules-${year}.json`);
    fs.writeFileSync(outPath, JSON.stringify(payload, null, 1), "utf8");
    (report.years as Record<string, unknown>)[year] = {
      source_type: isOfficial ? "official" : "third_party",
      source_meta: meta,
      summary: summarise(records),
      output: path.relative(ROOT, outPath).replace(/\\/g, "/"),
    };
  }

  fs.writeFileSync(
    path.join(OUT_DIR, "rules-coverage.json"),
    JSON.stringify(report, null, 1),
    "utf8",
  );
  console.log(JSON.stringify(report.years, null, 1));
}

void main();