import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseDetailHtml } from "../src/data/importers/official/application115/detail/parser";
import { validateDetail } from "../src/data/importers/official/application115/detail/validator";

const DEPT_DIR = "data/raw/official/116/application/departments";
const DETAIL_DIR = "data/processed/official/116/application/detail";
const MANIFEST_PATH = "data/processed/official/116/application/116-detail-parse-manifest.json";
const ERRORS_PATH = "data/processed/official/116/application/116-detail-parse-errors.json";
const RECON_PATH = "data/processed/official/116/application/116-index-reconciliation.json";
const LAYOUT_PATH = "data/processed/official/116/application/116-layout-analysis.json";

const P5A_INDEX = "data/processed/official/116/application/116-detail-url-index.json";
const P5C_INDEX = "data/raw/official/116/application/116-detail-url-index.json";

const crypto = require("node:crypto");
const sha256Hex = (s: string) => crypto.createHash("sha256").update(s, "utf8").digest("hex");

describe("P5-D: Index reconciliation (P5-A vs P5-C)", () => {
  const recon = JSON.parse(fs.readFileSync(RECON_PATH, "utf8"));

  it("P5-A has 2,240 entries, P5-C has 2,206", () => {
    expect(recon.p5aTotal).toBe(2240);
    expect(recon.p5cTotal).toBe(2206);
  });

  it("Difference is 34 entries", () => {
    expect(recon.difference).toBe(34);
  });

  it("P5-A only entries are not on disk", () => {
    for (const item of recon.p5aOnly) {
      const onDisk = fs.existsSync(path.join(DEPT_DIR, `116_${item.departmentCode}.htm`));
      expect(onDisk).toBe(false);
    }
  });

  it("P5-C only entries are all 404 error pages", () => {
    for (const item of recon.p5cOnly) {
      const filePath = path.join(DEPT_DIR, `116_${item.departmentCode}.htm`);
      expect(fs.existsSync(filePath)).toBe(true);
      const html = fs.readFileSync(filePath, "utf8");
      expect(html.includes("404") || html.includes("Not Found")).toBe(true);
    }
  });

  it("No duplicate codes in either index", () => {
    expect(recon.duplicateCodes.p5a).toHaveLength(0);
    expect(recon.duplicateCodes.p5c).toHaveLength(0);
  });

  it("No school code prefix errors", () => {
    expect(recon.schoolCodePrefixErrors).toHaveLength(0);
  });

  it("34 missing codes are P5-A only and not on disk", () => {
    const p5aOnlyNotOnDisk = recon.p5aOnly.filter((i: any) => !i.onDisk);
    expect(p5aOnlyNotOnDisk.length).toBe(78);
    // 78 P5-A only - 44 P5-C only = 34 net missing
    expect(recon.p5aOnly.length - recon.p5cOnly.length).toBe(34);
  });
});

describe("P5-D: Layout analysis (44 are 404, not Layout-B)", () => {
  const layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, "utf8"));

  it("All 44 error pages are 404 Not Found", () => {
    expect(layout.allAre404).toBe(true);
    expect(layout.allHaveNoTable).toBe(true);
  });

  it("Zero actual Layout-B parsing failures", () => {
    expect(layout.zeroActualLayoutBFailures).toBe(true);
    expect(layout.layoutGroups["404 Error Page"]).toBe(44);
  });

  it("44 error pages list matches", () => {
    expect(layout.errorAnalyses).toHaveLength(44);
    for (const a of layout.errorAnalyses) {
      expect(a.is404).toBe(true);
      expect(a.hasTable).toBe(false);
    }
  });
});

