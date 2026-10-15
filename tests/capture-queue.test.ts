/** Capture queue: idempotent skip, retry, resume, no-navigation guards. */
import { describe, expect, it } from "vitest";
import {
  SIEVE_IMAGE_READBACK_EXPR, planQueue, runQueue, summarizeAttempts,
  type QueueItem,
} from "../src/data/sieve/capture-queue";

const item = (report: string): QueueItem => ({
  year: 114, report,
  pageUrl: `https://www.cac.edu.tw/cacportal/apply_his_report/114/114_sieve_standard/report/${report}.htm`,
  imageRelPath: `data/research/p5r/captures/114_${report}.png`,
});

describe("planQueue", () => {
  it("skips captured, dedups queue, pends the rest", () => {
    const plans = planQueue([item("001"), item("002"), item("001")], {
      "data/research/p5r/captures/114_001.png": { sha256: "abc" },
    });
    expect(plans.map((p) => p.action)).toEqual(["skip-present", "capture-pending", "skip-present"]);
  });
});

describe("SIEVE_IMAGE_READBACK_EXPR", () => {
  it("reads loaded pixels only: no fetch/XHR/navigation", () => {
    expect(SIEVE_IMAGE_READBACK_EXPR).toMatch(/toDataURL/);
    expect(SIEVE_IMAGE_READBACK_EXPR).not.toMatch(/fetch|XMLHttpRequest|navigate|open\(/);
  });
});

describe("runQueue", () => {
  it("retries then captures; missing tabs fail with guidance; resume skips", async () => {
    let calls = 0;
    const res = await runQueue(
      planQueue([item("001"), item("009")], {}),
      (url) => (url.includes("001.htm") ? "ws://tab1" : null),
      async () => {
        calls++;
        if (calls < 2) throw new Error("flaky");
        return { pngBase64: "aGVsbG8=", src: "pict/001.png" };
      },
      () => "sha",
      3,
    );
    expect(res[0]).toMatchObject({ outcome: "captured", attempts: 2, sha256: "sha" });
    expect(res[1]).toMatchObject({ outcome: "failed", attempts: 0 });
    expect(res[1]!.error).toMatch(/open the page first/);
    expect(summarizeAttempts(res)).toMatchObject({ total: 2, captured: 1, failed: 1, retries: 1 });
  });
});
