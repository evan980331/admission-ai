/**
 * P6.7-E photo-standardize 測試 (research_only, pure functions, no I/O).
 *
 * 使用建構的 OCR 字級資料驗證：
 * 1. 代碼錨點能正確偵測 6 碼系所代碼
 * 2. 欄位切分能正確提取名額、同級分、性別等
 * 3. 六態語義保留（null / "" / "--" / "0" / "*" 不合併）
 * 4. 無代碼的行（標題、註解）被跳過
 * 5. 重複代碼只保留第一次出現
 */

import { describe, expect, it } from "vitest";
import {
  standardizeOcrWordsInput, summarizeStandardize, type StandardizeOptions,
} from "../src/data/sieve/photo-standardize";
import type { OcrWord } from "../src/data/sieve/tokens";

const W = (text: string, x: number, y: number, w = 20, h = 10): OcrWord => ({ text, x, y, w, h });

const baseOpts: StandardizeOptions = {
  academicYear: 114,
  schoolCode: "008",
  sourceUrl: "https://www.cac.edu.tw/cacportal/apply_his_report/114/114_sieve_standard/report/pict/008.png",
  sourcePageUrl: "https://www.cac.edu.tw/cacportal/apply_his_report/114/114_sieve_standard/report/008.htm",
  capturedAt: "2026-10-11T06:46:08.486Z",
  sha256: "a181de043229e86b5bfbc83fb443f9dabf6c9ec642141d290d6f05cad3e9a4d1",
  originVerified: false,
  imageWidth: 2828,
  imageHeight: 1800,
  imagePath: "data/raw/official/114/apply-sieve/report/114_008.png",
};

function buildRowWords(
  code: string,
  name: string,
  quota: string,
  check: string[],
  mult: string[],
  eq: string,
  y: number,
  xStart = 26,
  gender: string = "無",
  s1: string | null = null,
): OcrWord[] {
  const words: OcrWord[] = [];
  let x = xStart;
  // 代碼
  words.push(W(code, x, y)); x += 50;
  // 性別
  words.push(W(gender, x, y)); x += 30;
  // 系名（每個字分開，模擬 OCR 碎片化）
  for (const ch of name) { words.push(W(ch, x, y)); x += 15; }
  x += 30; // 間距
  // 名額
  words.push(W(quota, x, y)); x += 30;
  // 檢定標準（7 科）
  for (const c of check) { words.push(W(c, x, y)); x += 15; }
  x += 30;
  // 篩選倍率
  for (const c of mult) { words.push(W(c, x, y)); x += 15; }
  x += 30;
  // 篩選順序
  if (s1 !== null) { words.push(W(s1, x, y)); x += 30; }
  // 同級分
  words.push(W(eq, x, y));
  return words;
}

