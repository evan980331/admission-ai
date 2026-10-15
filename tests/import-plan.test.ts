/** Import planner: verified-only preview, no invention, read-only guard. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertReadOnly, planPreview, type PreviewRow } from "../src/data/sieve/import-plan";

const row = (p: Partial<PreviewRow>): PreviewRow => ({
  year: 114, depKey: "008012", subject: "math_a", requirement: "後標", multiplier: 3,
  threshold: "數A=8", sequenceNo: 1, rawText: "數A=8", bucket: "cac_verified",
  tier: "official", kind: "human_confirmed",
  sourceId: "11111111-1111-1111-1111-111111111111", fileSha256: "abc",
  ...p,
});
const maps = () => ({
  deptIds: new Map([["008012", "d1"]]),
  programIds: new Map([["114", "p1"]]),
});

describe("planPreview", () => {
  it("emits preview only for verified buckets", () => {
    const r = planPreview([row({}), row({ bucket: "utw_only_unverified" }), row({ bucket: "inconsistent" })], maps().deptIds, maps().programIds);
    expect(r.statements).toHaveLength(1);
    expect(r.skipped).toBe(2);
    expect(r.statements[0]).toMatch(/INSERT INTO historical_screening_rules/);
    expect(r.statements[0]).toMatch(/ON CONFLICT DO NOTHING/);
  });
  it("refuses third-party tiers and unmapped codes without inventing", () => {
    const r = planPreview(
      [row({ tier: "third_party" }), row({ depKey: "009999" }), row({ depKey: "008012", subject: "math_a" })],
      maps().deptIds, maps().programIds,
    );
    expect(r.statements).toHaveLength(1);
    expect(r.issues.map((i) => i.reason)).toEqual(
      expect.arrayContaining([expect.stringMatching(/not importable/), expect.stringMatching(/unmapped/)]),
    );
  });
  it("detects duplicate preview keys", () => {
    const r = planPreview([row({}), row({})], maps().deptIds, maps().programIds);
    expect(r.statements).toHaveLength(1);
    expect(r.issues.some((i) => /duplicate/.test(i.reason))).toBe(true);
  });
  it("escapes single quotes in literals", () => {
    const r = planPreview([row({ rawText: "o'clock" })], maps().deptIds, maps().programIds);
    expect(r.statements[0]).toMatch(/o''clock/);
  });
});

describe("assertReadOnly", () => {
  it("passes SELECT/WITH, refuses writes", () => {
    expect(() => assertReadOnly("SELECT 1")).not.toThrow();
    expect(() => assertReadOnly("  with x as (select 1) select * from x")).not.toThrow();
    for (const s of ["INSERT INTO t VALUES (1)", "UPDATE t SET a=1", "DELETE FROM t", "DROP TABLE t", "ALTER TABLE t ADD c INT", "TRUNCATE t"]) {
      expect(() => assertReadOnly(s)).toThrow(/refusing/);
    }
  });
});

describe("migration draft", () => {
  it("stays out of db/migrations and keeps safety properties", () => {
    const draft = path.join(process.cwd(), "data", "research", "p5r", "migration-008-draft.sql");
    expect(fs.existsSync(draft)).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "db", "migrations", "008-historical-screening-rules.sql"))).toBe(false);
    const sql = fs.readFileSync(draft, "utf8");
    expect(sql).toMatch(/PENDING AUTHORIZATION/);
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS historical_screening_rules/);
    expect(sql).toMatch(/UNIQUE \(year, department_id, program_id, subject, sequence_no\)/);
    expect(sql).not.toMatch(/^\s*(DROP|DELETE FROM|TRUNCATE|ALTER)\b/im);
  });
});
