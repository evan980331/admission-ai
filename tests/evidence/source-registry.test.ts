/**
 * P5.15 Source registry tests.
 */
import { describe, expect, it } from "vitest";
import {
  classifySourceTier,
  isImportEligible,
  type SourceRecord,
} from "../../src/data/evidence/source-registry";

function mkSource(overrides: Partial<SourceRecord> = {}): SourceRecord {
  return {
    sourceId: "src-1",
    sourceName: "test source",
    tier: "third_party",
    sourceUrl: null,
    academicYear: 115,
    contentHash: null,
    bytes: null,
    acquiredAt: null,
    parserVersion: null,
    status: "source_exists",
    verificationLevel: "none",
    importApproved: false,
    importBlockedReason: null,
    researchOnly: true,
    notes: null,
    ...overrides,
  };
}

describe("classifySourceTier", () => {
  it("official primary", () => {
    expect(classifySourceTier({ isOfficialPrimary: true, isOfficialMirror: false, isThirdParty: false, isUnverified: false })).toBe("official");
  });
  it("official mirror", () => {
    expect(classifySourceTier({ isOfficialPrimary: false, isOfficialMirror: true, isThirdParty: false, isUnverified: false })).toBe("official_mirror");
  });
  it("third party", () => {
    expect(classifySourceTier({ isOfficialPrimary: false, isOfficialMirror: false, isThirdParty: true, isUnverified: false })).toBe("third_party");
  });
  it("unverified default", () => {
    expect(classifySourceTier({ isOfficialPrimary: false, isOfficialMirror: false, isThirdParty: false, isUnverified: true })).toBe("unverified");
  });
});

describe("isImportEligible", () => {
  it("third party not eligible", () => {
    expect(isImportEligible(mkSource({ tier: "third_party", status: "evidence_verified" }))).toBe(false);
  });
  it("official but not mapped not eligible", () => {
    expect(isImportEligible(mkSource({ tier: "official", status: "content_parsed" }))).toBe(false);
  });
  it("official mapped verified eligible", () => {
    expect(isImportEligible(mkSource({ tier: "official", status: "evidence_verified", importBlockedReason: null, researchOnly: false, importApproved: true }))).toBe(true);
  });
  it("blocked reason not eligible", () => {
    expect(isImportEligible(mkSource({ tier: "official", status: "evidence_verified", importBlockedReason: "robots" }))).toBe(false);
  });
});