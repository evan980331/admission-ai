/**
 * P6.7-E 照片招生欄位規則驗證 (research_only, pure functions, no I/O).
 *
 * 驗證標準化後的紀錄是否符合招生規則邏輯：
 * 1. 檢定標準 / 篩選倍率：7 科各自獨立，缺漏為 null（不補 0）
 * 2. 篩選倍率：必須為正數或 "--" / null，不得為負數或非數字
 * 3. 招生名額：必須為非負整數字符串，null 表示缺漏
 * 4. 同級分 (eqFlag)："*" = 超額篩選發生，"--" = 無，null = 未辨識
 * 5. 篩選順序：非空字符串時應為數字或 "1/2/3" 等
 * 6. 校系代碼：6 碼數字，前 3 碼為學校代碼
 * 7. 跨年度代碼重編：同 6 碼代碼在不同年度可能對應不同系組，年份必須與紀錄一致
 *
 * 驗證結果分級：
 *   "pass"            = 所有規則通過
 *   "warning"         = 非致命問題（如缺漏選填欄位），可自動通過
 *   "fail"            = 致命規則違反，需人工複核
 *   "insufficient"    = 資料不足無法驗證，需人工複核
 */

import type { StandardizedRecord, SubjectKey } from "./photo-standardize";

export const SUBJECTS: SubjectKey[] = [
  "國文", "英文", "數學A", "數學B", "社會", "自然", "英聽",
];

export type RuleResult = "pass" | "warning" | "fail" | "insufficient";

export interface RuleViolation {
  rule: string;
  field: string;
  value: string | null;
  severity: RuleResult;
  message: string;
}

export interface RuleVerification {
  code: string | null;
  overall: RuleResult;
  violations: RuleViolation[];
  autoPass: boolean;
  needsHumanReview: boolean;
}

/**
 * 驗證單一紀錄的招生規則。
 */
