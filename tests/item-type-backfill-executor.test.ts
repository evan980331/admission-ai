/**
 * P5.14 item_type backfill executor tests.
 * Uses a mock pg.Client to verify transaction semantics without touching
 * the production database. Dry-run path verified to perform no writes.
 */
import { describe, expect, it } from "vitest";
import { buildBackfillPlan, type BackfillCandidate } from "../src/data/backfill/itemTypeBackfill";
import { dryRunReport, executeBackfill, type BackfillExecConfig } from "../src/data/backfill/itemTypeBackfillExecutor";

function mkCandidate(overrides: Partial<BackfillCandidate> = {}): BackfillCandidate {
  return {
    id: "item-1",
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
    sourceName: "official-cac-detail",
    executionId: "exec-test",
    dryRun: true,
    ...overrides,
  };
}

/** Build a mock PoolClient that records all queries and supports transaction. */
function mockClient(responses: Record<string, any> = {}, updateRowCount = 1): any {
  const queries: any[] = [];
  let inTransaction = false;
  let rolledBack = false;
  let committed = false;

  function makeQuery() {
    return (text: string, values?: unknown[]) => {
      queries.push({ text, values });
      const key = text.trim().split(/\s+/)[0].toUpperCase();
      if (key === "BEGIN") { inTransaction = true; return Promise.resolve({ rowCount: 0 }); }
      if (key === "COMMIT") { committed = true; inTransaction = false; return Promise.resolve({ rowCount: 0 }); }
      if (key === "ROLLBACK") { rolledBack = true; inTransaction = false; return Promise.resolve({ rowCount: 0 }); }
      // Exact or prefix match for configured responses
      const matchedKey = Object.keys(responses).find((k) => text.includes(k) || k.includes(text.trim()));
      if (matchedKey) return Promise.resolve(responses[matchedKey]);
      // responses values are result objects { rows, rowCount }
      if (key === "SELECT") return Promise.resolve({ rows: [], rowCount: 0 });
      if (key === "UPDATE") return Promise.resolve({ rows: [{ id: "item-1", item_type: "interview" }], rowCount: updateRowCount });
      return Promise.resolve({ rows: [], rowCount: 0 });
    };
  }

  const query = makeQuery();

  return {
    connect: () => Promise.resolve({ query: makeQuery(), release: () => Promise.resolve() }),
    queries,
    get inTransaction() { return inTransaction; },
    get rolledBack() { return rolledBack; },
    get committed() { return committed; },
  };
}

describe("buildBackfillPlan", () => {
  it("excludes evidence not verified even with sourceText", () => {
    const c = mkCandidate({ evidenceVerified: false });
    const p = buildBackfillPlan([c], true);
    expect(p.eligible.length).toBe(0);
    expect(p.excluded[0]!.reason).toBe("evidence not verified");
  });

  it("excludes already typed", () => {
    const p = buildBackfillPlan([mkCandidate({ alreadyTyped: true })], true);
    expect(p.eligible.length).toBe(0);
  });

  it("excludes other prediction", () => {
    const p = buildBackfillPlan([mkCandidate({ predicted: "other" })], true);
    expect(p.eligible.length).toBe(0);
  });

  it("excludes wrong year", () => {
    const p = buildBackfillPlan([mkCandidate({ year: 114 })], true);
    expect(p.eligible.length).toBe(0);
  });

  it("includes valid candidate", () => {
    const p = buildBackfillPlan([mkCandidate()], true);
    expect(p.eligible.length).toBe(1);
  });
});

describe("dryRunReport", () => {
  it("does not mark executed", () => {
    const p = buildBackfillPlan([mkCandidate()], true);
    const r = dryRunReport(p, mkConfig());
    expect(r.dryRun).toBe(true);
    expect(r.executed).toBe(false);
    expect(r.actualUpdates).toBe(0);
    expect(r.expectedUpdates).toBe(1);
  });
});

describe("executeBackfill dry-run", () => {
  it("dryRun=true performs no queries", async () => {
    const client = mockClient();
    const p = buildBackfillPlan([mkCandidate()], true);
    const r = await executeBackfill({ connect: () => client.connect() }, p, mkConfig({ dryRun: true }));
    expect(r.dryRun).toBe(true);
    expect(r.executed).toBe(false);
    expect(client.queries.length).toBe(0);
  });

  it("formal execution without auth is rejected", async () => {
    const client = mockClient();
    const p = buildBackfillPlan([mkCandidate()], true);
    const r = await executeBackfill({ connect: () => client.connect() }, p, mkConfig({ dryRun: false, requireAuth: true, authToken: "wrong" }));
    expect(r.executed).toBe(false);
    expect(r.error).toContain("requireAuth");
    expect(client.queries.length).toBe(0);
  });
});

