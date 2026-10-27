import { describe, expect, it } from "vitest";
import {
  loadCandidates,
  countByStatus,
  candidateIdOf,
  type OcrCandidate,
} from "../src/lib/ocr-review";

describe("OCR review workflow (research_only, no formal DB writes)", () => {
  it("builds candidateId from identityKey or fallback", () => {
    expect(candidateIdOf({ identityKey: "114|008|008012|application|NULL" })).toBe(
      "114|008|008012|application|NULL",
    );
    expect(
      candidateIdOf({ academicYear: 111, schoolCode: "001", departmentCode: "001162" }),
    ).toBe("111|001|001162|?");
  });

  it("countByStatus returns all-zero when no decisions", () => {
    const c = countByStatus();
    expect(c.pending).toBe(0);
    expect(c.verified).toBe(0);
    expect(c.rejected).toBe(0);
    expect(c.unreadable).toBe(0);
    expect(c.unresolved).toBe(0);
  });

  it("loadCandidates returns paginated research_only candidates", () => {
    const r = loadCandidates({ year: 114, page: 1, limit: 5 });
    expect(r.candidates.length).toBeGreaterThan(0);
    expect(r.candidates.length).toBeLessThanOrEqual(5);
    expect(r.page).toBe(1);
    expect(r.limit).toBe(5);
    expect(r.total).toBeGreaterThan(0);
    for (const c of r.candidates) {
      expect(c.researchOnly).toBe(true);
      expect(c.academicYear).toBe(114);
      expect(["pending", "verified", "rejected", "unreadable", "unresolved"]).toContain(c.status);
    }
  });

  it("filters by schoolCode", () => {
    const r = loadCandidates({ schoolCode: "001", page: 1, limit: 10 });
    for (const c of r.candidates) expect(c.schoolCode).toBe("001");
    expect(r.total).toBeGreaterThan(0);
  });

  it("marks needsReview=false candidates as verified by default", () => {
    const r = loadCandidates({ needsReview: false, page: 1, limit: 10 });
    for (const c of r.candidates) {
      if (!c.decision) expect(c.status).toBe("verified");
    }
  });

  it("each candidate carries photo provenance fields", () => {
    const r = loadCandidates({ page: 1, limit: 3 });
    for (const c of r.candidates) {
      expect(typeof c.candidateId).toBe("string");
      expect(typeof c.academicYear).toBe("number");
      expect(typeof c.schoolCode).toBe("string");
      // imagePath and sha256 may be null if provenance missing, but keys exist
      expect(Object.keys(c)).toContain("imagePath");
      expect(Object.keys(c)).toContain("sha256");
      expect(Object.keys(c)).toContain("reviewReasons");
    }
  });
});
