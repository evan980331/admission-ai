/**
 * P8 — regression tests for NCHU S1PassData integration and reproducibility.
 *
 * The tempting story here is "we added a new official source". That is not
 * what happened, and these tests exist to keep it that way:
 *
 *  1. S1PassData prints four COUNT columns and no score. It must never be
 *     described as supplying the 112-115 screening cut score, because two
 *     independent NCHU systems now agree that line is not published.
 *  2. It adds no new department-year rows. It corroborates existing S4-B
 *     numbers instead, so the unified row count must not move.
 *  3. 113 genuinely has no 報名人數 column. That must stay null with a
 *     reason and must never become 0.
 *  4. The source spells the threshold column with U+96E2/U+5CF6, not
 *     U+95BE/U+503C. Binding therefore has to accept what is printed.
 *  5. Some departments print their numbers on a different text line from
 *     their code and name; a parser that groups strictly by line loses them.
 *  6. The two 外加 columns are NOT stage1_passed_indigenous /
 *     stage1_passed_offshore and must not be mapped onto them.
 *  7. The 1,843 -> 1,795 loss stays an open gap with no invented cause.
 */
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) =>
  JSON.parse(readFileSync(path.join(process.cwd(), p), "utf8")) as never;

const COV = "data/processed/results/nchu-s1pass-coverage.json";
const XC = "data/processed/eval/nchu-s1pass-crosscheck-v1.json";
const LINEAGE = "data/processed/eval/data-lineage-manifest-v1.json";
const UNIFIED = "data/processed/unified/admission-results-unified.json";
const REG = "data/research/p4/source-registry.json";
const YEARS = [112, 113, 114, 115];

const has = (p: string) => existsSync(path.join(process.cwd(), p));

interface S1Record {
  admission_year: number;
  department_name_raw: string;
  department_code_raw: string | null;
  applicants: number | null;
  passed: number | null;
  passed_indigenous_extra: number | null;
  passed_threshold_extra: number | null;
  applicants_absent_in_source: boolean;
  source_fields: Record<string, number | null>;
  source_url: string;
  source_sha256?: string;
  document_page: number;
  parser_version: string;
}

interface YearDoc {
  source_file: string;
  source_sha256: string;
  source_url: string;
  parser_version: string;
  column_binding: Record<string, number | "absent_in_source">;
  record_count: number;
  records: S1Record[];
}

interface Coverage {
  explicitly_absent: string[];
  not_comparable_note: string;
  fields: string[];
  years: Record<string, {
    status: string;
    sha256?: string;
    pages?: number;
    title_year?: number;
    title_year_matches_file?: boolean;
    records?: number;
    departments?: number;
    with_applicants?: number;
    column_binding?: Record<string, unknown>;
  }>;
  totals: { years_parsed: number; records: number };
}

