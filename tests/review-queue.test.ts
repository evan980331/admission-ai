import { describe, expect, it } from "vitest";
import {
  buildReviewEntry,
  sortReviewQueue,
  summarizeReviewQueue,
} from "../src/data/sieve/review-queue";

describe("P6.11 review queue", () => {
  it("sorts by risk score descending", () => {
    const a = buildReviewEntry({
      id: "a", year: 114, schoolCode: "001", departmentCode: "001001",
      imagePath: "x.png", ocrText: null, candidateValue: null,
      fieldsToVerify: [], evidenceSource: "photo", reason: "r",
    }, { missingRequiredFields: 1, ruleConflicts: 0, ocrStructureMismatch: false, codeUnreliable: false, engineDisagreement: false, implausibleNumeric: false, lowImageQuality: false, historyContradiction: false, candidateValue: null });
    const b = buildReviewEntry({
      id: "b", year: 114, schoolCode: "001", departmentCode: "001002",
      imagePath: "y.png", ocrText: null, candidateValue: null,
      fieldsToVerify: [], evidenceSource: "photo", reason: "r",
    }, { missingRequiredFields: 0, ruleConflicts: 2, ocrStructureMismatch: false, codeUnreliable: false, engineDisagreement: false, implausibleNumeric: false, lowImageQuality: false, historyContradiction: false, candidateValue: null });
    const sorted = sortReviewQueue([a, b]);
    expect(sorted[0]!.id).toBe("b");
  });

  it("summarizes distribution", () => {
    const e = buildReviewEntry({
      id: "c", year: 113, schoolCode: "002", departmentCode: null,
      imagePath: "z.png", ocrText: null, candidateValue: null,
      fieldsToVerify: [], evidenceSource: "photo", reason: "r",
    }, { missingRequiredFields: 0, ruleConflicts: 0, ocrStructureMismatch: false, codeUnreliable: false, engineDisagreement: false, implausibleNumeric: false, lowImageQuality: false, historyContradiction: false, candidateValue: null });
    const s = summarizeReviewQueue([e]);
    expect(s.total).toBe(1);
    expect(s.low).toBe(1);
  });
});
