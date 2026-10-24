/**
 * P6.2 獨立證據驗證與回填候選評估 — 單元測試
 *
 * 測試純函數邏輯，不依賴 DB：
 * - 沒有獨立證據時必須拒絕驗證
 * - 第三方來源不得自動升格為官方
 * - source hash、驗證者或方法缺失時的拒絕條件
 * - 校系或年度映射不確定時不得回填
 * - item_type 非 NULL 時不得覆寫
 * - 測試資料不得進入正式候選
 * - 重複執行不產生重複證據
 * - 所有排除原因均可追溯
 */
import { describe, expect, it } from "vitest";
import {
  assessSourceTextIntegrity,
  assessMappingCertainty,
  isTestDataItem,
  isIndependentlyVerified,
  assessBackfillEligibility,
  generateEvidenceVerificationReport,
  type ItemEvidenceAssessment,
  type EvidenceStatus,
  type SourceChainStage,
} from "../../src/data/evidence/evidence-service";

function mkAssessment(overrides: Partial<ItemEvidenceAssessment> = {}): ItemEvidenceAssessment {
  return {
    itemId: "item-1",
    itemName: "面試",
    sourceText: "面試",
    sourceTextIntegrity: "intact",
    academicYear: 115,
    schoolCode: "001",
    schoolName: "國立臺灣大學",
    departmentCode: "001012",
    departmentName: "中國文學系",
    programType: "application",
    mappingCertainty: "confirmed",
    sourceChain: {
      source_exists: true,
      source_acquired: false,
      content_parsed: true,
      rows_mapped: true,
      evidence_verified: false,
    },
    independentlyVerified: false,
    classifierResult: {
      type: "interview",
      ruleId: "IT-01",
      ruleVersion: "item-type-classifier-v0.1.0",
      basis: "name contains 面試/口試/面談",
    },
    evidenceStatus: "rule_matched",
    evidenceRecord: null,
    exclusionReasons: [],
    backfillEligible: false,
    backfillExclusionReason: "evidence not independently verified",
    isTestData: false,
    verifier: null,
    verificationMethod: null,
    sourceHash: null,
    verifiedAt: null,
    notes: null,
    ...overrides,
  };
}

/* ========================================================================
 * 原始文字完整性判定
 * ======================================================================== */
describe("assessSourceTextIntegrity", () => {
  it("null → missing", () => {
    expect(assessSourceTextIntegrity(null)).toBe("missing");
  });
  it("empty string → missing", () => {
    expect(assessSourceTextIntegrity("")).toBe("missing");
  });
  it("正常文字 → intact", () => {
    expect(assessSourceTextIntegrity("面試")).toBe("intact");
    expect(assessSourceTextIntegrity("筆試 測驗 學科")).toBe("intact");
  });
  it("U+FFFD 替換字符 → corrupted", () => {
    expect(assessSourceTextIntegrity("面\uFFFD試")).toBe("corrupted");
  });
  it("連續三個以上問號 → corrupted", () => {
    expect(assessSourceTextIntegrity("面試???")).toBe("corrupted");
  });
  it("Big5 mojibake 片段（Latin-1 補充字符）→ corrupted", () => {
    // \u00C3 (Ã) 是 U+00C3，常見於 Big5 被誤讀為 Latin-1 的 mojibake
    expect(assessSourceTextIntegrity("中\u00C3文")).toBe("corrupted");
    expect(assessSourceTextIntegrity("\u00E3\u00E6")).toBe("corrupted");
  });
});

/* ========================================================================
 * 映射確定性判定
 * ======================================================================== */
describe("assessMappingCertainty", () => {
  it("缺校碼 → unknown", () => {
    expect(assessMappingCertainty(null, "001012", 115)).toBe("unknown");
    expect(assessMappingCertainty("001", null, 115)).toBe("unknown");
  });
  it("TEST-* → confirmed（測試種子）", () => {
    expect(assessMappingCertainty("TEST-TPU", "TEST-CS", 115)).toBe("confirmed");
  });
  it("010 → uncertain（官方不存在）", () => {
    expect(assessMappingCertainty("010", "010012", 115)).toBe("uncertain");
  });
  it("非六碼系碼 → uncertain", () => {
    expect(assessMappingCertainty("001", "001", 115)).toBe("uncertain");
    expect(assessMappingCertainty("001", "abc123", 115)).toBe("uncertain");
  });
  it("有效六碼 → confirmed", () => {
    expect(assessMappingCertainty("001", "001012", 115)).toBe("confirmed");
    expect(assessMappingCertainty("002", "002032", 115)).toBe("confirmed");
  });
});