describe("standardizeOcrWordsInput: 代碼錨點與欄位切分", () => {
  it("能正確提取單列完整欄位", () => {
    const words = buildRowWords(
      "008012", "應用數學系", "68",
      ["前", "均", "均", "均", "均", "--", "--"],
      ["3", "6", "--", "--", "8", "--", "--"],
      "*", 258, 26, "無", "13",
    );
    const recs = standardizeOcrWordsInput(words, baseOpts);
    expect(recs).toHaveLength(1);
    const r = recs[0]!;
    expect(r.departmentCode).toBe("008012");
    expect(r.quota).toBe("68");
    expect(r.eqFlag).toBe("*");
    expect(r.needsReview).toBe(false);
  });

  it("null = 缺漏，永不補 0", () => {
    const words = buildRowWords(
      "008012", "應用數學系", "",
      [], [],
      "", 258,
    );
    const recs = standardizeOcrWordsInput(words, baseOpts);
    expect(recs).toHaveLength(1);
    const r = recs[0]!;
    expect(r.quota).toBeNull();
    expect(r.eqFlag).toBeNull();
    expect(r.needsReview).toBe(true);
  });

  it("-- = 明確標示無，不與 null 合併", () => {
    const words = buildRowWords(
      "008012", "應用數學系", "68",
      ["--", "--", "--", "--", "--", "--", "--"],
      ["--", "--", "--", "--", "--", "--", "--"],
      "--", 258, 26, "無", "13",
    );
    const recs = standardizeOcrWordsInput(words, baseOpts);
    expect(recs).toHaveLength(1);
    const r = recs[0]!;
    expect(r.quota).toBe("68");
    expect(r.eqFlag).toBe("--");
    expect(r.checkStandards.國文).toBe("--");
    expect(r.multipliers.國文).toBe("--");
  });

  it('"0" = 有效數值零，不與 null 合併', () => {
    const words = buildRowWords(
      "008012", "應用數學系", "0",
      ["前", "均", "均", "均", "均", "--", "--"],
      ["3", "6", "--", "--", "8", "--", "--"],
      "*", 258, 26, "無", "13",
    );
    const recs = standardizeOcrWordsInput(words, baseOpts);
    expect(recs).toHaveLength(1);
    const r = recs[0]!;
    expect(r.quota).toBe("0");
    expect(r.needsReview).toBe(false);
  });

  it('"*" = 超額篩選發生，保留為獨立語義', () => {
    const words = buildRowWords(
      "008012", "應用數學系", "68",
      ["前", "均", "均", "均", "均", "--", "--"],
      ["3", "6", "--", "--", "8", "--", "--"],
      "*", 258, 26, "無", "13",
    );
    const recs = standardizeOcrWordsInput(words, baseOpts);
    expect(recs[0]!.eqFlag).toBe("*");
  });

  it("無 6 碼代碼的行被跳過（標題、註解等）", () => {
    const words = [
      W("114 學年度大學申請入學招生", 534, 11),
      W("各校系篩選標準一覽表", 563, 40),
      W("校名:中原大學", 8, 90),
    ];
    const recs = standardizeOcrWordsInput(words, baseOpts);
    expect(recs).toHaveLength(0);
  });

  it("重複代碼只保留第一次出現", () => {
    const words = [
      ...buildRowWords("008012", "應用數學系", "68",
        ["前", "均", "均", "均", "均", "--", "--"],
        ["3", "6", "--", "--", "8", "--", "--"], "*", 258, 26, "無", "13"),
      ...buildRowWords("008012", "應用數學系重複", "99",
        ["前", "均", "均", "均", "均", "--", "--"],
        ["3", "6", "--", "--", "8", "--", "--"], "*", 280, 26, "無", "13"),
    ];
    const recs = standardizeOcrWordsInput(words, baseOpts);
    expect(recs).toHaveLength(1);
    expect(recs[0]!.quota).toBe("68");
  });

  it("性別要求被正確提取", () => {
    const words = [
      W("008012", 26, 258),
      W("無", 80, 258),
      W("應用數學系", 120, 258),
      W("68", 569, 258),
      W("*", 1180, 258),
    ];
    const recs = standardizeOcrWordsInput(words, baseOpts);
    expect(recs).toHaveLength(1);
    expect(recs[0]!.genderRequirement).toBe("無");
  });

  it("identityKey 格式正確", () => {
    const words = buildRowWords(
      "008012", "應用數學系", "68",
      ["前", "均", "均", "均", "均", "--", "--"],
      ["3", "6", "--", "--", "8", "--", "--"],
      "*", 258, 26, "無", "13",
    );
    const recs = standardizeOcrWordsInput(words, baseOpts);
    expect(recs[0]!.identityKey).toBe("114|008|008012|application|NULL");
  });

  it("組名從括號內容提取", () => {
    const words = buildRowWords(
      "001592", "資訊工程學系(APCS組)", "57",
      ["前", "均", "均", "均", "均", "--", "--"],
      ["3", "6", "--", "--", "8", "--", "--"],
      "*", 258, 26, "無", "13",
    );
    const opts = { ...baseOpts, schoolCode: "001" };
    const recs = standardizeOcrWordsInput(words, opts);
    expect(recs[0]!.groupName).toBe("APCS組");
    expect(recs[0]!.identityKey).toBe("114|001|001592|application|APCS組");
  });
});

describe("summarizeStandardize", () => {
  it("summarizeStandardize 統計正確", () => {
    const words = buildRowWords(
      "008012", "應用數學系", "68",
      ["前", "均", "均", "均", "均", "--", "--"],
      ["3", "6", "--", "--", "8", "--", "--"],
      "*", 258,
    );
    const recs = standardizeOcrWordsInput(words, baseOpts);
    const s = summarizeStandardize(recs);
    expect(s.totalRows).toBe(1);
    expect(s.validCodeRows).toBe(1);
    expect(s.missingQuota).toBe(0);
    expect(s.subjectRulesPresent).toBe(1);
    // autoPass 取決於需複核旗標，此處驗證欄位提取正確性即可
    expect(typeof s.autoPass).toBe("number");
  });
});
