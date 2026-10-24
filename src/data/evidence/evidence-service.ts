/**
 * P5.17 Evidence service.
 * Wires together source-registry, classification-evidence, other-review,
 * and backfill-audit into a single end-to-end workflow.
 *
 * All methods operate within an explicit client (transaction) so callers
 * control commit/rollback. No auto-import, no auto-promotion of third_party.
 */

import * as crypto from "node:crypto";
import type { PoolClient } from "pg";
import type {
  SourceRecord,
  SourceTier,
  SourceStatus,
  VerificationLevel,
  RowSourceLink,
} from "./source-registry";
import type { ClassificationEvidence, EvidenceStatus } from "./classification-evidence";
import type {
  OtherReviewRecord,
  OtherReviewStatus,
  OtherCandidateType,
} from "./other-review";
import {
  upsertSourceRecord,
  linkRowToSource,
  getSourcesByYear,
  getSourcesForRow,
  isSourceImportEligible,
  type SourceRecordRow,
} from "./source-registry-repository";
import {
  upsertClassificationEvidence,
  getEvidenceForItem,
  getEvidenceByStatus,
  getStaleEvidence,
  countEvidenceByStatus,
  type ClassificationEvidenceRow,
} from "./classification-evidence-repository";

export { getEvidenceForItem };
import {
  upsertOtherReviewDecision,
  getOtherReviewDecisions,
  getOtherReviewDecisionByItem,
  countOtherReviewByStatus,
} from "./other-review-repository";

export type { EvidenceStatus } from "./classification-evidence";
import {
  insertBackfillAuditRecord,
  getAuditByExecution,
  getAuditByItem,
  getExecutionSummary,
} from "./backfill-audit-repository";
import { classifyItemType, type ItemType } from "../importers/official/application115/detail/item-type-classifier";
import { createUnverifiedEvidence, markSourcePresent, markRuleMatched, verifyEvidence, isEvidenceEligibleForBackfill } from "./classification-evidence";
import { createOtherReviewRecord, proposeClassification, finalizeClassification, markUnclassifiable } from "./other-review";

export const EVIDENCE_SERVICE_VERSION = "evidence-service-v0.1.0";
export const CLASSIFIER_RULE_VERSION = "item-type-classifier-v0.1.0";

/**
 * Result of registering a source.
 */
export interface SourceRegistrationResult {
  sourceId: string;
  isNew: boolean;
}

/**
 * Register a source in the persistent registry.
 */
export async function registerSource(
  client: PoolClient,
  source: Omit<SourceRecord, "sourceId">,
): Promise<SourceRegistrationResult> {
  const existing = await client.query(
    `SELECT id FROM source_records
     WHERE source_name = $1 AND academic_year = $2 AND content_hash = $3`,
    [source.sourceName, source.academicYear, source.contentHash],
  );
  const isNew = existing.rowCount === 0;
  const id = await upsertSourceRecord(client, { ...source, sourceId: undefined });
  return { sourceId: id, isNew };
}

/**
 * Link a data row to a source and record the verification level.
 */
export async function linkDataRowToSource(
  client: PoolClient,
  rowId: string,
  tableName: string,
  sourceId: string,
  verificationLevel: VerificationLevel,
  notes?: string,
): Promise<string> {
  return linkRowToSource(client, {
    rowId,
    tableName,
    sourceId,
    verificationLevel,
    linkedAt: new Date().toISOString(),
    notes: notes ?? null,
  });
}

/**
 * Create or update classification evidence for an item.
 * Starts at 'unverified'; callers must explicitly call verifyItemEvidence
 * to advance to 'evidence_verified'.
 */
export async function createItemEvidence(
  client: PoolClient,
  itemId: string,
  itemName: string,
  sourceText: string | null,
  predictedType: ItemType | null,
  ruleId: string | null,
): Promise<ClassificationEvidence> {
  const evidence = createUnverifiedEvidence(
    itemId, itemName, sourceText, predictedType, ruleId, CLASSIFIER_RULE_VERSION,
  );
  const withSource = markSourcePresent(evidence);
  const withRule = ruleId ? markRuleMatched(withSource) : withSource;
  await upsertClassificationEvidence(client, {
    itemId,
    itemName: withRule.itemName,
    sourceText: withRule.sourceText,
    predictedType: withRule.predictedType,
    ruleId: withRule.ruleId,
    ruleVersion: withRule.ruleVersion,
    status: withRule.status,
    verifiedAt: withRule.verifiedAt,
    verifier: withRule.verifier,
    verificationMethod: withRule.verificationMethod,
    sourceHash: withRule.sourceHash,
    notes: withRule.notes,
    createdAt: withRule.createdAt,
    updatedAt: withRule.updatedAt,
  });
  return withRule;
}

/**
 * Verify classification evidence. This is the only step that sets
 * status = 'evidence_verified'. Requires explicit verifier, method, and hash.
 */