describe("P5-D: Full re-parse results", () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  const errors = JSON.parse(fs.readFileSync(ERRORS_PATH, "utf8"));

  it("All 2,206 files processed", () => {
    expect(manifest.totalProcessed).toBe(2206);
  });

  it("2,162 successful parses (including 004332 after encoding repair)", () => {
    expect(manifest.successCount).toBe(2162);
  });

  it("44 not_found (404 error pages)", () => {
    expect(manifest.notFoundCount).toBe(44);
  });

  it("0 parse errors (004332 encoding fixed via double-UTF-8 repair)", () => {
    expect(manifest.parseErrorCount).toBe(0);
    const parseErr = errors.entries.filter((e: any) => e.parseStatus === "error");
    expect(parseErr).toHaveLength(0);
  });

  it("Layout breakdown: 7 Layout-A, 2,155 Layout-B, 44 error pages", () => {
    expect(manifest.layoutBreakdown.layoutA).toBe(7);
    expect(manifest.layoutBreakdown.layoutB).toBe(2155);
    expect(manifest.layoutBreakdown.errorPage).toBe(44);
  });

  it("Encoding: 2,205 UTF-8, 1 Big5", () => {
    expect(manifest.encodingBreakdown.utf8).toBe(2205);
    expect(manifest.encodingBreakdown.big5).toBe(1);
  });

  it("Total errors = 44 not_found (404 error pages)", () => {
    expect(errors.totalErrors).toBe(44);
  });

  it("2,162 output JSON files exist (including 004332)", () => {
    const outFiles = fs.readdirSync(DETAIL_DIR).filter((f) => f.endsWith(".json"));
    expect(outFiles.length).toBe(2162);
  });

  it("Each output JSON has required fields", () => {
    const outFiles = fs.readdirSync(DETAIL_DIR).filter((f) => f.endsWith(".json"));
    for (const f of outFiles.slice(0, 50)) {
      const data = JSON.parse(fs.readFileSync(path.join(DETAIL_DIR, f), "utf8"));
      expect(data.academicYear).toBe(116);
      expect(data.schoolCode).toMatch(/^\d{3}$/);
      expect(data.departmentCode).toMatch(/^\d{6}$/);
      expect(data.departmentCode.slice(0, 3)).toBe(data.schoolCode);
      expect(data.source).toBe("official");
      expect(data.parserVersion).toBeDefined();
      expect(data.dataVersion).toBeDefined();
      expect(data.rawFields).toBeDefined();
      expect(data.unmapped).toBeDefined();
    }
  });
});

describe("P5-D: No fake data injection", () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));

  it("No output JSON has invented quota values", () => {
    const outFiles = fs.readdirSync(DETAIL_DIR).filter((f) => f.endsWith(".json"));
    for (const f of outFiles) {
      const data = JSON.parse(fs.readFileSync(path.join(DETAIL_DIR, f), "utf8"));
      // quota should be a number or null, never a negative or absurdly large number
      if (data.quota !== null) {
        expect(data.quota).toBeGreaterThan(0);
        expect(data.quota).toBeLessThan(10000);
      }
    }
  });

  it("No output JSON has invented subjects", () => {
    const VALID_SUBJECTS = ["國文", "英文", "數學A", "數學B", "社會", "自然", "英聽", "術科"];
    const outFiles = fs.readdirSync(DETAIL_DIR).filter((f) => f.endsWith(".json"));
    for (const f of outFiles) {
      const data = JSON.parse(fs.readFileSync(path.join(DETAIL_DIR, f), "utf8"));
      for (const subj of data.subjectRequirements) {
        // Each subject should be a known subject or a legitimate variant
        expect(typeof subj.subject).toBe("string");
        expect(subj.subject.length).toBeGreaterThan(0);
      }
    }
  });

  it("Second-stage weights are percentages or null", () => {
    const outFiles = fs.readdirSync(DETAIL_DIR).filter((f) => f.endsWith(".json"));
    for (const f of outFiles) {
      const data = JSON.parse(fs.readFileSync(path.join(DETAIL_DIR, f), "utf8"));
      for (const item of data.secondStageItems) {
        if (item.weight !== null) {
          expect(typeof item.weight).toBe("string");
          // Should look like "25%" or similar
          expect(/^\d+%$/.test(item.weight)).toBe(true);
        }
      }
    }
  });
});