export function verifyRecord(r: StandardizedRecord): RuleVerification {
  const violations: RuleViolation[] = [];

  // ---- 規則 1: 校系代碼格式 ----
  if (r.departmentCode === null) {
    violations.push({
      rule: "department-code-format", field: "departmentCode", value: null,
      severity: "fail",
      message: "校系代碼缺漏，無法建立身份鍵",
    });
  } else if (!/^\d{6}$/.test(r.departmentCode)) {
    violations.push({
      rule: "department-code-format", field: "departmentCode", value: r.departmentCode,
      severity: "fail",
      message: `校系代碼格式錯誤（須 6 碼數字）：${r.departmentCode}`,
    });
  } else {
    // 前 3 碼應與 schoolCode 一致
    const schoolFromCode = r.departmentCode.slice(0, 3);
    if (schoolFromCode !== r.schoolCode) {
      violations.push({
        rule: "department-code-school-match", field: "departmentCode", value: r.departmentCode,
        severity: "fail",
        message: `代碼前 3 碼 (${schoolFromCode}) 與學校代碼 (${r.schoolCode}) 不符`,
      });
    }
  }

  // ---- 規則 2: 招生名額 ----
  if (r.quota === null) {
    violations.push({
      rule: "quota-present", field: "quota", value: null,
      severity: "warning",
      message: "招生名額缺漏（null，不補 0）",
    });
  } else if (!/^\d+$/.test(r.quota)) {
    violations.push({
      rule: "quota-numeric", field: "quota", value: r.quota,
      severity: "fail",
      message: `招生名額非純數字：${r.quota}`,
    });
  } else {
    const q = Number(r.quota);
    if (q < 0) {
      violations.push({
        rule: "quota-non-negative", field: "quota", value: r.quota,
        severity: "fail",
        message: `招生名額不得為負數：${r.quota}`,
      });
    }
  }

  // ---- 規則 3: 性別要求 ----
  if (r.genderRequirement !== null &&
    !["無", "男", "女"].includes(r.genderRequirement)) {
    violations.push({
      rule: "gender-valid", field: "genderRequirement", value: r.genderRequirement,
      severity: "warning",
      message: `性別要求非受控詞彙：${r.genderRequirement}`,
    });
  }

  // ---- 規則 4: 檢定標準（7 科，各自獨立，null=缺漏不補 0） ----
  const CHECK_STANDARD_RE = /^(頂|前|均|後|底|頂標|前標|均標|後標|底標)$/;
  for (const subj of SUBJECTS) {
    const v = r.checkStandards[subj];
    if (v !== null && v !== "--" && !CHECK_STANDARD_RE.test(v)) {
      violations.push({
        rule: "check-standard-valid", field: `checkStandards.${subj}`, value: v,
        severity: "warning",
        message: `檢定標準 ${subj} 非受控詞彙：${v}`,
      });
    }
  }

  // ---- 規則 5: 篩選倍率（7 科，正數或 "--"/null，不得為負數） ----
  for (const subj of SUBJECTS) {
    const v = r.multipliers[subj];
    if (v !== null && v !== "--") {
      if (!/^\d+(\.\d+)?$/.test(v)) {
        violations.push({
          rule: "multiplier-numeric", field: `multipliers.${subj}`, value: v,
          severity: "fail",
          message: `篩選倍率 ${subj} 非數字：${v}`,
        });
      } else {
        const n = Number(v);
        if (n <= 0) {
          violations.push({
            rule: "multiplier-positive", field: `multipliers.${subj}`, value: v,
            severity: "fail",
            message: `篩選倍率 ${subj} 必須為正數：${v}`,
          });
        }
      }
    }
  }

  // ---- 規則 6: 同級分標記 ----
  if (r.eqFlag !== null && r.eqFlag !== "*" && r.eqFlag !== "--") {
    violations.push({
      rule: "eq-valid", field: "eqFlag", value: r.eqFlag,
      severity: "warning",
      message: `同級分標記非受控值：${r.eqFlag}`,
    });
  }

  // ---- 規則 7: 超額篩選與倍率的一致性 ----
  // eqFlag="*" 表示超額篩選發生，此時應有對應的倍率規則
  if (r.eqFlag === "*") {
    const hasAnyMult = SUBJECTS.some((s) => r.multipliers[s] !== null && r.multipliers[s] !== "--");
    if (!hasAnyMult) {
      violations.push({
        rule: "eq-star-requires-multiplier", field: "eqFlag", value: "*",
        severity: "warning",
        message: "eq=* 表示超額篩選，但無任何篩選倍率資料，可能為資料缺漏",
      });
    }
  }

  // ---- 規則 8: 檢定標準與倍率的對應 ----
  // 有倍率的科目應有對應的檢定標準，反之亦然（警告級別，允許不對稱）
  for (const subj of SUBJECTS) {
    const check = r.checkStandards[subj];
    const mult = r.multipliers[subj];
    if ((check !== null && check !== "--") && (mult === null || mult === "--")) {
      violations.push({
        rule: "check-mult-consistency", field: `multipliers.${subj}`, value: mult,
        severity: "warning",
        message: `${subj} 有檢定標準但無篩選倍率`,
      });
    }
    if ((mult !== null && mult !== "--") && (check === null || check === "--")) {
      violations.push({
        rule: "check-mult-consistency", field: `checkStandards.${subj}`, value: check,
        severity: "warning",
        message: `${subj} 有篩選倍率但無檢定標準`,
      });
    }
  }

  // ---- 計算整體結果 ----
  const hasFail = violations.some((v) => v.severity === "fail");
  const hasWarning = violations.some((v) => v.severity === "warning");

  let overall: RuleResult;
  let autoPass: boolean;
  let needsHumanReview: boolean;

  if (hasFail) {
    overall = "fail";
    autoPass = false;
    needsHumanReview = true;
  } else if (hasWarning) {
    overall = "warning";
    autoPass = true; // 警告級別可自動通過，但標記
    needsHumanReview = false;
  } else if (r.quota === null || r.departmentCode === null) {
    overall = "insufficient";
    autoPass = false;
    needsHumanReview = true;
  } else {
    overall = "pass";
    autoPass = true;
    needsHumanReview = false;
  }

  return {
    code: r.departmentCode,
    overall,
    violations,
    autoPass,
    needsHumanReview,
  };
}

/**
 * 驗證多筆紀錄並彙總統計。
 */
export interface RuleSummary {
  total: number;
  pass: number;
  warning: number;
  fail: number;
  insufficient: number;
  autoPass: number;
  needsHumanReview: number;
  violationCounts: Record<string, number>;
}

export function summarizeRules(results: RuleVerification[]): RuleSummary {
  const counts: Record<RuleResult, number> = { pass: 0, warning: 0, fail: 0, insufficient: 0 };
  let autoPass = 0, needsHumanReview = 0;
  const violationCounts: Record<string, number> = {};

  for (const r of results) {
    counts[r.overall]++;
    if (r.autoPass) autoPass++;
    if (r.needsHumanReview) needsHumanReview++;
    for (const v of r.violations) {
      violationCounts[v.rule] = (violationCounts[v.rule] ?? 0) + 1;
    }
  }

  return {
    total: results.length,
    pass: counts.pass,
    warning: counts.warning,
    fail: counts.fail,
    insufficient: counts.insufficient,
    autoPass,
    needsHumanReview,
    violationCounts,
  };
}