describe.skipIf(!has(COV))("P8 NCHU S1PassData parsing", () => {
  const cov = read(COV) as Coverage;

  it("parses all four years and hashes every source file", () => {
    expect(cov.totals.years_parsed).toBe(4);
    for (const y of YEARS) {
      const v = cov.years[String(y)];
      expect(v.status, `year ${y}`).toBe("ok");
      expect(v.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(v.records).toBeGreaterThan(40);
      expect(v.departments).toBe(v.records);
    }
  });

  it("takes the academic year from the document title, not the filename", () => {
    for (const y of YEARS) {
      const v = cov.years[String(y)];
      expect(v.title_year).toBe(y);
      expect(v.title_year_matches_file).toBe(true);
    }
  });

  it("never claims the file supplies a screening cut score", () => {
    expect(cov.explicitly_absent).toContain("stage1_cut_score");
    for (const y of YEARS) {
      const doc = read(`data/processed/results/nchu-s1pass-${y}.json`) as YearDoc;
      for (const r of doc.records) {
        // every stored field is a count or null; nothing is a score
        for (const v of Object.values(r.source_fields)) {
          if (v !== null) expect(Number.isInteger(v)).toBe(true);
        }
        expect(JSON.stringify(r.source_fields)).not.toMatch(/cut|score|界線/);
      }
    }
  });

  it("leaves 113 applicants null instead of backfilling zero", () => {
    const v113 = cov.years["113"];
    expect(v113.column_binding?.applicants).toBe("absent_in_source");
    const doc = read("data/processed/results/nchu-s1pass-113.json") as YearDoc;
    expect(doc.records.length).toBeGreaterThan(0);
    for (const r of doc.records) {
      expect(r.applicants).toBeNull();
      expect(r.applicants_absent_in_source).toBe(true);
    }
  });

  it("binds columns by header label for every parsed year", () => {
    for (const y of YEARS) {
      const doc = read(`data/processed/results/nchu-s1pass-${y}.json`) as YearDoc;
      // the stage-1 pass count must always bind
      expect(typeof doc.column_binding.passed).toBe("number");
      for (const r of doc.records) {
        expect(r.passed).not.toBeNull();
        expect(r.passed).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("keeps provenance on every record", () => {
    for (const y of YEARS) {
      const doc = read(`data/processed/results/nchu-s1pass-${y}.json`) as YearDoc;
      expect(doc.source_sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(doc.source_url).toMatch(/^https:\/\/recruit\.nchu\.edu\.tw\//);
      expect(doc.parser_version).toMatch(/^p8-parse-nchu-s1pass-/);
      for (const r of doc.records) {
        expect(r.source_url).toMatch(/^https:\/\/recruit\.nchu\.edu\.tw\//);
        expect(r.department_name_raw).toBeTruthy();
        expect(r.admission_year).toBe(y);
        expect(r.document_page).toBeGreaterThan(0);
      }
    }
  });

  it("keeps the two 外加 columns as their own concepts", () => {
    expect(cov.not_comparable_note).toMatch(/not the same population/i);
    const doc = read("data/processed/results/nchu-s1pass-114.json") as YearDoc;
    for (const r of doc.records) {
      if (r.passed_indigenous_extra !== null) {
        expect(r.passed_indigenous_extra).not.toBeGreaterThan(r.passed as number);
      }
      if (r.passed_threshold_extra !== null) {
        expect(r.passed_threshold_extra).not.toBeGreaterThan(r.passed as number);
      }
    }
  });
});

describe.skipIf(!has(XC))("P8 S1PassData vs S4-B cross-check", () => {
  const xc = read(XC) as {
    per_year: Record<string, {
      matched_by_name: number;
      passed_compared: number;
      passed_agree: number;
      applicants_compared: number;
      applicants_agree: number;
      only_in_s1passdata: number;
      agreement_rate_passed: number | null;
    }>;
    totals: Record<string, number>;
    cut_score_status: { state: string; changed_this_batch: boolean };
    match_key_reason: string;
  };

  it("agrees with the independent NCHU system on every compared value", () => {
    expect(xc.totals.passed_agree).toBe(xc.totals.passed_compared);
    expect(xc.totals.applicants_agree).toBe(xc.totals.applicants_compared);
    expect(xc.totals.passed_compared).toBeGreaterThan(150);
  });

  it("introduces no department that S4-B did not already have", () => {
    // if this ever becomes non-zero, the unified dataset would need new rows
    expect(xc.totals.only_in_s1pass).toBe(0);
  });

  it("matches departments by name because codes are renumbered yearly", () => {
    expect(xc.match_key_reason).toMatch(/renumber/i);
  });

  it("leaves the cut-score gap open rather than reclassifying it", () => {
    expect(xc.cut_score_status.state).toBe("not_public");
    expect(xc.cut_score_status.changed_this_batch).toBe(false);
  });
});

describe.skipIf(!has(LINEAGE))("P8 lineage records the zero-row impact", () => {
  const m = read(LINEAGE) as {
    datasets: Record<string, Record<string, unknown>>;
    unresolved_provenance_gap: { status: string; conclusion: string };
  };

  it("states explicitly that this source added no unified rows", () => {
    const d = m.datasets.nchu_s1pass as {
      records_final: number;
      unified_dataset_impact: { new_rows: number; new_values: number; reason: string };
    };
    expect(d.records_final).toBeGreaterThan(0);
    expect(d.unified_dataset_impact.new_rows).toBe(0);
    expect(d.unified_dataset_impact.new_values).toBe(0);
    expect(d.unified_dataset_impact.reason).toMatch(/corroboration/i);
  });

  it("keeps the 1,843 -> 1,795 gap unresolved", () => {
    expect(m.unresolved_provenance_gap.status).toBe("unresolved_provenance_gap");
    expect(m.unresolved_provenance_gap.conclusion).toMatch(
      /cannot be reconstructed/i,
    );
  });
});

describe.skipIf(!has(REG))("P8 source registry is honest about the new entry", () => {
  const reg = read(REG) as {
    entries: { parser?: string; cut_score_status?: string;
      unified_dataset_impact?: string; cross_check?: Record<string, unknown> }[];
    batch_updated: { new_sources: { new_rows_in_unified: number; state: string }[] };
  };

  it("registers the parser and refuses to claim a cut score", () => {
    const e = reg.entries.find((x) => x.parser === "scripts/p8-parse-nchu-s1pass.py");
    expect(e).toBeDefined();
    expect(e?.cut_score_status).toBe("not_public");
    expect(e?.unified_dataset_impact).toMatch(/no new rows/i);
  });

  it("records the batch impact as zero new unified rows", () => {
    const s = reg.batch_updated.new_sources[0];
    expect(s.new_rows_in_unified).toBe(0);
  });
});

describe.skipIf(!has(UNIFIED))("P8 unified dataset did not move", () => {
  const u = read(UNIFIED) as { rows: unknown[]; coverage: { rows_total: number } };

  it("keeps the same total as Batch 7 delivered", () => {
    // B7 ended at 3,057. If this changes, the change must be explained by a
    // real data event, not by this source silently adding rows.
    expect(u.coverage.rows_total).toBe(3057);
    expect(u.rows.length).toBe(3057);
  });
});

const REPRO = "data/processed/eval/reproducibility-assessment-v1.json";

describe.skipIf(!has(REPRO))("P8 reproducibility assessment", () => {
  const r = read(REPRO) as {
    no_git_mutations_performed: boolean;
    current_state: {
      tracked_python_parsers: number;
      research_parsers_on_disk: number;
      research_parsers_untracked: string[];
    };
    determinism_check: Record<string, {
      identical: boolean;
      exit_code: number;
      sha256_before: string | null;
    }>;
    findings: { id: string; severity: string; not_fixed_because?: string }[];
    proposed_plan: { step: number; requires: string }[];
    explicitly_not_done: string[];
  };

  it("records that no git mutation was performed", () => {
    expect(r.no_git_mutations_performed).toBe(true);
    expect(r.explicitly_not_done.join(" ")).toMatch(/no git add, commit/i);
  });

  // Batch 9 committed the pipeline. The invariant that must hold now is not
  // "all parsers are tracked" -- the one-off investigation scripts were
  // deliberately left out -- but the precise one: every script the rebuild
  // entrypoint depends on IS tracked, so a clean clone can run the pipeline.
  it("tracks every script the rebuild entrypoint depends on", async () => {
    const entry = path.join(process.cwd(), "scripts/p9-rebuild-research-data.py");
    const srcText = readFileSync(entry, "utf8");
    const names = [...srcText.matchAll(/"script":\s*"([^"]+\.py)"/g)].map(
      (m) => m[1],
    );
    expect(names.length).toBeGreaterThan(10);
    const tracked = (
      await execFileSync("git", ["ls-files", "scripts"], { cwd: process.cwd() })
    )
      .toString()
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const missing = names.filter((n) => !tracked.includes("scripts/" + n));
    expect(missing, "rebuild steps whose script is not in git").toEqual([]);
  });

  it("keeps the one-off parsers out of the commit but still lists them", () => {
    // ~24 pipeline parsers are tracked; the rest are one-off investigation
    // scripts that stay out of git on purpose. They must remain visible in the
    // report rather than being silently dropped.
    expect(r.current_state.tracked_python_parsers).toBeGreaterThanOrEqual(20);
    expect(r.current_state.research_parsers_untracked.length).toBeGreaterThan(0);
    expect(
      r.current_state.research_parsers_untracked.length,
    ).toBeLessThanOrEqual(r.current_state.research_parsers_on_disk);
  });

  it("proves the parsers are deterministic from the frozen raw sources", () => {
    const entries = Object.values(r.determinism_check);
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) {
      expect(e.exit_code).toBe(0);
      expect(e.sha256_before).toMatch(/^[0-9a-f]{64}$/);
      expect(e.identical).toBe(true);
    }
  });

  it("proposes a fix without having applied one", () => {
    expect(r.proposed_plan.length).toBeGreaterThanOrEqual(3);
    // every step that changes something must say what it needs; the final
    // step deliberately requires nothing because it preserves the status quo
    const mutating = r.proposed_plan.filter(
      (p) => !/^nothing/i.test(p.requires),
    );
    expect(mutating.length).toBeGreaterThanOrEqual(2);
    for (const p of mutating) {
      expect(p.requires).toMatch(/commit|code change/i);
    }
    expect(r.proposed_plan.some((p) => /^nothing/i.test(p.requires))).toBe(true);
  });
});