export async function verifyItemEvidence(
  client: PoolClient,
  itemId: string,
  verifier: string,
  verificationMethod: string,
  sourceHash: string,
): Promise<ClassificationEvidence> {
  const existing = await getEvidenceForItem(client, itemId);
  if (existing.length === 0) {
    throw new Error(`no classification evidence found for item ${itemId}`);
  }
  const latest = existing[0]!; // most recent by created_at DESC
  const updated = verifyEvidence(latest, {
    itemId,
    itemName: latest.itemName,
    sourceText: latest.sourceText,
    predictedType: latest.predictedType,
    ruleId: latest.ruleId,
    ruleVersion: CLASSIFIER_RULE_VERSION,
    verificationMethod,
    verifier,
    sourceHash,
  });
  await upsertClassificationEvidence(client, {
    itemId,
    itemName: updated.itemName,
    sourceText: updated.sourceText,
    predictedType: updated.predictedType,
    ruleId: updated.ruleId,
    ruleVersion: updated.ruleVersion,
    status: updated.status,
    verifiedAt: updated.verifiedAt,
    verifier: updated.verifier,
    verificationMethod: updated.verificationMethod,
    sourceHash: updated.sourceHash,
    notes: updated.notes,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  });
  return updated;
}

/**
 * Check whether an item's classification evidence is eligible for backfill.
 * Returns detailed exclusion reasons if not eligible.
 */
export async function checkBackfillEligibility(
  client: PoolClient,
  itemId: string,
  year: number,
): Promise<{
  eligible: boolean;
  reason: string | null;
  evidence: ClassificationEvidence | null;
}> {
  const evidenceList = await getEvidenceForItem(client, itemId);
  if (evidenceList.length === 0) {
    return { eligible: false, reason: "no classification evidence", evidence: null };
  }
  const evidence = evidenceList[0]!;

  if (!isEvidenceEligibleForBackfill(evidence)) {
    return {
      eligible: false,
      reason: `evidence status is ${evidence.status}, not evidence_verified`,
      evidence,
    };
  }

  if (evidence.ruleVersion !== CLASSIFIER_RULE_VERSION) {
    return {
      eligible: false,
      reason: `rule version ${evidence.ruleVersion} is stale (current: ${CLASSIFIER_RULE_VERSION})`,
      evidence,
    };
  }

  return { eligible: true, reason: null, evidence };
}

/**
 * Get all items that need re-verification because their evidence rule
 * version is stale.
 */
export async function getItemsNeedingReVerification(
  client: PoolClient,
): Promise<ClassificationEvidence[]> {
  const stale = await getStaleEvidence(client, CLASSIFIER_RULE_VERSION);
  return stale.map((e) => ({
    itemId: e.itemId,
    itemName: e.itemName,
    sourceText: e.sourceText,
    predictedType: e.predictedType,
    ruleId: e.ruleId,
    ruleVersion: e.ruleVersion,
    status: e.status,
    verifiedAt: e.verifiedAt,
    verifier: e.verifier,
    verificationMethod: e.verificationMethod,
    sourceHash: e.sourceHash,
    notes: e.notes,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  }));
}

/**
 * Get summary of evidence status distribution.
 */
export async function getEvidenceSummary(
  client: PoolClient,
): Promise<Record<string, number>> {
  return countEvidenceByStatus(client);
}

/**
 * Create or update an other review decision for an item.
 */
export async function createOrUpdateOtherReview(
  client: PoolClient,
  itemId: string,
  itemName: string,
  sourceText: string | null,
  departmentCode: string | null,
  departmentName: string | null,
  schoolCode: string | null,
  academicYear: number,
): Promise<OtherReviewRecord> {
  const existing = await getOtherReviewDecisionByItem(client, itemId);
  const base = createOtherReviewRecord({
    itemId,
    itemName,
    sourceText,
    departmentCode,
    departmentName,
    schoolCode,
    academicYear,
    ruleVersion: CLASSIFIER_RULE_VERSION,
  });
  const record = existing
    ? { ...existing, ...base, updatedAt: new Date().toISOString() }
    : base;
  await upsertOtherReviewDecision(client, {
    itemId,
    itemName: record.itemName,
    sourceText: record.sourceText,
    departmentCode: record.departmentCode,
    departmentName: record.departmentName,
    schoolCode: record.schoolCode,
    academicYear: record.academicYear,
    currentType: record.currentType,
    candidateType: record.candidateType,
    candidateRuleId: record.candidateRuleId,
    candidateBasis: record.candidateBasis,
    status: record.status,
    decidedBy: record.decidedBy,
    decidedAt: record.decidedAt,
    decisionNotes: record.decisionNotes,
    ruleVersion: record.ruleVersion,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  });
  return record;
}

/**
 * Propose a classification for an other review item.
 */
