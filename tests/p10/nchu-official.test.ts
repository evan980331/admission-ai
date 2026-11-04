import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  NCHU_NAME_ALIASES,
  NCHU_PARSER_VERSION,
  canonicalName,
  checkNchuConsistency,
  deriveSixDigitCode,
  parseNchuWorkbook,
  type NchuYearParse,
} from "@/data/historical/nchu-official";

const RAW_DIR = path.join(process.cwd(), "data/raw/university/nchu");

function parseYear(year: number): NchuYearParse {
  const filePath = path.join(RAW_DIR, `S4-B${year}_selection_stats.xlsx`);
  const meta = JSON.parse(fs.readFileSync(`${filePath}.meta.json`, "utf8"));
  return parseNchuWorkbook({
    academicYear: year,
    filePath,
    documentTitle: meta.document_title,
    sourceUrl: meta.source_url,
    retrievedAt: meta.retrieved_at,
  });
}

function byCode(parse: NchuYearParse, code: string) {
  const rec = parse.records.find((r) => r.departmentCode === code);
  if (!rec) throw new Error(`${code} not found in ${parse.academicYear}`);
  return rec;
}

describe("NCHU official XLSX parser (P11.0)", () => {
  it("declares a parser version", () => {
    expect(NCHU_PARSER_VERSION).toBe("nchu-xlsx-v1.0.0");
  });

  it("resolves legacy 4-digit codes to 6-digit CAC codes", () => {
    expect(deriveSixDigitCode("3012")).toBe("003012");
    expect(deriveSixDigitCode("3462")).toBe("003462");
    expect(deriveSixDigitCode("003012")).toBe("003012");
    expect(deriveSixDigitCode(null)).toBeNull();
  });

  it("applies only documented official name aliases", () => {
    expect(canonicalName("資訊科學與工程學系")).toBe("資訊工程學系");
    expect(canonicalName(" 資訊科學與工程學系 （資安組) ")).toBe("資訊工程學系(資安組)");
    expect(canonicalName("中國文學系")).toBe("中國文學系");
    // Alias targets must not alias to themselves in a loop.
    for (const [from, to] of Object.entries(NCHU_NAME_ALIASES)) {
      expect(to).not.toBe(from);
      expect(NCHU_NAME_ALIASES[to]).toBeUndefined();
    }
  });

  const expectedCounts: Record<number, number> = { 111: 48, 112: 49, 113: 50, 114: 51 };

  for (const year of [111, 112, 113, 114]) {
    it(`${year}: parses every department with a 6-digit code and no drops`, () => {
      const p = parseYear(year);
      expect(p.records.length).toBe(expectedCounts[year]);
      expect(p.records.every((r) => /^\d{6}$/.test(r.departmentCode ?? ""))).toBe(true);
      expect(p.unjoined).toEqual([]);
      expect(checkNchuConsistency(p)).toEqual([]);
      // Every record comes from the 個人申請 statistics sheet, so quota must exist.
      expect(p.records.every((r) => r.quota != null)).toBe(true);
    });
  }

  it("111 003012 matches the raw cells (quota/applicants/passed/outcome)", () => {
    const rec = byCode(parseYear(111), "003012");
    expect(rec.departmentName).toBe("中國文學系");
    expect(rec.legacyCode).toBe("3032");
    expect(rec.quota).toBe(27);
    expect(rec.applicants).toBe(204);
    expect(rec.firstStagePassed).toBe(84);
    expect(rec.firstStageSubtotal).toBe(86);
    expect(rec.checkStandards["國文"]).toBe("10");
    expect(rec.checkStandards["英文"]).toBe("8");
    expect(rec.superscreen).toBe("*");
    expect(rec.regularAdmitted).toBe(27);
    expect(rec.waitlistAdmitted).toBe(33);
    expect(rec.regularMinScore).toBe("81.21");
    expect(rec.waitlistMinScore).toBe("73.32");
    // 111 is the only year that publishes 第二階段報名人數.
    expect(rec.secondStageApplicants).toBe(63);
    expect(rec.evidence.quota?.sheet).toBe("111個人申請報名學測篩選人數及二階報名人數");
  });

  it("112/113/114 resolve the code from the 篩選科目 sheet", () => {
    const expectations: Record<number, { quota: number; applicants: number; passed: number; min: string }> = {
      112: { quota: 27, applicants: 315, passed: 89, min: "79.85" },
      113: { quota: 26, applicants: 166, passed: 78, min: "76.62" },
      114: { quota: 26, applicants: 438, passed: 92, min: "79.49" },
    };
    for (const [yearStr, exp] of Object.entries(expectations)) {
      const year = Number(yearStr);
      const rec = byCode(parseYear(year), "003012");
      expect(rec.departmentCode).toBe("003012");
      expect(rec.quota).toBe(exp.quota);
      expect(rec.applicants).toBe(exp.applicants);
      expect(rec.firstStagePassed).toBe(exp.passed);
      expect(rec.regularMinScore).toBe(exp.min);
      // 112–114 do not publish 第二階段報名人數 for this dept.
      expect(rec.secondStageApplicants).toBeNull();
    }
  });

  it("keeps cell-level provenance for every imported field", () => {
    const rec = byCode(parseYear(114), "003012");
    expect(rec.evidence.quota).toMatchObject({ sheet: "114申請入學報名學測篩選人數" });
    expect(rec.evidence.quota?.cell).toMatch(/^[A-Z]+\d+$/);
    expect(rec.evidence.check_check ?? rec.evidence["check_國文"]).toBeTruthy();
    expect(rec.evidence.regular_min_score?.sheet).toBe("114申請入學錄取標準");
  });

  it("parses the APCS sub-table without stealing its rows for the main table", () => {
    const p = parseYear(113);
    const base = p.records.find((r) => r.departmentName === "資訊工程學系");
    const apcs = p.records.find((r) => r.departmentName === "資訊工程學系(APCS組)");
    expect(base).toBeTruthy();
    expect(apcs).toBeTruthy();
    // Department codes are year-specific; identity is carried by the year-scoped
    // table, so this test only asserts within-year distinctness.
    expect(base!.departmentCode).not.toBe(apcs!.departmentCode);
    // Both resolve a main-table standards row (the alias normalizes the workbook's
    // 資訊科學與工程學系 spelling), and the APCS sub-table layout does not leak in.
    expect(Object.keys(base!.checkStandards).length).toBeGreaterThan(0);
    expect(Object.keys(apcs!.checkStandards).length).toBeGreaterThan(0);
  });

  it("does not treat '--' as null (不檢定 is a source value)", () => {
    const rec = byCode(parseYear(114), "003012");
    expect(rec.checkStandards["數學A"]).toBe("--");
    // while genuinely absent numbers stay null
    expect(rec.secondStageApplicants).toBeNull();
  });
});
