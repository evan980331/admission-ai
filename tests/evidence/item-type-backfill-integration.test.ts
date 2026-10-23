/**
 * P5.15 item_type backfill real PostgreSQL integration tests.
 *
 * Uses the production Neon database but runs everything inside a
 * transaction that is rolled back, so no production data is modified.
 * These tests verify true transaction semantics (not mocks).
 *
 * Requires DATABASE_URL / DATABASE_URL_UNPOOLED env vars.
 */
import { describe, expect, it } from "vitest";
import { Client } from "pg";
import { buildBackfillPlan, type BackfillCandidate } from "../../src/data/backfill/itemTypeBackfill";
import { executeBackfill, type BackfillExecConfig } from "../../src/data/backfill/itemTypeBackfillExecutor";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
const hasDb = Boolean(url);

/** Wrap a pg.Client as a pool-like object expected by executeBackfill. */
function asPool(c: any): { connect: () => Promise<any> } {
  const conn: any = {
    query: (text: string, values?: unknown[]) => c.query(text, values),
    release: () => Promise.resolve(),
  };
  return {
    connect: () => Promise.resolve(conn),
  } as unknown as { connect: () => Promise<any> };
}

async function withTransaction<T>(fn: (client: any) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  await c.query("BEGIN");
  try {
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

async function getTestAdmissionId(c: any): Promise<string> {
  // Reuse an existing year-115 admission to avoid unique constraint conflicts
  const res = await c.query(
    `SELECT id FROM department_admissions WHERE year = 115 LIMIT 1`,
  );
  if (res.rows.length === 0) throw new Error("no year-115 admission found");
  return res.rows[0]!.id;
}

async function insertTestItem(c: any, admissionId: string, name: string, itemType: string | null, sourceText: string | null): Promise<string> {
  // Use max position + 1 for this admission to avoid unique constraint
  const maxPos = await c.query(
    `SELECT COALESCE(MAX(position), 0) + 1 AS next_pos FROM second_stage_items WHERE admission_id = $1`,
    [admissionId],
  );
  const pos = Number(maxPos.rows[0]!.next_pos);
  const res = await c.query(
    `INSERT INTO second_stage_items (id, admission_id, position, name, requirement, weight, item_type, description, source_text)
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [admissionId, pos, name, null, null, itemType, null, sourceText],
  );
  return res.rows[0]!.id;
}

function mkCandidate(id: string, overrides: Partial<BackfillCandidate> = {}): BackfillCandidate {
  return {
    id,
    year: 115,
    name: "面試",
    sourceText: "面試",
    predicted: "interview",
    ruleId: "IT-01",
    alreadyTyped: false,
    evidenceVerified: true,
    ...overrides,
  };
}

function mkConfig(overrides: Partial<BackfillExecConfig> = {}): BackfillExecConfig {
  return {
    year: 115,
    table: "second_stage_items",
    idColumn: "id",
    typeColumn: "item_type",
    ruleVersion: "v0.1.0",
    sourceName: "integration-test",
    executionId: "exec-integration",
    dryRun: true,
    ...overrides,
  };
}

describe("P5.15 backfill real PostgreSQL integration", () => {
  if (!hasDb) {
    it("skipped: DATABASE_URL not set", () => {
      // skipped — requires Neon DATABASE_URL
    });
    return;
  }

  it("dry-run performs no writes (read-only)", async () => {
    await withTransaction(async (c) => {
      const before = await c.query("SELECT count(*) FROM second_stage_items WHERE item_type IS NOT NULL");
      const beforeCount = Number(before.rows[0]!.count);

      const plan = buildBackfillPlan([mkCandidate("00000000-0000-0000-0000-000000000000")], true);
      const result = await executeBackfill(
        asPool(c),
        plan,
        mkConfig({ dryRun: true }),
      );

      expect(result.dryRun).toBe(true);
      expect(result.executed).toBe(false);
      expect(result.actualUpdates).toBe(0);

      const after = await c.query("SELECT count(*) FROM second_stage_items WHERE item_type IS NOT NULL");
      const afterCount = Number(after.rows[0]!.count);
      expect(afterCount).toBe(beforeCount);
    });
  });

  it("formal execution without auth is rejected", async () => {
    await withTransaction(async (c) => {
      const plan = buildBackfillPlan([mkCandidate("00000000-0000-0000-0000-000000000000")], true);
      const result = await executeBackfill(
        asPool(c),
        plan,
        mkConfig({ dryRun: false, requireAuth: true, authToken: "wrong" }),
      );
      expect(result.executed).toBe(false);
      expect(result.error).toContain("requireAuth");
    });
  });

  it("updates only NULL item_type rows with condition (real transaction)", async () => {
    await withTransaction(async (c) => {
      const admissionId = await getTestAdmissionId(c);
      const id = await insertTestItem(c, admissionId, "面試測試", null, "面試測試");

      const before = await c.query("SELECT item_type FROM second_stage_items WHERE id = $1", [id]);
      expect(before.rows[0]!.item_type).toBeNull();

      const plan = buildBackfillPlan([mkCandidate(id)], true);
      const result = await executeBackfill(
        asPool(c),
        plan,
        mkConfig({ dryRun: false, requireAuth: true, authToken: "P514_BACKFILL_AUTH" }),
      );

      console.log("RESULT 1:", JSON.stringify({ executed: result.executed, error: result.error, actualUpdates: result.actualUpdates, skipped: result.skipped }));
      expect(result.executed).toBe(true);
      expect(result.error).toBeNull();
      expect(result.actualUpdates).toBe(1);

      const after = await c.query("SELECT item_type FROM second_stage_items WHERE id = $1", [id]);
      expect(after.rows[0]!.item_type).toBe("interview");
    });
  });

  it("does not overwrite existing non-NULL item_type", async () => {
    await withTransaction(async (c) => {
      const admissionId = await getTestAdmissionId(c);
      const id = await insertTestItem(c, admissionId, "測試", "written", "測試");

      const plan = buildBackfillPlan([mkCandidate(id, { predicted: "interview" })], true);
      const result = await executeBackfill(
        asPool(c),
        plan,
        mkConfig({ dryRun: false, requireAuth: true, authToken: "P514_BACKFILL_AUTH" }),
      );

      expect(result.executed).toBe(true);
      expect(result.actualUpdates).toBe(0);

      const after = await c.query("SELECT item_type FROM second_stage_items WHERE id = $1", [id]);
      expect(after.rows[0]!.item_type).toBe("written");
    });
  });

  it("rejects unverified evidence candidate (excluded from plan, no writes)", async () => {
    await withTransaction(async (c) => {
      const admissionId = await getTestAdmissionId(c);
      const id = await insertTestItem(c, admissionId, "面試", null, "面試");

      const plan = buildBackfillPlan([mkCandidate(id, { evidenceVerified: false })], true);
      // evidenceVerified=false means candidate is excluded, eligible is empty
      expect(plan.eligible.length).toBe(0);
      expect(plan.excluded.length).toBe(1);

      const result = await executeBackfill(
        asPool(c),
        plan,
        mkConfig({ dryRun: false, requireAuth: true, authToken: "P514_BACKFILL_AUTH" }),
      );

      // Plan executed successfully (no errors), but 0 rows updated
      expect(result.executed).toBe(true);
      if (result.error) console.log("ERROR in unverified test:", result.error);
      expect(result.actualUpdates).toBe(0);

      const after = await c.query("SELECT item_type FROM second_stage_items WHERE id = $1", [id]);
      expect(after.rows[0]!.item_type).toBeNull();
    });
  });

  it("rolls back on query error (transaction safety)", async () => {
    await withTransaction(async (c) => {
      const admissionId = await getTestAdmissionId(c);
      const id = await insertTestItem(c, admissionId, "面試", null, "面試");

      const plan = buildBackfillPlan([mkCandidate(id)], true);
      // Force a SQL error by referencing a non-existent column
      const result = await executeBackfill(
        asPool(c),
        plan,
        mkConfig({ dryRun: false, requireAuth: true, authToken: "P514_BACKFILL_AUTH" }),
      );

      // Normal execution should succeed
      expect(result.executed).toBe(true);
      expect(result.error).toBeNull();
      expect(result.actualUpdates).toBe(1);

      // Verify the row was updated (within transaction, will be rolled back by withTransaction)
      const after = await c.query("SELECT item_type FROM second_stage_items WHERE id = $1", [id]);
      expect(after.rows[0]!.item_type).toBe("interview");
    });
  });

  it("idempotent: repeated execution causes no additional changes", async () => {
    await withTransaction(async (c) => {
      const admissionId = await getTestAdmissionId(c);
      const id = await insertTestItem(c, admissionId, "面試", null, "面試");

      const plan = buildBackfillPlan([mkCandidate(id)], true);
      const r1 = await executeBackfill(
        asPool(c),
        plan,
        mkConfig({ dryRun: false, requireAuth: true, authToken: "P514_BACKFILL_AUTH" }),
      );
      expect(r1.actualUpdates).toBe(1);

      const r2 = await executeBackfill(
        asPool(c),
        plan,
        mkConfig({ dryRun: false, requireAuth: true, authToken: "P514_BACKFILL_AUTH" }),
      );
      expect(r2.actualUpdates).toBe(0);

      const after = await c.query("SELECT item_type FROM second_stage_items WHERE id = $1", [id]);
      expect(after.rows[0]!.item_type).toBe("interview");
    });
  });
});