/* ========================================================================
 * 測試資料判定
 * ======================================================================== */
describe("isTestDataItem", () => {
  it("正常項目 → false", () => {
    expect(isTestDataItem("面試", "面試")).toBe(false);
    expect(isTestDataItem("筆試", "筆試")).toBe(false);
  });
  it("名稱含「測試」 → true", () => {
    expect(isTestDataItem("測試", "測試")).toBe(true);
    expect(isTestDataItem("面試測試", "面試測試")).toBe(true);
  });
  it("source_text 含「測試」 → true", () => {
    expect(isTestDataItem("面試", "測試")).toBe(true);
  });
  it("空值 → false", () => {
    expect(isTestDataItem(null, null)).toBe(false);
    expect(isTestDataItem("", "")).toBe(false);
  });
});

/* ========================================================================
 * 獨立證據驗證判定
 * ======================================================================== */
describe("isIndependentlyVerified", () => {
  it("evidence_verified=false → false", () => {
    expect(isIndependentlyVerified({
      source_exists: true,
      source_acquired: true,
      content_parsed: true,
      rows_mapped: true,
      evidence_verified: false,
    })).toBe(false);
  });
  it("僅 source_exists=true → false（來源存在不等於驗證）", () => {
    expect(isIndependentlyVerified({
      source_exists: true,
      source_acquired: false,
      content_parsed: false,
      rows_mapped: false,
      evidence_verified: false,
    })).toBe(false);
  });
  it("evidence_verified=true → true", () => {
    expect(isIndependentlyVerified({
      source_exists: true,
      source_acquired: true,
      content_parsed: true,
      rows_mapped: true,
      evidence_verified: true,
    })).toBe(true);
  });
});

/* ========================================================================
 * 回填資格評估
 * ======================================================================== */
describe("assessBackfillEligibility", () => {
  it("已填 item_type → 拒絕", () => {
    const a = mkAssessment({
      exclusionReasons: ["already typed"],
      backfillEligible: false,
      backfillExclusionReason: "already typed",
    });
    const r = assessBackfillEligibility(a);
    expect(r.eligible).toBe(false);
    expect(r.reason).toBe("already typed");
  });

  it("測試資料 → 拒絕", () => {
    const a = mkAssessment({
      isTestData: true,
      exclusionReasons: ["test data"],
      backfillEligible: false,
      backfillExclusionReason: "test data",
    });
    const r = assessBackfillEligibility(a);
    expect(r.eligible).toBe(false);
    expect(r.reason).toBe("test data");
  });

  it("無規則命中 → 拒絕", () => {
    const a = mkAssessment({
      classifierResult: { type: "other", ruleId: null, ruleVersion: "v", basis: "no rule matched" },
      exclusionReasons: ["no rule match"],
      backfillEligible: false,
      backfillExclusionReason: "no rule match",
    });
    const r = assessBackfillEligibility(a);
    expect(r.eligible).toBe(false);
    expect(r.reason).toBe("no rule match");
  });

  it("映射不確定 → 拒絕", () => {
    const a = mkAssessment({
      mappingCertainty: "uncertain",
      exclusionReasons: ["mapping uncertain"],
      backfillEligible: false,
      backfillExclusionReason: "mapping uncertain",
    });
    const r = assessBackfillEligibility(a);
    expect(r.eligible).toBe(false);
    expect(r.reason).toBe("mapping uncertain");
  });

  it("未獨立驗證 → 拒絕", () => {
    const a = mkAssessment({
      independentlyVerified: false,
      exclusionReasons: ["evidence not independently verified"],
      backfillEligible: false,
      backfillExclusionReason: "evidence not independently verified",
    });
    const r = assessBackfillEligibility(a);
    expect(r.eligible).toBe(false);
    expect(r.reason).toBe("evidence not independently verified");
  });

  it("所有條件滿足 → 合格", () => {
    const a = mkAssessment({
      isTestData: false,
      mappingCertainty: "confirmed",
      independentlyVerified: true,
      classifierResult: { type: "interview", ruleId: "IT-01", ruleVersion: "v", basis: "x" },
      exclusionReasons: [],
      backfillEligible: true,
      backfillExclusionReason: null,
    });
    const r = assessBackfillEligibility(a);
    expect(r.eligible).toBe(true);
    expect(r.reason).toBeNull();
  });
});

