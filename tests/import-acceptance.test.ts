/** P0-G formal import acceptance (offline, no DB, no migration). */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { allVerifiedCells, findCellConflicts } from "../src/domain/eligibility/verified-standards";

const DRAFT = path.join(process.cwd(), "data", "research", "p5r", "verified-score-standards.draft.sql");
const draft = () => fs.readFileSync(DRAFT, "utf8");

describe("import payload integrity (90 cells = 18 keys x 5 standards)", () => {
  it("code module holds all year/subject keys with 5 values each", () => {
    const cells = allVerifiedCells();
    expect(cells.size).toBe(18);
    let values = 0;
    for (const r of cells.values()) {
      expect(r).toHaveLength(5);
      values += r.length;
    }
    expect(values).toBe(90);
  });
  it("same key with different values conflicts (never silently skipped)", () => {
    const incoming = allVerifiedCells();
    const same = new Map(incoming);
    expect(findCellConflicts(same, incoming)).toEqual([]);
    const stale = new Map(incoming);
    stale.set("115|chinese", [1, 2, 3, 4, 5]);
    const conflicts = findCellConflicts(stale, incoming);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ year: 115, subject: "chinese" });
  });
  it("unknown keys are inserts, not conflicts", () => {
    expect(findCellConflicts(new Map(), allVerifiedCells())).toEqual([]);
  });
});

describe("migration draft honesty (structural)", () => {
  it("keys grain, scale guard and no destructive statements", () => {
    const sql = draft();
    expect(sql).toMatch(/UNIQUE \(year, exam_type, subject\)/);
    expect(sql).toMatch(/CHECK \(scale = 'gsat-15'\)/);
    expect(sql).toMatch(/evidence_level IN \('values','file','imported'\)/);
    expect(sql).not.toMatch(/UPDATE\s+score_statistics/i);
    expect(sql).not.toMatch(/DELETE\s+FROM/i);
    expect(sql).toMatch(/DROP TABLE verified_score_standards/);
  });
  it("admits pending file evidence (SHA nullable, checklist present)", () => {
    const sql = draft();
    expect(sql).toMatch(/source_sha256\s+TEXT,/);
    expect(sql).toMatch(/0\/3|BLOCKED|PRE-IMPORT CHECKLIST/);
  });
});
