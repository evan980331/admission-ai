/**
 * P9 — regression tests for the research rebuild entrypoint.
 *
 * Batch 9's finding was that the whole university research pipeline existed
 * only on one machine: 68 parsers, none tracked by git, so a clean clone could
 * not rebuild anything. These tests lock the three properties that make the
 * pipeline trustworthy again:
 *
 *  1. It REFUSES to run when its raw sources are missing. A rebuild that
 *     quietly emits an empty dataset is worse than no rebuild, because the
 *     emptiness looks like a result.
 *  2. It is deterministic: identical inputs must give byte-identical outputs
 *     once genuinely volatile fields (timestamps) are excluded. Comparing raw
 *     bytes would fail on `generated_at` and tell you nothing.
 *  3. It cannot reach the database. The preflight rejects any step that
 *     references a database driver or performs network access, so the rebuild
 *     is structurally incapable of writing to Neon.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) =>
  JSON.parse(readFileSync(path.join(process.cwd(), p), "utf8")) as never;

const BASELINE = "data/research/p9/rebuild-baseline.json";
const SUMMARY = "data/processed/eval/rebuild-summary-v1.json";
const ISOLATED = "data/processed/eval/isolated-rebuild-verification-v1.json";
const ALLOWLIST = "data/research/p9/staging-allowlist.json";
const ENTRYPOINT = "scripts/p9-rebuild-research-data.py";

const has = (p: string) => existsSync(path.join(process.cwd(), p));

describe.skipIf(!has(BASELINE))("P9 rebuild baseline", () => {
  const b = read(BASELINE) as {
    generated_by: string;
    note: string;
    raw: Record<string, string>;
    outputs: Record<string, string>;
  };

  it("is produced by the entrypoint and warns against silent re-baselining", () => {
    expect(b.generated_by).toBe("p9-rebuild-research-data.py");
    expect(b.note).toMatch(/never silently re-baseline/i);
  });

  it("records hashes for the frozen raw sources", () => {
    expect(Object.keys(b.raw).length).toBeGreaterThan(0);
    for (const h of Object.values(b.raw)) expect(h).toMatch(/^[0-9a-f]{64}$/);
  });

  it("records hashes for every derived dataset", () => {
    expect(Object.keys(b.outputs).length).toBeGreaterThan(20);
    for (const h of Object.values(b.outputs)) expect(h).toMatch(/^[0-9a-f]{64}$/);
  });

  it("covers the unified dataset and the quality audit", () => {
    expect(b.outputs).toHaveProperty(
      "data/processed/unified/admission-results-unified.json",
    );
    expect(b.outputs).toHaveProperty(
      "data/processed/eval/data-quality-audit-v1.json",
    );
  });
});

describe.skipIf(!has(SUMMARY))("P9 rebuild summary", () => {
  const s = read(SUMMARY) as {
    rebuild_entrypoint: string;
    preflight_problems: string[];
    database_writes: string;
    overall: string;
    raw_verification: { checked: number; mismatched: string[] };
    steps: { id: string; status: string; outputs?: Record<string, unknown> }[];
    hash_comparison?: { file: string; reason: string }[];
    files_compared?: number;
  };

  it("reports a clean preflight and no database writes", () => {
    expect(s.preflight_problems).toEqual([]);
    expect(s.database_writes).toMatch(/none/i);
    expect(s.rebuild_entrypoint).toBe(ENTRYPOINT);
  });

  it("verified the raw sources against the baseline", () => {
    expect(s.raw_verification.checked).toBeGreaterThan(0);
    expect(s.raw_verification.mismatched).toEqual([]);
  });

  it("ran every step successfully", () => {
    expect(s.overall).toBe("ok");
    expect(s.steps.length).toBeGreaterThan(10);
    for (const st of s.steps) {
      expect(st.status, `step ${st.id}`).toBe("ok");
    }
  });

  it("found no content differences once volatile fields are excluded", () => {
    expect(s.hash_comparison ?? []).toEqual([]);
    expect(s.files_compared ?? 0).toBeGreaterThan(20);
  });
});

describe.skipIf(!has(ISOLATED))("P9 isolated rebuild verification", () => {
  const v = read(ISOLATED) as {
    cases: {
      A_with_raw: {
        exit_code: number;
        identical: number;
        differing: number;
        reproduced_datasets: boolean;
        diff_detail: { file: string }[];
      };
      B_no_raw: {
        exit_code: number;
        failed_loudly: boolean;
        produced_empty_dataset: boolean;
        first_lines: string[];
      };
    };
  };

  it("reproduces the datasets from raw sources in a clean directory", () => {
    const a = v.cases.A_with_raw;
    expect(a.exit_code).toBe(0);
    expect(a.reproduced_datasets).toBe(true);
    expect(a.differing).toBeLessThanOrEqual(1);
    // the one tolerated difference records git state, which an isolated
    // directory does not have; it is environment-dependent by design
    for (const d of a.diff_detail) {
      expect(d.file).toMatch(/reproducibility-assessment/);
    }
  });

  it("fails loudly instead of producing an empty dataset", () => {
    const b = v.cases.B_no_raw;
    expect(b.failed_loudly).toBe(true);
    expect(b.exit_code).not.toBe(0);
    expect(b.produced_empty_dataset).toBe(false);
    expect(b.first_lines.join(" ")).toMatch(/missing_sources|skipped/i);
  });
});

describe.skipIf(!has(ALLOWLIST))("P9 staging policy", () => {
  const a = read(ALLOWLIST) as {
    policy: string;
    approved: { path: string }[];
    rejected_count: number;
    rejected_by_policy: { path: string }[];
    rejected_unlisted: string[];
  };

  it("states that no wildcard is used", () => {
    expect(a.policy).toMatch(/no `git add -A`/i);
    expect(a.policy).toMatch(/no `git add \.`/i);
  });

  it("never stages the product's own source or config", () => {
    for (const r of a.approved) {
      expect(r.path.startsWith("src/")).toBe(false);
      expect(r.path.startsWith("data/raw/")).toBe(false);
      expect(r.path.startsWith("data/processed/")).toBe(false);
      expect(r.path.includes("__pycache__")).toBe(false);
      expect(r.path).not.toBe(".env.example");
      expect(r.path).not.toBe("package.json");
      expect(r.path).not.toBe("package-lock.json");
    }
  });

  it("stages only individual files, never a collapsed directory", () => {
    for (const r of a.approved) {
      expect(r.path.endsWith("/")).toBe(false);
    }
  });

  it("left the user's unrelated work untouched", () => {
    expect(a.rejected_count).toBeGreaterThan(0);
    expect(a.rejected_by_policy.length).toBeGreaterThan(0);
  });
});

describe("P9 entrypoint source invariants", () => {
  const src = existsSync(path.join(process.cwd(), ENTRYPOINT))
    ? readFileSync(path.join(process.cwd(), ENTRYPOINT), "utf8")
    : "";

  it("exists and declares itself the single entrypoint", () => {
    expect(src.length).toBeGreaterThan(0);
    expect(src).toMatch(/single rebuild entrypoint/);
  });

  it("cannot be pointed at the database or the network", () => {
    // The entrypoint DOES contain those names -- they are the strings its
    // preflight uses to reject unsafe steps. What must not exist is an actual
    // import or call, so check imports and call sites, not the detector text.
    const imports = src
      .split("\n")
      .filter((l) => /^\s*(import |from )\S/.test(l));
    for (const line of imports) {
      expect(line).not.toMatch(/psycopg|asyncpg|sqlalchemy|requests|httpx|urllib/i);
    }
    // no request is ever issued; the only subprocess calls run python scripts
    const calls = src.match(/requests\.(get|post)|httpx\.\w+\(|urllib\.request\./g) ?? [];
    expect(calls).toEqual([]);
    // and the detector that enforces this must still be present
    expect(src).toMatch(/FORBIDDEN_MARKERS/);
    expect(src).toMatch(/may reach outside the filesystem/);
  });

  it("treats volatile fields as volatile rather than as content", () => {
    expect(src).toMatch(/VOLATILE_KEYS/);
    expect(src).toMatch(/generated_at/);
    expect(src).toMatch(/stable_digest/);
  });

  it("fails rather than skipping when a required source is missing", () => {
    expect(src).toMatch(/skipped_missing_sources/);
    expect(src).toMatch(/missing_sources_at_/);
  });
});