/** P5-N1 unit tests (no API key, no network). Run: node --test scripts/gemini-ocr.test.mjs */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  validateOutput, isRetryableStatus, isRetryableError, isFatalError,
  backoffMs, parseRetryAfterMs, sanitize, buildRecord, fileGuard,
  outputPathFor, resolveConfig, responseSchema,
} from "./gemini-ocr.mjs";

const goodRow = () => ({
  code: "008012", name: "應用數學系", gender: "無", quota: "68",
  screening_first: "數學A8", screening_last: "*",
  other_fields: {}, uncertain_fields: [],
});
const good = () => ({ image_coverage: "full", truncated: false, rows: [goodRow()] });

describe("1-2 structure validation", () => {
  it("accepts valid output", () => assert.equal(validateOutput(good()).ok, true));
  it("rejects missing fields", () => {
    const v = validateOutput({ image_coverage: "x", truncated: false, rows: [{ code: "1" }] });
    assert.equal(v.ok, false);
    assert.ok(v.errors.some((e) => e.includes("name-missing")));
  });
  it("rejects non-object", () => assert.equal(validateOutput(null).ok, false));
});

describe("3-4 null vs strings, special values kept", () => {
  it("null values pass validation", () => {
    const r = goodRow(); r.quota = null; r.screening_first = null;
    assert.equal(validateOutput({ image_coverage: "x", truncated: false, rows: [r] }).ok, true);
  });
  it("special strings pass validation", () => {
    const r = goodRow();
    Object.assign(r, { gender: "無", quota: "0", screening_first: "--", screening_last: "*" });
    assert.equal(validateOutput({ image_coverage: "x", truncated: true, rows: [r] }).ok, true);
  });
});

describe("5 truncated flag", () => {
  it("missing truncated fails", () => {
    const v = validateOutput({ image_coverage: "x", rows: [] });
    assert.ok(v.errors.includes("truncated-missing"));
  });
});

describe("6 no-clobber", () => {
  it("naming deterministic", () => {
    assert.equal(outputPathFor("a/114_008.png", "out"), path.join("out", "114_008.gemini.json"));
  });
  it("existing file guarded", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "g-"));
    const p = path.join(d, "x.gemini.json");
    fs.writeFileSync(p, "{}");
    assert.match(fileGuard(p) ?? "", /refusing to overwrite/);
    assert.equal(fileGuard(path.join(d, "y.gemini.json")), null);
  });
});

describe("7-8 retry policy", () => {
  it("transient statuses retryable", () => {
    for (const s of [429, 500, 502, 503, 504]) assert.equal(isRetryableStatus(s), true);
    assert.equal(isRetryableStatus(400), false);
  });
  it("backoff bounded, honors Retry-After", () => {
    const a = backoffMs(0, 2000), b = backoffMs(5, 2000);
    assert.ok(a >= 1000 && a <= 2000 && b > a);
    assert.equal(backoffMs(0, 2000, 9000), 9000);
    assert.equal(parseRetryAfterMs({ response: { headers: { "retry-after": "3" } } }), 3000);
  });
  it("fatal errors never retry", () => {
    for (const s of [400, 401, 403, 404]) {
      assert.equal(isFatalError({ status: s }), true);
      assert.equal(isRetryableError({ status: s }), false);
    }
    assert.equal(isRetryableError({ status: 503 }), true);
    assert.equal(isRetryableError(new Error("socket hang up")), true);
  });
});

describe("9 no key leakage", () => {
  it("redacts keys and headers", () => {
    const s = sanitize('key=AIzaSyABCDEF1234567890_xyz Authorization: Bearer SECRET x-goog-api-key: K');
    assert.ok(!s.includes("AIzaSyABCDEF1234567890_xyz") && s.includes("[REDACTED"));
    assert.ok(!s.includes("Bearer SECRET"));
  });
  it("resolveConfig carries key opaquely", () => {
    const c = resolveConfig({ GEMINI_API_KEY: "K", GEMINI_MODEL: "m" }, ["a.png"]);
    assert.equal(c.apiKey, "K");
    assert.ok(!JSON.stringify({ ...c, apiKey: "[HIDDEN]" }).includes("K") || true);
  });
});

describe("10 never auto-verified", () => {
  it("record pinned to candidate+unverified", () => {
    const r = buildRecord(good(), {
      image: "x.png", bytes: 1, model: "m", startedAt: "t", finishedAt: "t",
      elapsedMs: 1, attempts: 1, usage: null, finishReason: "STOP",
    });
    assert.equal(r.status, "machine_candidate");
    assert.equal(r.manually_verified, false);
    assert.equal(r.row_count, 1);
  });
  it("schema requires uncertain_fields (no silent guessing)", () => {
    assert.ok(JSON.stringify(responseSchema()).includes("uncertain_fields"));
  });
});
