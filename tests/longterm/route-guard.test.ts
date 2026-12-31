// Adapted by longterm lane A from longterm/modules/tests/10-route-guard.test.ts (vitest + repo paths; assertions unchanged).
import { describe, it } from "vitest";
import assert from "node:assert/strict";
import { classifyRoute, guard } from "@/server/auth/route-guard";

describe("route guard", () => {
  it("public reads allowed anonymously", () => {
    assert.equal(guard("/api/admissions", "GET", "anonymous").allow, true);
    assert.equal(guard("/api/admissions/abc", "GET", "anonymous").allow, true);
  });
  it("fit-check compute allowed anonymously (rate-limit handled elsewhere)", () => {
    assert.equal(guard("/api/fit-check", "POST", "anonymous").allow, true);
  });
  it("review/ocr write endpoints: anonymous 401, user 403, admin allowed", () => {
    for (const path of ["/api/review/submit", "/api/review/p50-submit", "/api/ocr-review/submit"]) {
      const anon = guard(path, "POST", "anonymous");
      assert.ok(!anon.allow && anon.status === 401, path);
      const user = guard(path, "POST", "user");
      assert.ok(!user.allow && user.status === 403, path);
      assert.equal(guard(path, "POST", "admin").allow, true, path);
    }
  });
  it("unclassified routes fail closed", () => {
    const r = guard("/api/new-write-endpoint", "POST", "admin");
    assert.ok(!r.allow && r.status === 404);
    assert.equal(classifyRoute("/api/admissions", "DELETE"), null);
    assert.equal(guard("/api/admissions", "DELETE", "admin").allow, false);
  });
});