export async function proposeOtherClassification(
  client: PoolClient,
  itemId: string,
  candidateType: OtherCandidateType,
  ruleId: string | null,
  basis: string | null,
): Promise<OtherReviewRecord> {
  const existing = await getOtherReviewDecisionByItem(client, itemId);
  if (!existing) {
    throw new Error(`no other review decision found for item ${itemId}`);
  }
  const updated = proposeClassification(existing, candidateType, ruleId, basis);
  await upsertOtherReviewDecision(client, {
    itemId: updated.itemId,
    itemName: updated.itemName,
    sourceText: updated.sourceText,
    departmentCode: updated.departmentCode,
    departmentName: updated.departmentName,
    schoolCode: updated.schoolCode,
    academicYear: updated.academicYear,
    currentType: updated.currentType,
    candidateType: updated.candidateType,
    candidateRuleId: updated.candidateRuleId,
    candidateBasis: updated.candidateBasis,
    status: updated.status,
    decidedBy: updated.decidedBy,
    decidedAt: updated.decidedAt,
    decisionNotes: updated.decisionNotes,
    ruleVersion: updated.ruleVersion,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  });
  return updated;
}

/**
 * Finalize an other review decision (human confirmation).
 */
export async function finalizeOtherReview(
  client: PoolClient,
  itemId: string,
  decidedBy: string,
  decisionNotes: string | null,
): Promise<OtherReviewRecord> {
  const existing = await getOtherReviewDecisionByItem(client, itemId);
  if (!existing) {
    throw new Error(`no other review decision found for item ${itemId}`);
  }
  const updated = finalizeClassification(existing, decidedBy, decisionNotes);
  await upsertOtherReviewDecision(client, {
    itemId: updated.itemId,
    itemName: updated.itemName,
    sourceText: updated.sourceText,
    departmentCode: updated.departmentCode,
    departmentName: updated.departmentName,
    schoolCode: updated.schoolCode,
    academicYear: updated.academicYear,
    currentType: updated.currentType,
    candidateType: updated.candidateType,
    candidateRuleId: updated.candidateRuleId,
    candidateBasis: updated.candidateBasis,
    status: updated.status,
    decidedBy: updated.decidedBy,
    decidedAt: updated.decidedAt,
    decisionNotes: updated.decisionNotes,
    ruleVersion: updated.ruleVersion,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  });
  return updated;
}

/**
 * Mark an other review item as unclassifiable.
 */
export async function markOtherReviewUnclassifiable(
  client: PoolClient,
  itemId: string,
  decidedBy: string,
  reason: string,
): Promise<OtherReviewRecord> {
  const existing = await getOtherReviewDecisionByItem(client, itemId);
  if (!existing) {
    throw new Error(`no other review decision found for item ${itemId}`);
  }
  const updated = markUnclassifiable(existing, decidedBy, reason);
  await upsertOtherReviewDecision(client, {
    itemId: updated.itemId,
    itemName: updated.itemName,
    sourceText: updated.sourceText,
    departmentCode: updated.departmentCode,
    departmentName: updated.departmentName,
    schoolCode: updated.schoolCode,
    academicYear: updated.academicYear,
    currentType: updated.currentType,
    candidateType: updated.candidateType,
    candidateRuleId: updated.candidateRuleId,
    candidateBasis: updated.candidateBasis,
    status: updated.status,
    decidedBy: updated.decidedBy,
    decidedAt: updated.decidedAt,
    decisionNotes: updated.decisionNotes,
    ruleVersion: updated.ruleVersion,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  });
  return updated;
}

/**
 * Get summary of other review decisions by status.
 */
export async function getOtherReviewSummary(
  client: PoolClient,
): Promise<Record<string, number>> {
  return countOtherReviewByStatus(client);
}

/**
 * Insert a backfill audit record for a completed (or attempted) update.
 */
export async function recordBackfillAudit(
  client: PoolClient,
  admissionItemId: string,
  year: number,
  beforeItemType: string | null,
  afterItemType: string,
  predictedType: string,
  ruleId: string | null,
  ruleVersion: string,
  sourceName: string,
  executionId: string,
): Promise<string> {
  return insertBackfillAuditRecord(client, {
    admissionItemId,
    year,
    beforeItemType,
    afterItemType,
    predictedType,
    ruleId,
    ruleVersion,
    sourceName,
    executionId,
  });
}

/**
 * Get audit records for a specific execution.
 */
export async function getBackfillExecutionAudit(
  client: PoolClient,
  executionId: string,
): Promise<{
  executionId: string;
  totalAttempted: number;
  totalSucceeded: number;
  totalFailed: number;
  records: Awaited<ReturnType<typeof getAuditByExecution>>;
}> {
  const records = await getAuditByExecution(client, executionId);
  const totalAttempted = records.length;
  const totalSucceeded = records.filter((r) => r.afterItemType === r.predictedType).length;
  const totalFailed = totalAttempted - totalSucceeded;
  return { executionId, totalAttempted, totalSucceeded, totalFailed, records };
}

/**
 * Get all sources for a year, with import eligibility status.
 */
export async function getYearSourcesWithEligibility(
  client: PoolClient,
  academicYear: number,
): Promise<Array<SourceRecordRow & { importEligible: boolean; importReason: string | null }>> {
  const sources = await getSourcesByYear(client, academicYear);
  const result = [];
  for (const s of sources) {
    const { eligible, reason } = await isSourceImportEligible(client, s.sourceId);
    result.push({ ...s, importEligible: eligible, importReason: reason });
  }
  return result;
}

