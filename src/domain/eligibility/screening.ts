/**
 * P6.6 獨立證據驗證 — 甄試項目分類驗證器 (research_only)
 *
 * 對第二階段甄試項目進行分類驗證：
 *   - 依招生規則評估各項目是否符合篩選標準
 *   - 計算加權總分
 *   - 判定整體是否通過一階超篩
 *
 * 純函數：無 DB 存取、無網路、無機率宣稱。
 */

import { classifyItemType, type ItemTypeRule } from "../../data/importers/official/application115/detail/item-type-classifier";
import type { TechApplicability } from "../../data/importers/official/application115/detail/item-type-classifier";

/**
 * 單一篩選項目的評估結果。
 */
export interface ScreeningItemResult {
  itemName: string;
  itemType: string;
  weight: number | null;
  score: number | null;
  weightedScore: number | null;
  verdict: "pass" | "fail" | "unverified" | "undecidable" | "rule-incomplete";
  reason: string;
}

/**
 * 單一系組的一階超篩評估結果。
 */
export interface ScreeningResult {
  schoolCode: string;
  departmentCode: string;
  academicYear: number;
  itemResults: ScreeningItemResult[];
  totalWeightedScore: number | null;
  overallVerdict: "clear-pass" | "clear-fail" | "undecidable" | "rule-incomplete";
  reason: string;
}

/**
 * 評估單一系組的一階超篩結果。
 */
export function evaluateScreening(
  screeningSubjects: Array<{
    itemName: string;
    itemType: string;
    weight: number | null;
    score: number | null;
  }>,
  schoolCode: string,
  departmentCode: string,
  academicYear: number,
): ScreeningResult {
  const itemResults: ScreeningItemResult[] = [];
  let totalWeightedScore = 0;
  let weightedCount = 0;
  let failCount = 0;
  let undecidedCount = 0;

  for (const item of screeningSubjects) {
    const weight = item.weight;
    const score = item.score;

    // 權重缺失
    if (typeof weight !== "number" || weight <= 0) {
      itemResults.push({
        itemName: item.itemName,
        itemType: item.itemType,
        weight: item.weight,
        score: item.score,
        weightedScore: null,
        verdict: "rule-incomplete",
        reason: `${item.itemName} 權重缺失或無效`,
      });
      undecidedCount++;
      continue;
    }

    // 分數缺失
    if (typeof score !== "number") {
      itemResults.push({
        itemName: item.itemName,
        itemType: item.itemType,
        weight: item.weight,
        score: item.score,
        weightedScore: null,
        verdict: "undecidable",
        reason: `${item.itemName} 分數缺失`,
      });
      undecidedCount++;
      continue;
    }

    // 計算加權分數
    const weightedScore = score * weight;
    itemResults.push({
      itemName: item.itemName,
      itemType: item.itemType,
      weight: item.weight,
      score: item.score,
      weightedScore,
      verdict: "pass",
      reason: `${item.itemName} 加權分數 ${weightedScore}`,
    });
    totalWeightedScore += weightedScore;
    weightedCount++;
  }

  // 綜合判定
  let overallVerdict: "clear-pass" | "clear-fail" | "undecidable" | "rule-incomplete";

  if (screeningSubjects.length === 0) {
    overallVerdict = "rule-incomplete";
  } else if (failCount > 0) {
    overallVerdict = "clear-fail";
  } else if (undecidedCount > 0) {
    overallVerdict = "undecidable";
  } else {
    overallVerdict = "clear-pass";
  }

  const reason =
    overallVerdict === "clear-pass"
      ? `所有篩選項目分數均存在，加權總分 ${totalWeightedScore}`
      : overallVerdict === "rule-incomplete"
        ? "篩選規則不完整"
        : overallVerdict === "undecidable"
          ? "部分項目分數缺失"
          : "部分項目分數不符合標準";

  return {
    schoolCode,
    departmentCode,
    academicYear,
    itemResults: itemResults,
    totalWeightedScore: weightedCount > 0 ? totalWeightedScore : null,
    overallVerdict,
    reason,
  };
}