describe("executeBackfill formal (mocked transaction)", () => {
  it("updates only NULL item_type rows with condition", async () => {
    // Pre-flight returns one row with item_type NULL; UPDATE returns rowCount 1
    const client = mockClient({
      "SELECT id, item_type FROM second_stage_items WHERE id IN ($1)": { rows: [{ id: "item-1", item_type: null }], rowCount: 1 },
    });
    const p = buildBackfillPlan([mkCandidate()], true);
    const r = await executeBackfill(
      { connect: () => client.connect() },
      p,
      mkConfig({ dryRun: false, requireAuth: true, authToken: "P514_BACKFILL_AUTH" }),
    );
    expect(r.executed).toBe(true);
    expect(r.error).toBeNull();
    expect(r.actualUpdates).toBe(1);
    // Verify condition UPDATE was used (contains WHERE item_type IS NULL)
    const updateQuery = client.queries.find((q: { text: string }) => q.text.includes("UPDATE"));
    expect(updateQuery!.text).toContain("item_type IS NULL");
    // Year filtering is enforced at candidate selection (buildBackfillPlan),
    // not in the UPDATE SQL, because second_stage_items has no `year` column.
  });

  it("skips existing non-NULL item_type", async () => {
    const client = mockClient({
      "SELECT id, item_type FROM second_stage_items WHERE id IN ($1)": { rows: [{ id: "item-1", item_type: "interview" }], rowCount: 1 },
    });
    const p = buildBackfillPlan([mkCandidate()], true);
    const r = await executeBackfill(
      { connect: () => client.connect() },
      p,
      mkConfig({ dryRun: false, requireAuth: true, authToken: "P514_BACKFILL_AUTH" }),
    );
    expect(r.executed).toBe(true);
    expect(r.actualUpdates).toBe(0);
    expect(r.skipped.some((s) => s.id === "item-1" && s.reason === "existing non-NULL item_type")).toBe(true);
  });

  it("rolls back when UPDATE affects 0 rows (count mismatch)", async () => {
    // Pre-flight returns NULL row, but UPDATE returns rowCount 0 (condition failed)
    const client = mockClient({
      "SELECT id, item_type FROM second_stage_items WHERE id IN ($1)": { rows: [{ id: "item-1", item_type: null }], rowCount: 1 },
    }, 0); // UPDATE returns rowCount 0
    const p = buildBackfillPlan([mkCandidate()], true);
    const r = await executeBackfill(
      { connect: () => client.connect() },
      p,
      mkConfig({ dryRun: false, requireAuth: true, authToken: "P514_BACKFILL_AUTH" }),
    );
    expect(r.executed).toBe(false);
    expect(r.error).toContain("mismatch");
    expect(client.rolledBack).toBe(true);
    expect(client.committed).toBe(false);
  });

  it("rolls back on query error (pre-flight SELECT throws)", async () => {
    const client = mockClient();
    // Make the pre-flight SELECT throw, triggering catch -> ROLLBACK.
    const throwingResponses: Record<string, any[]> = {};
    throwingResponses["SELECT id, item_type FROM second_stage_items WHERE id IN ($1)"] = [];
    // Override: make SELECT throw by not providing a valid response array shape.
    // Instead, wrap connect to return a conn whose SELECT throws.
    const origConnect = client.connect;
    client.connect = async () => {
      const conn = await origConnect();
      const origQuery = conn.query;
      conn.query = async (text: string, values?: unknown[]) => {
        if (text.trim().startsWith("SELECT")) throw new Error("connection lost");
        return origQuery(text, values);
      };
      return conn;
    };
    const p = buildBackfillPlan([mkCandidate()], true);
    const r = await executeBackfill(
      { connect: () => client.connect() },
      p,
      mkConfig({ dryRun: false, requireAuth: true, authToken: "P514_BACKFILL_AUTH" }),
    );
    expect(r.executed).toBe(false);
    expect(r.error).toContain("connection lost");
  });
});

describe("evidenceVerified semantics", () => {
  it("sourceText non-null does NOT imply evidenceVerified", () => {
    const c = mkCandidate({ sourceText: "面試", evidenceVerified: false });
    const p = buildBackfillPlan([c], true);
    expect(p.eligible.length).toBe(0);
    expect(p.excluded[0]!.reason).toBe("evidence not verified");
  });
});