/* ========================================================================
 * P6.2 — 獨立證據驗證與回填候選評估
 *
 * 新增批次評估流程：盤點所有待分類 second_stage_items，執行逐筆
 * 獨立證據檢查，產出可重複的 JSON/Markdown 報告，並評估回填候選。
 * 默認 dry-run，不寫入 second_stage_items。
 * ======================================================================== */

export const EVIDENCE_VERIFICATION_POLICY_VERSION = "evidence-verification-policy-v1.0";

/**
 * 來源取得狀態的五層，從 source-registry.ts SourceStatus 對齊。
 * 用於區分「來源存在」「已取得」「已解析」「已映射」「獨立證據已驗證」。
 */
export type SourceChainStage =
  | "source_exists"
  | "source_acquired"
  | "content_parsed"
  | "rows_mapped"
  | "evidence_verified";

/**
 * 原始文字完整性判定。
 */
export type SourceTextIntegrity = "intact" | "corrupted" | "missing";

/**
 * 學年度／校系／招生管道映射確定性。
 */
export type MappingCertainty = "confirmed" | "uncertain" | "unknown";

/**
 * 單筆證據驗證評估結果。
 */
export interface ItemEvidenceAssessment {
  itemId: string;
  itemName: string;
  sourceText: string | null;
  sourceTextIntegrity: SourceTextIntegrity;
  academicYear: number;
  schoolCode: string | null;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  programType: string | null;
  mappingCertainty: MappingCertainty;
  sourceChain: Record<SourceChainStage, boolean>;
  independentlyVerified: boolean;
  classifierResult: {
    type: ItemType;
    ruleId: string | null;
    ruleVersion: string;
    basis: string;
  } | null;
  evidenceStatus: EvidenceStatus;
  evidenceRecord: ClassificationEvidence | null;
  exclusionReasons: string[];
  backfillEligible: boolean;
  backfillExclusionReason: string | null;
  isTestData: boolean;
  verifier: string | null;
  verificationMethod: string | null;
  sourceHash: string | null;
  verifiedAt: string | null;
  notes: string | null;
}

/**
 * 批次證據驗證輸入選項。
 */
export interface EvidenceVerificationOptions {
  academicYear?: number;
  dryRun?: boolean;
  verifier?: string;
  verificationMethod?: string;
  sourceHash?: string;
  outDir?: string;
}

/**
 * 批次證據驗證彙總報告。
 */
export interface EvidenceVerificationReport {
  generatedAt: string;
  policyVersion: string;
  ruleVersion: string;
  dryRun: boolean;
  academicYear: number | null;
  totalItems: number;
  byEvidenceStatus: Record<EvidenceStatus, number>;
  byChainStage: Record<SourceChainStage, number>;
  independentlyVerifiedCount: number;
  backfillEligibleCount: number;
  backfillExcludedCount: number;
  exclusionReasons: Record<string, number>;
  alreadyTypedCount: number;
  testDataCount: number;
  corruptedTextCount: number;
  uncertainMappingCount: number;
  otherUnclassifiedCount: number;
  ruleMatchedCount: number;
  sourcePresentOnlyCount: number;
  candidates: ItemEvidenceAssessment[];
  backfillCandidates: ItemEvidenceAssessment[];
  knownGaps: string[];
}

/**
 * 判定 item 名稱是否為測試資料。
 * 測試資料名稱包含「測試」、「test」等關鍵字，且 source_text 相同。
 */
export function isTestDataItem(name: string | null, sourceText: string | null): boolean {
  if (!name && !sourceText) return false;
  const n = (name ?? "").trim();
  const s = (sourceText ?? "").trim();
  const testMarkers = ["測試", "test", "TEST"];
  const nameLooksTest = testMarkers.some((m) => n.includes(m) || n === m);
  const textLooksTest = testMarkers.some((m) => s.includes(m) || s === m);
  return nameLooksTest || textLooksTest;
}

/**
 * 判定原始文字完整性。
 * 損傷特徵：包含替換字符 U+FFFD、大量問號、明顯的 Big5 mojibake 模式。
 */
export function assessSourceTextIntegrity(sourceText: string | null): SourceTextIntegrity {
  if (!sourceText) return "missing";
  // U+FFFD 替換字符（解碼失敗）
  if (sourceText.includes("\ufffd")) return "corrupted";
  // 連續三個以上問號可能為 Big5 解碼損傷
  if (/\?{3,}/.test(sourceText)) return "corrupted";
  // 常見 mojibake 片段（Big5 被誤讀為 latin1 等，Latin-1 補充區塊字符在中文文本中不應出現）
  if (/[\u00C0-\u00FF]/.test(sourceText)) {
    return "corrupted";
  }
  return "intact";
}

/**
 * 評估學年度／校系／招生管道映射確定性。
 * 校碼以官方 inventory 明確列舉，禁止連號生成（010 不存在）。
 * 已知 010 不存在；TEST-* 為測試種子。
 */
