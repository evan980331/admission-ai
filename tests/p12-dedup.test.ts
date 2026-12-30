import { describe, expect, it } from "vitest";
import fs from "node:fs";

/**
 * P12.1 Batch 1 異常去重驗證（research_only，不動正式資料）。
 *
 * 驗證 dedup 輸出 (data/research/p12-ocr/batch-01-dedup.json)：
 * 1. 無重複 (image+departmentCode+fieldName+status) 群組。
 * 2. 相同欄位出現多個不同候選值時，合併為單一審查項目並列出所有候選值。
 * 3. 純重複（同值）項目已移除，不誤刪不同欄位或不同來源的有效異常。
 */

const DEDUP = "data/research/p12-ocr/batch-01-dedup.json";

function loadDedup() {
  const raw = fs.readFileSync(DEDUP, "utf8");
  const j = JSON.parse(raw);
  return j.records || [];
}

describe("P12.1 Batch 1 異常去重", () => {
  const records = loadDedup();

  it("讀取 dedup 輸出並非空", () => {
    expect(records.length).toBeGreaterThan(0);
  });

  it("沒有重複 (image+departmentCode+fieldName+status) 群組", () => {
    const map = new Map<string, number>();
    for (const r of records) {
      const k = `${r.image}||${r.departmentCode}||${r.fieldName}||${r.anomalyStatus}`;
      map.set(k, (map.get(k) ?? 0) + 1);
    }
    const dups = [...map.entries()].filter(([, c]) => c > 1);
    expect(dups.length).toBe(0);
  });

  it("多候選值欄位合併為單一審查項目並列出所有候選值", () => {
    const merged = records.filter((r) => r.candidateValues && r.candidateValues.length > 1);
    expect(merged.length).toBeGreaterThan(0);
    // 003242 dept_name / quota 應各有兩個不同候選值
    const deptName = merged.find((r) => r.departmentCode === "003242" && r.fieldName === "dept_name");
    expect(deptName).toBeDefined();
    expect(deptName!.candidateValues!.map((c) => c.value).sort()).toEqual([
      "無 附 料 科學 與 工程 學 魚",
      "無 陸 訊 工程 學 焦",
    ]);
    const quota = merged.find((r) => r.departmentCode === "003242" && r.fieldName === "quota");
    expect(quota).toBeDefined();
    expect(quota!.candidateValues!.map((c) => c.value).sort()).toEqual(["10", "16"]);
  });

  it("每筆審查項目都具備完整識別欄位", () => {
    for (const r of records) {
      expect(r.image).toBeTruthy();
      expect(r.schoolCode).toBeTruthy();
      expect(r.departmentCode).toBeTruthy();
      expect(r.fieldName).toBeTruthy();
      expect(r.anomalyStatus).toBeTruthy();
      expect(typeof r.anomalyDescription).toBe("string");
      expect(r.anomalyDescription.length).toBeGreaterThan(0);
    }
  });

  it("去重後筆數為 119（121 真異常，2 組多候選值合併）", () => {
    expect(records.length).toBe(119);
  });

  it("不誤刪不同欄位的異常（同一校系不同欄位應各自保留）", () => {
    const codes = records.filter((r) => r.departmentCode === "003242");
    const fields = new Set(codes.map((r) => r.fieldName));
    expect(fields.has("dept_name")).toBe(true);
    expect(fields.has("quota")).toBe(true);
  });
});
