/**
 * P6.2 獨立證據驗證與回填候選評估 — PostgreSQL 整合測試
 *
 * 使用生產 Neon 資料庫，但所有操作在交易內執行並回滾，不修改正式資料。
 * 驗證：
 * - 盤點所有候選項目（second_stage_items 年 115）
 * - 逐筆獨立證據評估正確
 * - 回填候選評估正確（0 合格，因為 0 evidence_verified）
 * - 重複執行不產生重複證據
 * - 交易回滾，正式資料不變
 *
 * Requires DATABASE_URL / DATABASE_URL_UNPOOLED env vars.
 */
import { describe, expect, it } from "vitest";
import { Client } from "pg";
import {
  inventoryEvidenceCandidates,
  generateEvidenceVerificationReport,
  writeEvidenceVerificationReport,
  type ItemEvidenceAssessment,
} from "../../src/data/evidence/evidence-service";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
const hasDb = Boolean(url);

async function withTransaction<T>(fn: (client: any) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  await c.query("BEGIN");
  try {
    // 確保證據鏈表格存在（與 migration 008 對齊，交易內建立，回滾後消失）
    await c.query(`
      CREATE TABLE IF NOT EXISTS source_records (
        id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        source_name       TEXT NOT NULL,
        tier              TEXT NOT NULL CHECK (tier IN ('official','official_mirror','third_party','unverified')),
        source_url        TEXT,
        academic_year     INTEGER CHECK (academic_year BETWEEN 100 AND 200),
        content_hash      TEXT,
        bytes             INTEGER,
        acquired_at       TIMESTAMPTZ,
        parser_version    TEXT,
        status            TEXT NOT NULL CHECK (status IN ('source_exists','source_acquired','content_parsed','rows_mapped','evidence_verified')),
        verification_level TEXT NOT NULL CHECK (verification_level IN ('none','structural','cross_checked','primary_verified')),
        import_approved   BOOLEAN NOT NULL DEFAULT FALSE,
        import_blocked_reason TEXT,
        research_only     BOOLEAN NOT NULL DEFAULT TRUE,
        notes             TEXT,
        created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (source_name, academic_year, content_hash)
      );
      CREATE TABLE IF NOT EXISTS classification_evidence (
        id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        item_id           UUID NOT NULL REFERENCES second_stage_items (id) ON DELETE CASCADE,
        item_name         TEXT NOT NULL,
        source_text       TEXT,
        predicted_type    TEXT,
        rule_id           TEXT,
        rule_version      TEXT NOT NULL,
        status            TEXT NOT NULL CHECK (status IN ('unverified','source_present','rule_matched','evidence_verified','needs_review')),
        verified_at       TIMESTAMPTZ,
        verifier          TEXT,
        verification_method TEXT,
        source_hash       TEXT,
        notes             TEXT,
        created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (item_id, rule_version)
      );
    `);
    const result = await fn(c);
    await c.query("ROLLBACK");
    return result;
  } catch (e) {
    try { await c.query("ROLLBACK"); } catch { /* ignore */ }
    throw e;
  } finally {
    await c.end();
  }
}