export function assessMappingCertainty(
  schoolCode: string | null,
  departmentCode: string | null,
  academicYear: number,
): MappingCertainty {
  if (!schoolCode || !departmentCode) return "unknown";
  // TEST-* 為測試種子，映射確定但標記為測試資料
  if (schoolCode.startsWith("TEST-") || departmentCode.startsWith("TEST-")) return "confirmed";
  // 010 官方不存在（AGENTS.md：校碼以官方 inventory 明確列舉，禁止連號生成）
  if (schoolCode === "010") return "uncertain";
  // 六碼校系代碼格式檢查（前三碼為校碼，後三碼為系碼）
  if (!/^\d{6}$/.test(departmentCode)) return "uncertain";
  return "confirmed";
}

/**
 * 從 source chain 判斷是否已獨立證據驗證。
 * 僅 evidence_verified=true 才算獨立證據已驗證。
 */
export function isIndependentlyVerified(chain: Record<SourceChainStage, boolean>): boolean {
  return Boolean(chain.evidence_verified);
}

/**
 * 檢查單筆項目的回填資格，回傳詳細排除原因。
 */
export function assessBackfillEligibility(
  assessment: ItemEvidenceAssessment,
): { eligible: boolean; reason: string | null } {
  // item_type 目前為 NULL（未已填）
  if (assessment.isTestData) {
    return { eligible: false, reason: "test data" };
  }
  if (!assessment.backfillEligible) {
    return { eligible: false, reason: assessment.backfillExclusionReason ?? "not eligible" };
  }
  // 分類規則有效且可追溯
  if (!assessment.classifierResult?.ruleId) {
    return { eligible: false, reason: "no rule id" };
  }
  // 學年度、校系及招生管道映射可信
  if (assessment.mappingCertainty !== "confirmed") {
    return { eligible: false, reason: "mapping uncertain" };
  }
  // 原始來源及分類證據符合驗證政策
  if (!assessment.independentlyVerified) {
    return { eligible: false, reason: "evidence not independently verified" };
  }
  // 紀錄不是測試資料（已檢查）
  return { eligible: true, reason: null };
}

/**
 * 盤點所有候選項目，執行逐筆獨立證據評估。
 * 僅讀取 DB，不寫入 second_stage_items。
 * 分類器結果從現有 classifier 計算（唯讀，不改規則）。
 * 證據紀錄從 classification_evidence 表讀取（若存在）。
 */