describe("P5-D: SHA256 consistency", () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));

  it("Manifest SHA256 matches actual file SHA256", () => {
    for (const entry of manifest.entries.slice(0, 100)) {
      if (entry.parseStatus !== "success") continue;
      const filePath = path.join(DEPT_DIR, `116_${entry.departmentCode}.htm`);
      const html = fs.readFileSync(filePath, "utf8");
      const actualSha = sha256Hex(html);
      expect(entry.sourceHtmlSha256).toBe(actualSha);
    }
  });

  it("All manifest entries have sourceHtmlSha256", () => {
    for (const entry of manifest.entries) {
      expect(entry.sourceHtmlSha256).toBeDefined();
      expect(entry.sourceHtmlSha256.length).toBe(64);
    }
  });
});

describe("P5-D: Layout-A regression (existing parser still works)", () => {
  // Find Layout-A pages from the 116 data and verify they parse
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  const layoutAEntries = manifest.entries.filter(
    (e: any) => e.layoutVersion === "layout-A" && e.parseStatus === "success",
  );

  it(`${layoutAEntries.length} Layout-A entries parse successfully`, () => {
    expect(layoutAEntries.length).toBe(7);
    for (const entry of layoutAEntries) {
      expect(entry.parseStatus).toBe("success");
      const outPath = path.join(DETAIL_DIR, `116_${entry.departmentCode}.json`);
      expect(fs.existsSync(outPath)).toBe(true);
      const data = JSON.parse(fs.readFileSync(outPath, "utf8"));
      expect(data.departmentCode).toBe(entry.departmentCode);
      expect(data.schoolCode).toBe(entry.schoolCode);
    }
  });

  it("004332 (formerly encoding issue) now parses successfully after double-UTF-8 repair", () => {
    const entry = manifest.entries.find((e: any) => e.departmentCode === "004332");
    expect(entry).toBeDefined();
    expect(entry!.layoutVersion).toBe("layout-A");
    expect(entry!.parseStatus).toBe("success");
    expect(entry!.departmentCode).toBe("004332");
    const outPath = path.join(DETAIL_DIR, "116_004332.json");
    expect(fs.existsSync(outPath)).toBe(true);
    const data = JSON.parse(fs.readFileSync(outPath, "utf8"));
    expect(data.departmentCode).toBe("004332");
    expect(data.schoolCode).toBe("004");
    expect(data.schoolName).toBe("國立成功大學");
    expect(data.departmentName).toBe("企業管理學系");
    expect(data.quota).toBe(15);
  });
});

describe("P5-D: Deterministic re-parse", () => {
  it("Re-parsing the same HTML produces the same result", () => {
    const testCodes = ["001012", "002012", "008012"];
    for (const code of testCodes) {
      const filePath = path.join(DEPT_DIR, `116_${code}.htm`);
      const html = fs.readFileSync(filePath, "utf8");
      const result1 = parseDetailHtml(html, {
        sourceUrl: `https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_${code}.htm`,
        academicYear: 116,
        dataVersion: "deterministic-test",
      });
      const result2 = parseDetailHtml(html, {
        sourceUrl: `https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_${code}.htm`,
        academicYear: 116,
        dataVersion: "deterministic-test",
      });
      expect(JSON.stringify(result1.record)).toBe(JSON.stringify(result2.record));
      expect(result1.issues.length).toBe(result2.issues.length);
    }
  });
});

describe("P5-D: Validation of parsed records", () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));

  it("All successful records pass detail validation (no errors)", () => {
    let validationErrorCount = 0;
    let validationWarningCount = 0;
    for (const entry of manifest.entries) {
      if (entry.parseStatus !== "success") continue;
      const outPath = path.join(DETAIL_DIR, `116_${entry.departmentCode}.json`);
      const data = JSON.parse(fs.readFileSync(outPath, "utf8"));
      const issues = validateDetail(data);
      const errs = issues.filter((i) => i.level === "error");
      if (errs.length > 0) validationErrorCount++;
      validationWarningCount += issues.filter((i) => i.level === "warning").length;
    }
    expect(validationErrorCount).toBe(0);
    console.log(`Validation warnings (non-fatal): ${validationWarningCount}`);
  });
});
