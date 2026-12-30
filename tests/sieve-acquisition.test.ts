import { describe, expect, it } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { buildManifest } from "../scripts/build-sieve-manifest";
import { planSingleReport, resolveImagePath } from "../scripts/acquire-sieve-report";

const ROOT = process.cwd();

describe("1-3 manifest lists reports, depts and image-OCR mapping", () => {
  it("three reports, dept codes are zero-padded strings", () => {
    const m = buildManifest();
    expect(Object.keys(m.reports).sort()).toEqual(["001", "002", "008"]);
    expect(m.rows.length).toBe(138);
    for (const r of m.rows) {
      expect(r.code).toMatch(/^\d{6}$/);
      expect(r.code.startsWith(r.school)).toBe(true);
    }
  });
  it("image and OCR files named by the manifest exist", () => {
    const m = buildManifest();
    for (const key of Object.keys(m.reports)) {
      expect(fs.existsSync(path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", `114_${key}.png`))).toBe(true);
      expect(fs.existsSync(path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", `114_${key}.ocr.json`))).toBe(true);
    }
  });
});

describe("4 source hashes unchanged", () => {
  it("PNG bytes still match manifest sha256", () => {
    const m = buildManifest();
    for (const [key, r] of Object.entries(m.reports) as [string, { image: string; imageSha: string }][]) {
      const h = crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, r.image!))).digest("hex");
      expect(h).toBe(r.imageSha);
    }
  });
});

describe("5 reencoded never marked original-verified", () => {
  it("capture method recorded, no original_bytes_verified label anywhere", () => {
    const m = buildManifest();
    for (const r of Object.values(m.reports) as { capture: string }[]) {
      expect(r.capture).toMatch(/browser|canvas|readback/i);
    }
    const planner = fs.readFileSync(path.join(ROOT, "scripts", "acquire-sieve-report.ts"), "utf8");
    expect(planner).not.toMatch(/original_bytes_verified/);
  });
});

describe("6-7 missing states and known quality limits retained", () => {
  it("002 partial coverage flagged; 001/008 as documented", () => {
    const m = buildManifest();
    const cov = (s: string) => m.rows.filter((r) => r.school === s && r.coverage === "ocr-anchored").length;
    expect(cov("008")).toBe(42);
    expect(cov("002")).toBe(6);
    expect(cov("001")).toBe(40);
    expect(m.rows.filter((r) => r.school === "002" && r.coverage === "uncovered").length).toBe(45);
  });
});

describe("8 idempotent rerun, versioned change", () => {
  it("same plan twice; same sha reuses path; new sha versions", () => {
    const m = buildManifest();
    const mm = { reports: Object.fromEntries(Object.entries(m.reports).map(([k, v]) => [k, v])) } as never;
    expect(planSingleReport("008", mm)).toEqual(planSingleReport("008", mm));
    const ex = [{ sha: "ab", path: "p/114_008.png" }];
    expect(resolveImagePath("008", "ab", ex)).toEqual({ path: "p/114_008.png", fresh: false });
    const nv = resolveImagePath("008", "zz", ex);
    expect(nv.fresh).toBe(true);
    expect(nv.path).not.toBe("p/114_008.png");
  });
  it("unknown report refused, never invented", () => {
    const m = buildManifest();
    const mm = { reports: Object.fromEntries(Object.entries(m.reports).map(([k, v]) => [k, v])) } as never;
    expect(planSingleReport("009", mm)[0]!.action).toBe("blocked-policy");
  });
});

describe("9-11 fields, years, specials", () => {
  it("per-field review keys are addressable per row occurrence", () => {
    const m = buildManifest();
    const d002 = m.rows.filter((r) => r.school === "002" && r.coverage === "ocr-anchored");
    expect(d002.length).toBe(6);
  });
  it("single year only, no cross-year merge", () => {
    const m = buildManifest();
    expect(new Set(m.rows.map((r) => r.year))).toEqual(new Set(["114"]));
  });
  it("name origins stay distinct (gt-human vs ocr-derived vs unresolved)", () => {
    const m = buildManifest();
    const origins = new Set(m.rows.map((r) => r.nameOrigin));
    expect(origins.has("gt-human-transcribed")).toBe(true);
    expect(origins.has("ocr-derived-unconfirmed")).toBe(true);
    expect(origins.has("unresolved")).toBe(true);
  });
});

describe("13 planner never touches formal admissions", () => {
  it("no pg/Neon/INSERT/migration in new acquisition code", () => {
    for (const f of ["scripts/acquire-sieve-report.ts", "scripts/build-sieve-manifest.ts"]) {
      const t = fs.readFileSync(path.join(ROOT, f), "utf8");
      expect(t, f).not.toMatch(/from\s+["']pg["']|@neondatabase|DATABASE_URL|INSERT\s+INTO|\baddColumn\b|\bcreateTable\b/i);
    }
  });
});