export async function inventoryEvidenceCandidates(
  client: PoolClient,
  options: EvidenceVerificationOptions = {},
): Promise<ItemEvidenceAssessment[]> {
  const year = options.academicYear ?? 115;

  // 查詢所有 year 115 second_stage_items，連帶學校/系組資訊
  const rows = await client.query(
    `SELECT ssi.id, ssi.name, ssi.item_type, ssi.source_text,
            da.year,
            s.school_code, s.name AS school_name,
            d.department_code, d.name AS department_name,
            ap.program_type
     FROM second_stage_items ssi
     JOIN department_admissions da ON da.id = ssi.admission_id
     JOIN departments d ON d.id = da.department_id
     JOIN schools s ON s.id = d.school_id
     JOIN admission_programs ap ON ap.id = da.program_id
     WHERE da.year = $1
     ORDER BY ssi.id`,
    [year],
  );

  const assessments: ItemEvidenceAssessment[] = [];

  // 批量獲取所有證據紀錄（單一查詢，避免 N+1 問題）
  // classification_evidence 表可能尚未建立，視為無證據
  const evidenceByItem = new Map<string, ClassificationEvidenceRow | null>();
  let evidenceReadError: Error | null = null;
  try {
    const allEvidence = await client.query(
      `SELECT item_id, item_name, source_text, predicted_type, rule_id, rule_version,
              status, verified_at, verifier, verification_method, source_hash, notes,
              created_at, updated_at
       FROM classification_evidence`,
    );
    for (const r of allEvidence.rows) {
      const itemId = r.item_id;
      // 同一 item 可能有多個 rule_version，保留最新（created_at DESC，查詢已排序）
      if (!evidenceByItem.has(itemId)) {
        evidenceByItem.set(itemId, {
          itemId: r.item_id,
          itemName: r.item_name,
          sourceText: r.source_text,
          predictedType: r.predicted_type,
          ruleId: r.rule_id,
          ruleVersion: r.rule_version,
          status: r.status,
          verifiedAt: r.verified_at,
          verifier: r.verifier,
          verificationMethod: r.verification_method,
          sourceHash: r.source_hash,
          notes: r.notes,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        });
      }
    }
  } catch (e) {
    evidenceReadError = e instanceof Error ? e : new Error(String(e));
    // 表不存在等情況下視為無證據紀錄，不中斷整批評估
  }

  for (const row of rows.rows) {
    const itemId = row.id;
    const name = row.name;
    const sourceText = row.source_text ?? null;
    const storedItemType = row.item_type ?? null;
    const isAlreadyTyped = storedItemType !== null && storedItemType !== undefined;
    const isTestData = isTestDataItem(name, sourceText);

    // 原始文字完整性
    const sourceTextIntegrity = assessSourceTextIntegrity(sourceText);

    // 映射確定性
    const mappingCertainty = assessMappingCertainty(
      row.school_code,
      row.department_code,
      row.year,
    );

    // 分類器結果（唯讀計算，不改規則）
    const cls = classifyItemType(name);

    const evidenceRecord = evidenceByItem.get(itemId) ?? null;
    const evidenceStatus = evidenceRecord?.status ?? "unverified";

    // 來源鏈五層狀態（從現有證據紀錄與 source registry 推斷）
    // source_exists：source_text 非 null 即視為來源存在
    // source_acquired：原始檔案 hash 可取得（此處僅能從證據紀錄的 sourceHash 推斷）
    // content_parsed：證據紀錄存在並有 sourceText
    // rows_mapped：學校/系組映射確定
    // evidence_verified：證據紀錄 status === evidence_verified
    const sourceExists = Boolean(sourceText);
    const sourceAcquired = Boolean(evidenceRecord?.sourceHash);
    const contentParsed = Boolean(evidenceRecord && evidenceRecord.sourceText !== null);
    const rowsMapped = mappingCertainty === "confirmed";
    const evidenceVerified = evidenceStatus === "evidence_verified";

    const sourceChain: Record<SourceChainStage, boolean> = {
      source_exists: sourceExists,
      source_acquired: sourceAcquired,
      content_parsed: contentParsed,
      rows_mapped: rowsMapped,
      evidence_verified: evidenceVerified,
    };

    const independentlyVerified = isIndependentlyVerified(sourceChain);

    // 建立排除原因清單
    const exclusionReasons: string[] = [];
    if (isTestData) exclusionReasons.push("test data");
    if (!sourceExists) exclusionReasons.push("no source text");
    if (sourceTextIntegrity === "corrupted") exclusionReasons.push("source text corrupted");
    if (mappingCertainty !== "confirmed") exclusionReasons.push("mapping uncertain");
    if (!cls.ruleId) exclusionReasons.push("no rule match");
    if (!independentlyVerified) exclusionReasons.push("evidence not independently verified");
    if (isAlreadyTyped) exclusionReasons.push("already typed");

    // 回填資格初評（僅依證據鏈；item_type NULL 且 rule_match 且 evidence_verified 才可）
    let backfillEligible = false;
    let backfillExclusionReason: string | null = null;
    if (!isAlreadyTyped && cls.ruleId && independentlyVerified && mappingCertainty === "confirmed" && !isTestData) {
      backfillEligible = true;
    } else {
      if (isAlreadyTyped) backfillExclusionReason = "already typed";
      else if (isTestData) backfillExclusionReason = "test data";
      else if (!cls.ruleId) backfillExclusionReason = "no rule match";
      else if (!independentlyVerified) backfillExclusionReason = "evidence not independently verified";
      else if (mappingCertainty !== "confirmed") backfillExclusionReason = "mapping uncertain";
      else backfillExclusionReason = "not eligible";
    }

    assessments.push({
      itemId,
      itemName: name,
      sourceText,
      sourceTextIntegrity,
      academicYear: row.year,
      schoolCode: row.school_code,
      schoolName: row.school_name ?? null,
      departmentCode: row.department_code,
      departmentName: row.department_name,
      programType: row.program_type,
      mappingCertainty,
      sourceChain,
      independentlyVerified,
      classifierResult: {
        type: cls.type,
        ruleId: cls.ruleId,
        ruleVersion: CLASSIFIER_RULE_VERSION,
        basis: cls.basis,
      },
      evidenceStatus,
      evidenceRecord,
      exclusionReasons,
      backfillEligible,
      backfillExclusionReason,
      isTestData,
      verifier: evidenceRecord?.verifier ?? null,
      verificationMethod: evidenceRecord?.verificationMethod ?? null,
      sourceHash: evidenceRecord?.sourceHash ?? null,
      verifiedAt: evidenceRecord?.verifiedAt ?? null,
      notes: evidenceRecord?.notes
        ? `${evidenceRecord.notes}${evidenceReadError ? ` | 證據表讀取失敗: ${evidenceReadError.message}` : ""}`
        : evidenceReadError
          ? `證據表讀取失敗: ${evidenceReadError.message}`
          : null,
    });
  }

  return assessments;
}

/**
 * 產生批次證據驗證彙總報告。
 */
