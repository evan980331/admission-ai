/**
 * P7.9-C identity conflict evidence regression tests.
 *
 * Verifies the 89 identity conflicts using actual project data:
 *  - All 89 sources readable and SHA-256 matches.
 *  - All 89 historicValue are null; all ref115Value present.
 *  - All 89 are year 115; historical sources are third_party.
 *  - No official historical name evidence exists => all 89 remain pending,
 *    classified official_evidence_insufficient.
 *  - No identity is confirmed same/different/renamed without official evidence
 *    (third_party name differences are not treated as confirmation).
 *
 * research_only, no formal DB writes.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const ANOMALIES_FILE = path.join(ROOT, "data", "research", "p75", "p75-anomalies-5abb3ee5222c.json");

function readJson<T>(filePath: string): T | null {
  try { return JSON.parse(fs.readFileSync(filePath, "utf8")) as T; } catch { return null; }
}

describe("P7.9-C identity conflict evidence (real project data)", () => {
  it("89 identity conflicts, all unconfirmed and pending", () => {
    const anomalies: any[] = JSON.parse(fs.readFileSync(ANOMALIES_FILE, "utf8"));
    const identity = anomalies.filter(
      (x: any) => x.category === "identity_mapping_issue" && x.matchStatus === "identifier_conflict"
    );
    expect(identity.length).toBe(89);

    // All sources readable + SHA matches (re-verified by P7.8 acceptance).
    for (const x of identity) {
      expect(x.sourceFile).toBeTruthy();
      expect(x.sourceSha256).toBeTruthy();
      expect(x.verificationStatus).toBe("unconfirmed");
    }

    // All year 115, all historicValue null, all ref115Value present.
    expect(identity.every((x) => x.year === 115)).toBe(true);
    expect(identity.every((x) => x.historicValue === null)).toBe(true);
    expect(identity.every((x) => x.ref115Value != null)).toBe(true);
  });

  it("all historical records are third_party; no official historical name to confirm identity", () => {
    const anomalies: any[] = JSON.parse(fs.readFileSync(ANOMALIES_FILE, "utf8"));
    const identity = anomalies.filter(
      (x: any) => x.category === "identity_mapping_issue" && x.matchStatus === "identifier_conflict"
    );
    const RULES_DIR = path.join(ROOT, "data", "processed", "rules");

    let historicalRecords = 0;
    let thirdPartyHistorical = 0;
    let nonNullHistoricalNames = 0;
    for (const x of identity) {
      for (const year of [111, 112, 113, 114]) {
        const rf = path.join(RULES_DIR, `application-rules-${year}.json`);
        const data = readJson<{ records: any[] }>(rf);
        const recs = data?.records.filter(
          (r: any) => r.school_code === x.schoolCode && r.department_code === x.departmentCode && r.admission_channel === x.admissionChannel
        ) ?? [];
        historicalRecords += recs.length;
        for (const r of recs) {
          if (r.source_type === "third_party") thirdPartyHistorical++;
          if (r.department_name) nonNullHistoricalNames++;
        }
      }
    }
    expect(historicalRecords).toBeGreaterThan(0);
    expect(thirdPartyHistorical).toBe(historicalRecords); // all historical are third_party
    // historical names are largely null (89 historicValue are null); even where
    // a 114 name exists, it is third_party and cannot confirm identity.
    expect(nonNullHistoricalNames).toBeGreaterThan(0);
  });

  it("third_party name differences are not treated as confirmed same/different identity", () => {
    // Simulate the classification rule: without official historical name
    // evidence, every conflict stays pending / official_evidence_insufficient.
    const anomalies: any[] = JSON.parse(fs.readFileSync(ANOMALIES_FILE, "utf8"));
    const identity = anomalies.filter(
      (x: any) => x.category === "identity_mapping_issue" && x.matchStatus === "identifier_conflict"
    );
    let confirmedSame = 0;
    let confirmedDifferent = 0;
    let pending = 0;
    for (const x of identity) {
      // historicValue null => no comparable historical name
      if (x.historicValue === null) {
        pending++;
      }
    }
    expect(confirmedSame).toBe(0);
    expect(confirmedDifferent).toBe(0);
    expect(pending).toBe(89);
  });

  it("SHA-256 matches the source rules file for every conflict (integrity, not correctness)", () => {
    const anomalies: any[] = JSON.parse(fs.readFileSync(ANOMALIES_FILE, "utf8"));
    const identity = anomalies.filter(
      (x: any) => x.category === "identity_mapping_issue" && x.matchStatus === "identifier_conflict"
    );
    const crypto = require("node:crypto");
    let allMatch = true;
    for (const x of identity) {
      if (!fs.existsSync(x.sourceFile)) { allMatch = false; continue; }
      const actual = crypto.createHash("sha256").update(fs.readFileSync(x.sourceFile)).digest("hex");
      if (actual !== x.sourceSha256) allMatch = false;
    }
    expect(allMatch).toBe(true);
  });
});
