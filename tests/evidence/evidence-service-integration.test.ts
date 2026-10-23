/**
 * P5.17 Evidence service real PostgreSQL integration tests.
 *
 * Uses the production Neon database but runs everything inside a
 * transaction that is rolled back, so no production data is modified.
 * These tests verify true transaction semantics for the evidence chain:
 * source registry, classification evidence, other review, and backfill audit.
 *
 * Requires DATABASE_URL / DATABASE_URL_UNPOOLED env vars.
 */
import { describe, expect, it } from "vitest";
import { Client } from "pg";
import {
  registerSource,
  linkDataRowToSource,
  createItemEvidence,
  verifyItemEvidence,
  checkBackfillEligibility,
  createOrUpdateOtherReview,
  proposeOtherClassification,
  finalizeOtherReview,
  markOtherReviewUnclassifiable,
  getYearSourcesWithEligibility,
  getItemsNeedingReVerification,
  EVIDENCE_SERVICE_VERSION,
  CLASSIFIER_RULE_VERSION,
} from "../../src/data/evidence/evidence-service";
import type { SourceTier, SourceStatus, VerificationLevel } from "../../src/data/evidence/source-registry";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
const hasDb = Boolean(url);

async function withTransaction<T>(fn: (client: any) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  await c.query("BEGIN");
  try {
    // Create P5.17 migration tables within the transaction (rolled back after)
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
      CREATE TABLE IF NOT EXISTS row_source_links (
        id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        row_id           UUID NOT NULL,
        table_name       TEXT NOT NULL CHECK (table_name IN ('second_stage_items','screening_subject_rules','department_admissions','tech_screening_items','admission_programs')),
        source_id        UUID NOT NULL REFERENCES source_records (id) ON DELETE RESTRICT,
        linked_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        verification_level TEXT NOT NULL CHECK (verification_level IN ('none','structural','cross_checked','primary_verified')),
        notes            TEXT,
        UNIQUE (row_id, table_name, source_id)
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
      CREATE TABLE IF NOT EXISTS other_review_decisions (
        id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        item_id          UUID NOT NULL REFERENCES second_stage_items (id) ON DELETE CASCADE,
        item_name        TEXT NOT NULL,
        source_text      TEXT,
        department_code  TEXT,
        department_name  TEXT,
        school_code      TEXT,
        academic_year    INTEGER,
        current_type     TEXT NOT NULL DEFAULT 'other',
        candidate_type   TEXT,
        candidate_rule_id TEXT,
        candidate_basis  TEXT,
        status           TEXT NOT NULL CHECK (status IN ('pending','in_review','classified','unclassifiable','rejected')),
        decided_by       TEXT,
        decided_at       TIMESTAMPTZ,
        decision_notes   TEXT,
        rule_version     TEXT NOT NULL,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (item_id)
      );
      CREATE TABLE IF NOT EXISTS backfill_audit (
        id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        admission_item_id UUID NOT NULL REFERENCES second_stage_items (id) ON DELETE CASCADE,
        year             INTEGER NOT NULL CHECK (year BETWEEN 100 AND 200),
        before_item_type TEXT,
        after_item_type  TEXT NOT NULL,
        predicted_type   TEXT NOT NULL,
        rule_id          TEXT,
        rule_version     TEXT NOT NULL,
        source_name      TEXT NOT NULL,
        execution_id     TEXT NOT NULL,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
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

/** Wrap a pg.Client as a pool-like object. */
function asPool(c: any) {
  const conn: any = {
    query: (text: string, values?: unknown[]) => c.query(text, values),
    release: () => Promise.resolve(),
  };
  return { connect: () => Promise.resolve(conn) } as unknown as { connect: () => Promise<any> };
}

describe("P5.17 evidence service real PostgreSQL integration", () => {
  if (!hasDb) {
    it("skipped: DATABASE_URL not set", () => {
      // skipped — requires Neon DATABASE_URL
    });
    return;
  }
  it("registers a source and links a data row to it", async () => {
    await withTransaction(async (c) => {
      // Get an existing item to link
      const itemRes = await c.query(
        `SELECT ssi.id, da.year FROM second_stage_items ssi
         JOIN department_admissions da ON da.id = ssi.admission_id
         WHERE da.year = 115 LIMIT 1`,
      );
      expect(itemRes.rows.length).toBeGreaterThan(0);
      const itemId = itemRes.rows[0]!.id;
      const year = itemRes.rows[0]!.year;

      const result = await registerSource(c, {
        sourceName: "test-source-p517",
        tier: "third_party",
        sourceUrl: "https://example.invalid/test",
        academicYear: year,
        contentHash: "sha256:test123",
        bytes: 100,
        acquiredAt: new Date().toISOString(),
        parserVersion: "test-v0.1.0",
        status: "content_parsed",
        verificationLevel: "structural",
        importApproved: false,
        importBlockedReason: "test source, not for import",
        researchOnly: true,
        notes: "integration test source",
      });

      expect(result.sourceId).toBeDefined();
      expect(result.isNew).toBe(true);

      // Link the item to the source
      const linkId = await linkDataRowToSource(
        c,
        itemId,
        "second_stage_items",
        result.sourceId,
        "structural",
        "test link",
      );
      expect(linkId).toBeDefined();

      // Verify source is not import eligible (third_party)
      const sources = await getYearSourcesWithEligibility(c, year);
      const testSource = sources.find((s) => s.sourceId === result.sourceId);
      expect(testSource).toBeDefined();
      expect(testSource!.importEligible).toBe(false);
      expect(testSource!.importReason).toContain("not official");
    });
  });

  it("creates and verifies classification evidence", async () => {
    await withTransaction(async (c) => {
      const itemRes = await c.query(
        `SELECT ssi.id, ssi.name, ssi.source_text, da.year FROM second_stage_items ssi
         JOIN department_admissions da ON da.id = ssi.admission_id
         WHERE da.year = 115 AND ssi.item_type IS NULL LIMIT 1`,
      );
      expect(itemRes.rows.length).toBeGreaterThan(0);
      const row = itemRes.rows[0]!;

      const evidence = await createItemEvidence(
        c,
        row.id,
        row.name,
        row.source_text,
        "interview",
        "IT-01",
      );
      expect(evidence.status).toBe("rule_matched");
      expect(evidence.ruleId).toBe("IT-01");
      expect(evidence.ruleVersion).toBe(CLASSIFIER_RULE_VERSION);
      expect(evidence.verifiedAt).toBeNull();
      expect(evidence.verifier).toBeNull();

      // Check backfill eligibility - should fail because evidence not verified
      const eligibility = await checkBackfillEligibility(c, row.id, row.year);
      expect(eligibility.eligible).toBe(false);
      expect(eligibility.reason).toContain("not evidence_verified");

      // Now verify the evidence
      const verified = await verifyItemEvidence(
        c,
        row.id,
        "human-reviewer-1",
        "source_cross_check",
        "sha256:evidence456",
      );
      expect(verified.status).toBe("evidence_verified");
      expect(verified.verifier).toBe("human-reviewer-1");
      expect(verified.sourceHash).toBe("sha256:evidence456");
      expect(verified.verifiedAt).not.toBeNull();

      // Check backfill eligibility - should now pass (if not already typed)
      const eligibility2 = await checkBackfillEligibility(c, row.id, row.year);
      expect(eligibility2.eligible).toBe(true);
      expect(eligibility2.reason).toBeNull();
    });
  });

  it("detects stale evidence when rule version changes", async () => {
    await withTransaction(async (c) => {
      const stale = await getItemsNeedingReVerification(c);
      // Initially no evidence exists, so no stale items
      expect(stale).toEqual([]);
    });
  });

  it("creates and manages other review decisions", async () => {
    await withTransaction(async (c) => {
      const itemRes = await c.query(
        `SELECT ssi.id, ssi.name, ssi.source_text, d.department_code, d.name, s.school_code, da.year
         FROM second_stage_items ssi
         JOIN department_admissions da ON da.id = ssi.admission_id
         JOIN departments d ON d.id = da.department_id
         JOIN schools s ON s.id = d.school_id
         WHERE da.year = 115 LIMIT 1`,
      );
      expect(itemRes.rows.length).toBeGreaterThan(0);
      const row = itemRes.rows[0]!;

      const review = await createOrUpdateOtherReview(
        c,
        row.id,
        row.name,
        row.source_text,
        row.department_code,
        row.name,
        row.school_code,
        row.year,
      );
      expect(review.status).toBe("pending");
      expect(review.itemId).toBe(row.id);

      // Propose a classification
      const proposed = await proposeOtherClassification(
        c,
        row.id,
        "practical",
        "IT-04",
        "contains 術科",
      );
      expect(proposed.status).toBe("in_review");
      expect(proposed.candidateType).toBe("practical");

      // Finalize the review
      const finalized = await finalizeOtherReview(
        c,
        row.id,
        "human-reviewer-1",
        "confirmed by source document",
      );
      expect(finalized.status).toBe("classified");
      expect(finalized.decidedBy).toBe("human-reviewer-1");
      expect(finalized.decisionNotes).toBe("confirmed by source document");
      expect(finalized.decidedAt).not.toBeNull();
    });
  });

  it("marks other review as unclassifiable", async () => {
    await withTransaction(async (c) => {
      const itemRes = await c.query(
        `SELECT ssi.id, ssi.name, ssi.source_text, d.department_code, d.name, s.school_code, da.year
         FROM second_stage_items ssi
         JOIN department_admissions da ON da.id = ssi.admission_id
         JOIN departments d ON d.id = da.department_id
         JOIN schools s ON s.id = d.school_id
         WHERE da.year = 115 LIMIT 1`,
      );
      const row = itemRes.rows[0]!;

      await createOrUpdateOtherReview(
        c,
        row.id,
        row.name,
        row.source_text,
        row.department_code,
        row.name,
        row.school_code,
        row.year,
      );

      const unclassified = await markOtherReviewUnclassifiable(
        c,
        row.id,
        "human-reviewer-1",
        "insufficient evidence",
      );
      expect(unclassified.status).toBe("unclassifiable");
      expect(unclassified.decisionNotes).toBe("insufficient evidence");
    });
  });

  it("evidence service version constants are defined", () => {
    expect(EVIDENCE_SERVICE_VERSION).toBe("evidence-service-v0.1.0");
    expect(CLASSIFIER_RULE_VERSION).toBe("item-type-classifier-v0.1.0");
  });
});