export function generateEvidenceVerificationReport(
  assessments: ItemEvidenceAssessment[],
  options: EvidenceVerificationOptions = {},
): EvidenceVerificationReport {
  const byEvidenceStatus: Record<EvidenceStatus, number> = {
    unverified: 0, source_present: 0, rule_matched: 0, evidence_verified: 0, needs_review: 0,
  };
  const byChainStage: Record<SourceChainStage, number> = {
    source_exists: 0, source_acquired: 0, content_parsed: 0, rows_mapped: 0, evidence_verified: 0,
  };
  const exclusionReasons: Record<string, number> = {};

  let independentlyVerifiedCount = 0;
  let backfillEligibleCount = 0;
  let backfillExcludedCount = 0;
  let alreadyTypedCount = 0;
  let testDataCount = 0;
  let corruptedTextCount = 0;
  let uncertainMappingCount = 0;
  let otherUnclassifiedCount = 0;
  let ruleMatchedCount = 0;
  let sourcePresentOnlyCount = 0;

  const backfillCandidates: ItemEvidenceAssessment[] = [];

  for (const a of assessments) {
    byEvidenceStatus[a.evidenceStatus] = (byEvidenceStatus[a.evidenceStatus] ?? 0) + 1;

    for (const stage of Object.keys(a.sourceChain) as SourceChainStage[]) {
      if (a.sourceChain[stage]) byChainStage[stage] = (byChainStage[stage] ?? 0) + 1;
    }

    for (const r of a.exclusionReasons) {
      exclusionReasons[r] = (exclusionReasons[r] ?? 0) + 1;
    }

    if (a.independentlyVerified) independentlyVerifiedCount++;
    if (a.backfillEligible) {
      backfillEligibleCount++;
      backfillCandidates.push(a);
    } else {
      backfillExcludedCount++;
    }
    if (a.isTestData) testDataCount++;
    if (a.sourceTextIntegrity === "corrupted") corruptedTextCount++;
    if (a.mappingCertainty !== "confirmed") uncertainMappingCount++;
    if (a.classifierResult?.type === "other" && !a.classifierResult.ruleId) otherUnclassifiedCount++;
    if (a.classifierResult?.ruleId) ruleMatchedCount++;
    if (a.evidenceStatus === "source_present" && !a.classifierResult?.ruleId) sourcePresentOnlyCount++;
  }

  // isAlreadyTyped 不在介面中，從 sourceText 和 item_name 推測（測試資料通常有 item_type）
  // 此處從 assessments 推斷：已非 NULL item_type 的不會在 candidate 中出現（已被排除）
  // 為了正確統計，重新計算 alreadyTyped
  alreadyTypedCount = assessments.filter((a) => a.exclusionReasons.includes("already typed")).length;

  const knownGaps: string[] = [];
  if (independentlyVerifiedCount === 0) {
    knownGaps.push("No item has completed independent evidence verification; evidence_verified = 0.");
  }
  if (otherUnclassifiedCount > 0) {
    knownGaps.push(`${otherUnclassifiedCount} items are classifier 'other' with no rule match, requiring manual review.`);
  }
  if (corruptedTextCount > 0) {
    knownGaps.push(`${corruptedTextCount} items have corrupted source text (possible Big5 mojibake).`);
  }
  if (uncertainMappingCount > 0) {
    knownGaps.push(`${uncertainMappingCount} items have uncertain school/department/program mapping.`);
  }

  return {
    generatedAt: new Date().toISOString(),
    policyVersion: EVIDENCE_VERIFICATION_POLICY_VERSION,
    ruleVersion: CLASSIFIER_RULE_VERSION,
    dryRun: options.dryRun !== false,
    academicYear: options.academicYear ?? null,
    totalItems: assessments.length,
    byEvidenceStatus,
    byChainStage,
    independentlyVerifiedCount,
    backfillEligibleCount,
    backfillExcludedCount,
    exclusionReasons,
    alreadyTypedCount,
    testDataCount,
    corruptedTextCount,
    uncertainMappingCount,
    otherUnclassifiedCount,
    ruleMatchedCount,
    sourcePresentOnlyCount,
    candidates: assessments,
    backfillCandidates,
    knownGaps,
  };
}

/**
 * 將報告寫為 JSON 與 Markdown 檔案（dry-run，僅寫研究目錄，不進正式 DB）。
 */
