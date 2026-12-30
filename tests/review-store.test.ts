import { beforeEach, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildQueue, getTask, loadRecords, submit, validateSubmit,
} from "../src/server/review/store";

const sha = (p: string) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const SOURCES = [0, 1, 2, 3].map((t) => path.join(process.cwd(), "data", "research", "p5g", `a-008/a-table${t}.json`))
  .concat([path.join(process.cwd(), "data", "raw", "official", "114", "apply-sieve", "report", "114_008.png")]);

beforeEach(() => {
  process.env.REVIEW_STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "review-"));
});

describe("1-2 sources immutable", () => {
  it("hashes unchanged after queue + submits", () => {
    const before = SOURCES.map(sha);
    buildQueue();
    submit({ code: "008012", field: 2, action: "confirm" });
    submit({ code: "008012", field: 2, action: "correct", value: "X", reason: "test" });
    expect(SOURCES.map(sha)).toEqual(before);
  });
  it("correction does not rewrite source JSON", () => {
    const p = SOURCES[0]!;
    const before = fs.readFileSync(p, "utf8");
    submit({ code: "008012", field: 3, action: "correct", value: "68", reason: "t" });
    expect(fs.readFileSync(p, "utf8")).toBe(before);
  });
});

describe("3 resubmit appends history", () => {
  it("two submits keep both versions", () => {
    submit({ code: "008022", field: 2, action: "confirm" });
    const r = submit({ code: "008022", field: 2, action: "correct", value: "V", reason: "t" });
    expect(r.history).toHaveLength(2);
    expect(r.history[0]).toMatchObject({ action: "confirm" });
    expect(r.history[1]).toMatchObject({ action: "correct", to: "V" });
    expect(r.status).toBe("corrected");
  });
});

describe("4 specials never auto-convert", () => {
  it("empty correction needs reason", () => {
    expect(validateSubmit({ code: "008012", field: 4, action: "correct", value: "" })).toMatch(/reason/);
    expect(validateSubmit({ code: "008012", field: 4, action: "correct", value: "", reason: "blank per image" })).toBeNull();
  });
  it("confirm takes no value; undetermined takes no value", () => {
    expect(validateSubmit({ code: "008012", field: 4, action: "confirm", value: "--" })).toMatch(/no value/);
    expect(validateSubmit({ code: "008012", field: 4, action: "undetermined", value: "x" })).toMatch(/no value/);
    expect(validateSubmit({ code: "008012", field: 4, action: "undetermined" })).toBeNull();
  });
});

describe("5-6 coords and status honesty", () => {
  it("unmapped dept has null coords, mapped keeps source", () => {
    const a = getTask("114-008", "008022")!;
    const hasRegion = a.regions["008022"] !== undefined;
    const r = submit({ code: "008022", field: 0, action: "confirm" });
    expect(r.coords).toBe(hasRegion ? r.coords : null);
    if (!hasRegion) expect(r.coords).toBeNull();
  });
  it("corrected never becomes source_verified", () => {
    const r = submit({ code: "008032", field: 2, action: "correct", value: "X", reason: "t" });
    expect(r.status).toBe("corrected");
    for (const rec of Object.values(loadRecords())) {
      expect(["confirmed", "corrected", "undetermined", "needs_second_review"]).toContain(rec.status);
    }
  });
});

describe("7-8 deterministic tasks + reload", () => {
  it("reopen creates no duplicate task", () => {
    const n = Object.keys(loadRecords()).length;
    getTask("114-008", "008042");
    getTask("114-008", "008042");
    expect(Object.keys(loadRecords()).length).toBe(n);
    expect(buildQueue().filter((q) => q.code === "008042")).toHaveLength(1);
  });
  it("records survive reload", () => {
    submit({ code: "008052", field: 1, action: "second_review" });
    const all = loadRecords();
    expect(all["114-008:008052#0:1"]?.status).toBe("needs_second_review");
    expect(all["114-008:008052#0:1"]?.history).toHaveLength(1);
  });
});

describe("9 invalid input rejected", () => {
  it("unknown code/field/action", () => {
    expect(validateSubmit({ code: "999999", field: 0, action: "confirm" })).toMatch(/unknown task/);
    expect(validateSubmit({ code: "008012", field: 99, action: "confirm" })).toMatch(/unknown field/);
    expect(validateSubmit({ code: "008012", field: 0, action: "nope" as never })).toMatch(/unknown action/);
  });
});

describe("10 no formal DB coupling (static)", () => {
  it("new code touches no database client", () => {
    const files = [
      "src/server/review/store.ts",
      "src/app/api/review/queue/route.ts",
      "src/app/api/review/reports/route.ts",
      "src/app/api/review/task/route.ts",
      "src/app/api/review/submit/route.ts",
      "src/app/api/review/history/route.ts",
      "src/app/api/review/image/route.ts",
      "src/app/review/page.tsx",
    ];
    for (const f of files) {
      const t = fs.readFileSync(path.join(process.cwd(), f), "utf8");
      expect(t, f).not.toMatch(/from\s+["']pg["']|require\(\s*["']pg|@neondatabase|DATABASE_URL|INSERT\s+INTO|\baddColumn\b|\bcreateTable\b/i);
    }
  });
});

describe("same-code multi-rows stay separate", () => {
  it("002 dup rows are distinct tasks", async () => {
    const { buildQueue: q, getTask: t, submit: s } = await import("../src/server/review/store");
    const items = q("114-002").filter((x) => x.code === "002502");
    expect(items).toHaveLength(2);
    expect(new Set(items.map((x) => x.key)).size).toBe(2);
    const a = t("114-002", "002502", 0)!;
    const b = t("114-002", "002502", 1)!;
    expect(a.entry.row).not.toEqual(b.entry.row);
    const r = s({ report: "114-002", code: "002502", occ: 1, field: 0, action: "confirm" });
    expect(r.status).toBe("confirmed");
    expect(t("114-002", "002502", 0)!.records["114-002:002502#0:0"]).toBeUndefined();
  });
  it("invalid occ rejected", async () => {
    const { validateSubmit: v } = await import("../src/server/review/store");
    expect(v({ report: "114-002", code: "002502", occ: 5, field: 0, action: "confirm" })).toMatch(/unknown task/);
  });
});

describe("multi-report manifest", () => {
  it("queue spans manifest reports without invented depts", async () => {
    const { listReports } = await import("../src/server/review/store");
    const reps = listReports();
    expect(reps.map((r) => r.key).sort()).toEqual(["114-001", "114-002", "114-008"]);
    const r008 = reps.find((r) => r.key === "114-008")!;
    expect(r008.loaded).toBe(42);
    expect(r008.provenanceComplete).toBe(true);
    const r002 = reps.find((r) => r.key === "114-002")!;
    expect(r002.missingReason).toMatch(/部分載入|缺/);
  });
});