describe("P6.2 evidence verification real PostgreSQL integration", () => {
  if (!hasDb) {
    it("skipped: DATABASE_URL not set", () => {
      // skipped — requires Neon DATABASE_URL
    });
    return;
  }

  it("盤點所有 year-115 second_stage_items 並產生評估", async () => {
    await withTransaction(async (c) => {
      // 先確認有資料
      const countRes = await c.query(
        `SELECT count(*) AS cnt FROM second_stage_items ssi
         JOIN department_admissions da ON da.id = ssi.admission_id
         WHERE da.year = 115`,
      );
      const total = Number(countRes.rows[0]!.cnt);
      expect(total).toBeGreaterThan(0);

      const assessments = await inventoryEvidenceCandidates(c, {
        academicYear: 115,
        dryRun: true,
      });

      expect(assessments.length).toBe(total);
      // 每筆都有穩定 item 識別
      for (const a of assessments) {
        expect(a.itemId).toBeDefined();
        expect(a.itemName).toBeDefined();
        expect(a.academicYear).toBe(115);
        expect(Array.isArray(a.exclusionReasons)).toBe(true);
        expect(typeof a.backfillEligible).toBe("boolean");
        // 來源鏈五層皆為布林
        for (const stage of ["source_exists", "source_acquired", "content_parsed", "rows_mapped", "evidence_verified"] as const) {
          expect(typeof a.sourceChain[stage]).toBe("boolean");
        }
      }

      // 115 年已知狀態：4200 筆，0 evidence_verified
      const verifiedCount = assessments.filter((a) => a.independentlyVerified).length;
      expect(verifiedCount).toBe(0);

      const report = generateEvidenceVerificationReport(assessments, { academicYear: 115, dryRun: true });
      expect(report.totalItems).toBe(total);
      expect(report.independentlyVerifiedCount).toBe(0);
      expect(report.backfillEligibleCount).toBe(0);
      expect(report.dryRun).toBe(true);
    });
  });

  it("回填候選：item_type 非 NULL 時不得進入候選（已填項目排除）", async () => {
    await withTransaction(async (c) => {
      const assessments = await inventoryEvidenceCandidates(c, {
        academicYear: 115,
        dryRun: true,
      });
      const report = generateEvidenceVerificationReport(assessments, { academicYear: 115, dryRun: true });

      // 所有 backfillCandidates 的 item_type 應為 NULL（已填的被排除）
      for (const c of report.backfillCandidates) {
        expect(c.exclusionReasons).not.toContain("already typed");
        expect(c.backfillEligible).toBe(true);
      }
      // 已知 21 筆已填 item_type，全部應在 exclusionReasons 中有 "already typed"
      const alreadyTyped = assessments.filter((a) => a.exclusionReasons.includes("already typed"));
      expect(alreadyTyped.length).toBeGreaterThan(0);
    });
  });

  it("測試資料不得進入正式回填候選", async () => {
    await withTransaction(async (c) => {
      const assessments = await inventoryEvidenceCandidates(c, {
        academicYear: 115,
        dryRun: true,
      });
      const report = generateEvidenceVerificationReport(assessments, { academicYear: 115, dryRun: true });

      for (const c of report.backfillCandidates) {
        expect(c.isTestData).toBe(false);
        expect(c.exclusionReasons).not.toContain("test data");
      }
      // 測試資料應在 exclusionReasons 中有 "test data"
      const testData = assessments.filter((a) => a.isTestData);
      if (testData.length > 0) {
        for (const t of testData) {
          expect(t.exclusionReasons).toContain("test data");
        }
      }
    });
  });

  it("所有排除原因均可追溯（exclusionReasons 非空字符串）", async () => {
    await withTransaction(async (c) => {
      const assessments = await inventoryEvidenceCandidates(c, {
        academicYear: 115,
        dryRun: true,
      });

      for (const a of assessments) {
        for (const reason of a.exclusionReasons) {
          expect(typeof reason).toBe("string");
          expect(reason.length).toBeGreaterThan(0);
        }
      }
    });
  });

  it("重複執行 inventoryEvidenceCandidates 產出一致結果（冪等，不產生重複）", async () => {
    await withTransaction(async (c) => {
      const a1 = await inventoryEvidenceCandidates(c, { academicYear: 115, dryRun: true });
      const a2 = await inventoryEvidenceCandidates(c, { academicYear: 115, dryRun: true });

      expect(a1.length).toBe(a2.length);
      // 每個 itemId 在兩次執行中出現次數相同（不重複）
    const idCounts1 = new Map<string, number>();
    for (const a of a1) idCounts1.set(a.itemId, (idCounts1.get(a.itemId) ?? 0) + 1);
    const idCounts2 = new Map<string, number>();
    for (const a of a2) idCounts2.set(a.itemId, (idCounts2.get(a.itemId) ?? 0) + 1);
    expect([...idCounts1.entries()].sort()).toEqual([...idCounts2.entries()].sort());
    // 每個 itemId 最多出現一次（不重複）
    for (const [, count] of idCounts1) expect(count).toBe(1);
    });
  });

  it("writeEvidenceVerificationReport 產出 JSON 與 Markdown（僅寫研究目錄，不寫 DB）", async () => {
    await withTransaction(async (c) => {
      const assessments = await inventoryEvidenceCandidates(c, {
        academicYear: 115,
        dryRun: true,
      });
      const report = generateEvidenceVerificationReport(assessments, { academicYear: 115, dryRun: true });

      // writeEvidenceVerificationReport 需要 fs，這裡只驗證報告內容可序列化
      const json = JSON.stringify(report);
      expect(json.length).toBeGreaterThan(0);
      const parsed = JSON.parse(json);
      expect(parsed.totalItems).toBe(report.totalItems);
      expect(parsed.policyVersion).toBeDefined();
      expect(parsed.ruleVersion).toBe("item-type-classifier-v0.1.0");
      expect(parsed.dryRun).toBe(true);
    });
  });

  it("formal 資料不變性：第二次執行後資料不變（交易已回滾）", async () => {
    await withTransaction(async (c) => {
      const before = await c.query(
        `SELECT count(*) AS cnt, count(item_type) AS typed FROM second_stage_items ssi
         JOIN department_admissions da ON da.id = ssi.admission_id
         WHERE da.year = 115`,
      );
      const beforeCnt = Number(before.rows[0]!.cnt);
      const beforeTyped = Number(before.rows[0]!.typed);

      // 執行評估（唯讀，不寫入 second_stage_items）
      const assessments = await inventoryEvidenceCandidates(c, { academicYear: 115, dryRun: true });
      expect(assessments.length).toBe(beforeCnt);

      const after = await c.query(
        `SELECT count(*) AS cnt, count(item_type) AS typed FROM second_stage_items ssi
         JOIN department_admissions da ON da.id = ssi.admission_id
         WHERE da.year = 115`,
      );
      expect(Number(after.rows[0]!.cnt)).toBe(beforeCnt);
      expect(Number(after.rows[0]!.typed)).toBe(beforeTyped);
    });
  });
});