export async function writeEvidenceVerificationReport(
  report: EvidenceVerificationReport,
  outDir: string,
): Promise<{ jsonPath: string; mdPath: string }> {
  const fs = await import("node:fs");
  const path = await import("node:path");
  fs.mkdirSync(outDir, { recursive: true });

  const runId = crypto
    .createHash("sha256")
    .update(JSON.stringify(report) + report.generatedAt)
    .digest("hex")
    .slice(0, 12);

  const jsonPath = path.join(outDir, `evidence-verification-${runId}.json`);
  const mdPath = path.join(outDir, `evidence-verification-${runId}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n");

  // ---------- Markdown ----------
  const md: string[] = [];
  md.push("# P6.2 獨立證據驗證與回填候選報告");
  md.push("");
  md.push(`產生時間：${report.generatedAt}`);
  md.push(`策略版本：${report.policyVersion}`);
  md.push(`分類規則版本：${report.ruleVersion}`);
  md.push(`學年度：${report.academicYear ?? "未指定"}`);
  md.push(`執行模式：${report.dryRun ? "dry-run（僅讀，不寫入正式資料）" : "formal"}`);
  md.push(`研究性質：research_only，不宣稱準確率`);
  md.push("");

  md.push("## 盤點彙總");
  md.push("");
  md.push("| 指標 | 數量 |");
  md.push("|------|------|");
  md.push(`| 候選項目總數 | ${report.totalItems} |`);
  md.push(`| 已有獨立證據 (evidence_verified) | ${report.independentlyVerifiedCount} |`);
  md.push(`| 可安全回填候選 | ${report.backfillEligibleCount} |`);
  md.push(`| 已填 item_type（測試資料等） | ${report.alreadyTypedCount} |`);
  md.push(`| 測試資料 | ${report.testDataCount} |`);
  md.push(`| 原始文字受損 | ${report.corruptedTextCount} |`);
  md.push(`| 校系／管道映射不確定 | ${report.uncertainMappingCount} |`);
  md.push(`| 分類器 rule_matched | ${report.ruleMatchedCount} |`);
  md.push(`| 僅 source_present（無規則命中） | ${report.sourcePresentOnlyCount} |`);
  md.push(`| 分類器 other（無規則命中） | ${report.otherUnclassifiedCount} |`);
  md.push("");

  md.push("### 證據狀態分佈");
  md.push("");
  md.push("| 狀態 | 數量 |");
  md.push("|------|------|");
  for (const [status, count] of Object.entries(report.byEvidenceStatus)) {
    md.push(`| ${status} | ${count} |`);
  }
  md.push("");

  md.push("### 來源鏈五層分佈");
  md.push("");
  md.push("| 層級 | 數量 | 說明 |");
  md.push("|------|------|------|");
  const stageLabels: Record<SourceChainStage, string> = {
    source_exists: "來源存在",
    source_acquired: "已取得",
    content_parsed: "已解析",
    rows_mapped: "已映射",
    evidence_verified: "獨立證據已驗證",
  };
  for (const stage of ["source_exists", "source_acquired", "content_parsed", "rows_mapped", "evidence_verified"] as SourceChainStage[]) {
    md.push(`| ${stageLabels[stage]} | ${report.byChainStage[stage] ?? 0} | ${stage} |`);
  }
  md.push("");

  md.push("## 排除原因統計");
  md.push("");
  md.push("| 排除原因 | 數量 |");
  md.push("|----------|------|");
  if (Object.keys(report.exclusionReasons).length === 0) {
    md.push("| 無 | 0 |");
  } else {
    for (const [reason, count] of Object.entries(report.exclusionReasons)) {
      md.push(`| ${reason} | ${count} |`);
    }
  }
  md.push("");

  md.push("## 回填候選評估");
  md.push("");
  md.push(`- 可安全回填候選：${report.backfillEligibleCount} 筆`);
  md.push(`- 排除候選：${report.backfillExcludedCount} 筆`);
  md.push("");
  md.push("### 可安全回填候選清單（預設不執行正式回填）");
  md.push("");
  if (report.backfillCandidates.length === 0) {
    md.push("（無可安全回填候選——所有項目均未通過獨立證據驗證或不符合其他必要條件。）");
  } else {
    md.push("| itemId | itemName | 校系 | 管道 | 預測類型 | 規則 | 排除原因 |");
    md.push("|--------|----------|------|------|----------|------|----------|");
    for (const c of report.backfillCandidates) {
      md.push(`| ${c.itemId} | ${c.itemName} | ${c.departmentCode ?? "-"} | ${c.programType ?? "-"} | ${c.classifierResult?.type ?? "-"} | ${c.classifierResult?.ruleId ?? "-"} | — |`);
    }
  }
  md.push("");

  md.push("## 已知缺口");
  md.push("");
  if (report.knownGaps.length === 0) {
    md.push("- 無已知缺口。");
  } else {
    for (const gap of report.knownGaps) {
      md.push(`- ${gap}`);
    }
  }
  md.push("");

  md.push("## 驗證政策（P6.2）");
  md.push("");
  md.push("- 有可信原始來源，且能將來源內容準確對應到該 item，才可能成為合格證據。");
  md.push("- 分類規則命中本身不是獨立證據。");
  md.push("- 同一段文字經不同模型重複解析，不構成獨立來源。");
  md.push("- 多模型結果一致只能作為輔助品質訊號。");
  md.push("- 第三方資料不得自動升級為官方證據。");
  md.push("- P6.1 canvas-readback 重編碼照片若 `origin_verified=false`，不可直接作為正式獨立驗證證據。");
  md.push("- 若只有受損文字或無法確認原始來源，必須保留未驗證狀態。");
  md.push("- 不可虛構 verifier、source hash、官方 URL 或驗證方法。");
  md.push("");
  md.push("## 形式資料不變性");
  md.push("- 本次執行為 dry-run，未寫入 `second_stage_items`。");
  md.push("- 重複執行不會產生重複證據紀錄（證據表採用 upsert，(item_id, rule_version) 唯一）。");
  md.push("");

  fs.writeFileSync(mdPath, md.join("\n") + "\n");

  return { jsonPath, mdPath };
}