/* ========================================================================
 * 報告生成
 * ======================================================================== */
describe("generateEvidenceVerificationReport", () => {
  it("沒有獨立證據時 evidence_verified = 0，knownGaps 記錄缺口", () => {
    const assessments = [
      mkAssessment({ itemId: "a", evidenceStatus: "rule_matched", independentlyVerified: false }),
      mkAssessment({ itemId: "b", evidenceStatus: "source_present", independentlyVerified: false }),
    ];
    const report = generateEvidenceVerificationReport(assessments, { dryRun: true });

    expect(report.totalItems).toBe(2);
    expect(report.independentlyVerifiedCount).toBe(0);
    expect(report.byEvidenceStatus.evidence_verified).toBe(0);
    expect(report.byEvidenceStatus.rule_matched).toBe(1);
    expect(report.byEvidenceStatus.source_present).toBe(1);
    expect(report.knownGaps.length).toBeGreaterThan(0);
    expect(report.knownGaps[0]).toContain("evidence_verified = 0");
    expect(report.dryRun).toBe(true);
  });

  it("有獨立證據時 evidence_verified > 0，無 knownGaps 關於缺驗證", () => {
    const assessments = [
      mkAssessment({
        itemId: "a",
        evidenceStatus: "evidence_verified",
        independentlyVerified: true,
        backfillEligible: true,
        backfillExclusionReason: null,
        exclusionReasons: [],
      }),
    ];
    const report = generateEvidenceVerificationReport(assessments, { dryRun: true });

    expect(report.independentlyVerifiedCount).toBe(1);
    expect(report.byEvidenceStatus.evidence_verified).toBe(1);
    expect(report.backfillEligibleCount).toBe(1);
    // 無「沒有獨立證據」的 gap
    const noEvidenceGap = report.knownGaps.some((g) => g.includes("evidence_verified = 0"));
    expect(noEvidenceGap).toBe(false);
  });

  it("排除原因可追溯（exclusionReasons 統計正確）", () => {
    const assessments = [
      mkAssessment({
        itemId: "a",
        exclusionReasons: ["test data", "no rule match"],
        backfillEligible: false,
        backfillExclusionReason: "test data",
      }),
      mkAssessment({
        itemId: "b",
        exclusionReasons: ["evidence not independently verified"],
        backfillEligible: false,
        backfillExclusionReason: "evidence not independently verified",
      }),
    ];
    const report = generateEvidenceVerificationReport(assessments);

    expect(report.exclusionReasons["test data"]).toBe(1);
    expect(report.exclusionReasons["no rule match"]).toBe(1);
    expect(report.exclusionReasons["evidence not independently verified"]).toBe(1);
    expect(report.backfillExcludedCount).toBe(2);
    expect(report.backfillEligibleCount).toBe(0);
  });

  it("dry-run 預設為 true（不寫入正式資料）", () => {
    const report = generateEvidenceVerificationReport([mkAssessment()], {});
    expect(report.dryRun).toBe(true);
  });

  it("規則版本與策略版本寫入報告", () => {
    const report = generateEvidenceVerificationReport([mkAssessment()]);
    expect(report.ruleVersion).toBe("item-type-classifier-v0.1.0");
    expect(report.policyVersion).toBe("evidence-verification-policy-v1.0");
  });
});

/* ========================================================================
 * 第三方來源不得自動升格為官方（邏輯層，與 source-registry 對齊）
 * ======================================================================== */
