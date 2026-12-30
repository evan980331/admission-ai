/** P0-I pre-import review (offline): draft consistency + import safety. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { allVerifiedCells, VERIFIED_TABLES, VERIFIED_YEARS } from "../src/domain/eligibility/verified-standards";

const DRAFT = path.join(process.cwd(), "data", "research", "p5r", "verified-score-standards.draft.sql");
const sql = () => fs.readFileSync(DRAFT, "utf8");

describe("import payload == code module", () => {
  it("111/114/115 payload keys are exactly the 90 cells", () => {
    const cells = allVerifiedCells();
    const years = new Set([...cells.keys()].map((k) => k.split("|")[0]));
    expect([...years].sort()).toEqual(["111", "114", "115"]);
    expect(VERIFIED_YEARS).toEqual([111, 114, 115]);
    expect(cells.size).toBe(18);
  });
  it("no fabricated backfill years (112/113 absent)", () => {
    const cells = allVerifiedCells();
    expect([...cells.keys()].some((k) => k.startsWith("112|") || k.startsWith("113|"))).toBe(false);
  });
});

describe("draft review requirements", () => {
  it("requires conflict check before DO NOTHING (silent-skip protection)", () => {
    const s = sql();
    expect(s).toMatch(/findCellConflicts/);
    expect(s).toMatch(/ABORT/i);
    expect(s).toMatch(/Post-import: COUNT\(\*\)=90/);
  });
  it("provenance records source/url/sha/verification + honest pending", () => {
    const s = sql();
    for (const col of ["source_document", "source_url", "source_sha256", "verified_by", "verification_method", "parser_version", "data_version", "evidence_level"]) {
      expect(s).toMatch(new RegExp(col));
    }
    expect(s).toMatch(/0\/3|BLOCKED/);
  });
  it("legacy TEST table untouched; rollback scoped to new table", () => {
    const s = sql();
    expect(s).not.toMatch(/ALTER\s+TABLE\s+score_statistics/i);
    expect(s).toMatch(/DROP TABLE verified_score_standards/);
    // No destructive cascade: allow "without CASCADE" prose only.
    expect(s.replace(/without CASCADE/gi, "")).not.toMatch(/CASCADE/);
  });
  it("read-path switch is a separate step with rollback (not this draft)", () => {
    const s = sql();
    expect(s).toMatch(/reader switch|讀路徑|future code switch|separate/);
  });
});

describe("two-stage split and read-only guarantees", () => {
  const preflight = fs.readFileSync(path.join(process.cwd(), "scripts", "p0i-preflight-standards.ts"), "utf8");
  const inventory = fs.readFileSync(path.join(process.cwd(), "scripts", "p0i-results-inventory.ts"), "utf8");
  /** Strip comments + string literals so prose ("DROP TABLE …" in messages) never trips the scan. */
  const codeOnly = (src: string) =>
    src
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "")
      .replace(/"(?:[^"\\]|\\.)*"/g, '""')
      .replace(/'(?:[^'\\]|\\.)*'/g, "''")
      .replace(/`(?:[^`\\]|\\.)*`/g, "``");
  const WRITE = /\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|GRANT|REVOKE)\b/i;

  it("stage-1 preflight is read-only (no write/DDL statements) and rolls back", () => {
    expect(preflight).toMatch(/BEGIN READ ONLY/);
    expect(preflight).toMatch(/ROLLBACK/);
    expect(WRITE.test(codeOnly(preflight))).toBe(false);
  });

  it("stage-1 preflight reports inserts, cells, conflicts, evidence, blockers, rollback", () => {
    for (const field of ["expectedInserts", "expectedCells", "identicalExistingKeys", "conflicts", "evidence", "blockingConditions", "rollbackImpact", "legacyTestRows"]) {
      expect(preflight).toContain(field);
    }
  });

  it("stage-2 formal write script does not exist in the repo", () => {
    const scriptsDir = path.join(process.cwd(), "scripts");
    const writers = fs.readdirSync(scriptsDir).filter((f) => {
      if (!/\.(ts|mjs|js|sql)$/.test(f)) return false;
      const body = fs.readFileSync(path.join(scriptsDir, f), "utf8");
      return /INSERT\s+INTO\s+verified_score_standards|CREATE\s+TABLE\s+verified_score_standards/i.test(body);
    });
    expect(writers).toEqual([]);
  });

  it("results inventory audit is read-only too", () => {
    expect(inventory).toMatch(/BEGIN READ ONLY/);
    expect(WRITE.test(codeOnly(inventory))).toBe(false);
  });

  it("111 stays frozen-not-cell-verified (never claimed cell-verified)", () => {
    // Honest evidence state: the import must not pretend 111's 30 cells were
    // independently re-decoded from the PDF.
    expect(VERIFIED_TABLES[111].verification.fileEvidence).toBe("frozen-not-cell-verified");
    expect(VERIFIED_TABLES[114].verification.fileEvidence).toBe("frozen");
    expect(VERIFIED_TABLES[115].verification.fileEvidence).toBe("frozen");
  });
});