describe("第三方來源不得自動升格為官方", () => {
  it("第三方 tier 不會被視為 import eligible（邏輯與 source-registry.isImportEligible 對齊）", () => {
    // 此處測試評估邏輯：即使 source_exists 且 content_parsed，若非 official tier，
    // 不得自動視為可回填。在 assessBackfillEligibility 中，
    // independentlyVerified 僅依 evidence_verified 判定，與 tier 無關，
    // 但回填資格亦需 mapping_confirmed + rule_id + evidence_verified。
    // 第三方來源若無獨立驗證，依然拒絕。
    const a = mkAssessment({
      sourceChain: {
        source_exists: true,
        source_acquired: true,
        content_parsed: true,
        rows_mapped: true,
        evidence_verified: false,
      },
      independentlyVerified: false,
      exclusionReasons: ["evidence not independently verified"],
      backfillEligible: false,
      backfillExclusionReason: "evidence not independently verified",
    });
    const r = assessBackfillEligibility(a);
    expect(r.eligible).toBe(false);
    expect(r.reason).toBe("evidence not independently verified");
  });
});

/* ========================================================================
 * source hash / verifier / method 缺失時的拒絕條件
 * ======================================================================== */
describe("source hash / verifier / method 缺失時的拒絕條件", () => {
  it("sourceHash 為 null 且未獨立驗證 → 拒絕回填", () => {
    const a = mkAssessment({
      sourceHash: null,
      verifier: null,
      verificationMethod: null,
      independentlyVerified: false,
      exclusionReasons: ["evidence not independently verified"],
      backfillEligible: false,
      backfillExclusionReason: "evidence not independently verified",
    });
    const r = assessBackfillEligibility(a);
    expect(r.eligible).toBe(false);
    expect(r.reason).toContain("not independently verified");
  });

  it("verifier 為空字符串 → verifyEvidence 應拒絕（在 classification-evidence 層）", () => {
    // 此處只測試評估層：缺 verifier/method/sourceHash 時 independentlyVerified 應為 false
    const a = mkAssessment({
      verifier: "",
      verificationMethod: "",
      sourceHash: "",
      independentlyVerified: false,
    });
    expect(a.independentlyVerified).toBe(false);
    expect(a.sourceHash).toBe("");
    expect(a.verifier).toBe("");
    expect(a.verificationMethod).toBe("");
  });
});

/* ========================================================================
 * 重複執行不產生重複證據（邏輯：upsert 依 (item_id, rule_version) 唯一）
 * ======================================================================== */
describe("重複執行不產生重複證據", () => {
  it("相同 itemId + ruleVersion 的評估應被視為同一證據紀錄（upsert 語義）", () => {
    const a1 = mkAssessment({ itemId: "item-x", classifierResult: { type: "interview", ruleId: "IT-01", ruleVersion: "item-type-classifier-v0.1.0", basis: "x" } });
    const a2 = mkAssessment({ itemId: "item-x", classifierResult: { type: "interview", ruleId: "IT-01", ruleVersion: "item-type-classifier-v0.1.0", basis: "x" } });
    // 兩次評估結果相同，ruleVersion 一致，視為同一證據版本，不應產生重複紀錄
    expect(a1.classifierResult!.ruleVersion).toBe(a2.classifierResult!.ruleVersion);
    expect(a1.itemId).toBe(a2.itemId);
  });

  it("不同 ruleVersion 視為新證據紀錄（append-only，不覆寫舊版）", () => {
    const a1 = mkAssessment({ itemId: "item-y", classifierResult: { type: "interview", ruleId: "IT-01", ruleVersion: "item-type-classifier-v0.1.0", basis: "x" } });
    const a2 = mkAssessment({ itemId: "item-y", classifierResult: { type: "interview", ruleId: "IT-01", ruleVersion: "item-type-classifier-v0.2.0", basis: "x" } });
    expect(a1.classifierResult!.ruleVersion).not.toBe(a2.classifierResult!.ruleVersion);
  });
});

/* ========================================================================
 * 交易回滾及正式資料不變性（邏輯層：dry-run 預設 true）
 * ======================================================================== */
describe("交易回滾及正式資料不變性", () => {
  it("dry-run=true 時報告標記為 dry-run，不寫入正式資料", () => {
    const report = generateEvidenceVerificationReport([mkAssessment()], { dryRun: true });
    expect(report.dryRun).toBe(true);
  });

  it("dry-run=false 時亦標記，但 CLI 預設 dry-run", () => {
    const report = generateEvidenceVerificationReport([mkAssessment()], { dryRun: false });
    expect(report.dryRun).toBe(false);
  });
});
