/**
 * P6.5 SHA-256 source integrity verification (research_only, read-only).
 *
 * Investigates SHA-256 mismatches reported in P6.4 acquisition.
 * Distinguishes:
 *   1. Raw file bytes (original download, e.g. .xlsx, .pdf)
 *   2. Processed artifact (parsed JSON result)
 *   3. Standardized data content (normalized records)
 *
 * Different artifacts legitimately have different hashes. A mismatch between
 * the registry's recorded hash (raw file) and the processed artifact's hash
 * is EXPECTED and NOT evidence of corruption.
 *
 * Pure functions + synchronous file I/O. No DB access. No production writes.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { DiscoveredSource } from "./source-discovery";
import type { ParsedSourceRecord } from "./source-acquisition";

export const SHA_VERIFICATION_VERSION = "sha-verification-v0.1.0";

/** Verification result per source. */
export interface SourceHashVerification {
  sourceId: string;
  sourceName: string;
  academicYear: number;
  tier: string;
  /** Hash recorded in source registry (raw file hash). */
  registryHash: string | null;
  /** Actual hash of the local file found at localFilePath. */
  localFileHash: string | null;
  /** Actual hash of the processed artifact (if different file). */
  artifactHash: string | null;
  rawFileHash: string | null;
  /** Whether registry hash matches local file hash. */
  registryMatch: boolean;
  /** Whether local file hash matches artifact hash. */
  artifactMatch: boolean;
  /** Overall verification conclusion. */
  conclusion: "verified" | "mismatch_expected" | "mismatch_unexpected" | "unverifiable" | "missing";
  /** Human-readable explanation. */
  explanation: string;
  /** Recommended action. */
  recommendation: string;
}

/** Overall SHA verification report. */
export interface ShaVerificationReport {
  generatedAt: string;
  verificationVersion: string;
  totalSources: number;
  verified: number;
  mismatchExpected: number;
  mismatchUnexpected: number;
  unverifiable: number;
  missing: number;
  sources: SourceHashVerification[];
  summary: {
    rawFilesPresent: number;
    processedArtifactsPresent: number;
    registryHashesPresent: number;
    hashesMatchRegistry: number;
    hashesDifferExpected: number;
    hashesDifferUnexpected: number;
  };
  recommendations: string[];
}

/**
 * Compute SHA-256 of a file.
 */
function sha256File(filePath: string): { hash: string | null; bytes: number | null } {
  try {
    const buf = fs.readFileSync(filePath);
    return {
      hash: crypto.createHash("sha256").update(buf).digest("hex"),
      bytes: buf.length,
    };
  } catch {
    return { hash: null, bytes: null };
  }
}

/**
 * Verify SHA-256 integrity for all discovered sources.
 */
export function verifySourceHashes(
  sources: DiscoveredSource[],
  parsed: ParsedSourceRecord[],
): ShaVerificationReport {
  const now = new Date().toISOString();
  const results: SourceHashVerification[] = [];

  // Build lookup of parsed records by sourceId for artifact hash
  const parsedBySource = new Map<string, ParsedSourceRecord>();
  for (const p of parsed) {
    parsedBySource.set(p.sourceId, p);
  }

  for (const src of sources) {
    const registryHash = src.contentHash;
    const localFilePath = src.localFilePath;
    const rawFilePath = src.rawFilePath;

    const localFileInfo = localFilePath ? sha256File(localFilePath) : { hash: null, bytes: null };
    const rawFileInfo = rawFilePath ? sha256File(rawFilePath) : { hash: null, bytes: null };

    const parsedRec = parsedBySource.get(src.sourceId);
    const artifactHash = parsedRec?.sha256 ?? null;

    let conclusion: SourceHashVerification["conclusion"];
    let explanation: string;
    let recommendation: string;

    // Determine which hash the registry recorded
    const registryIsRaw = src.localFileFound && src.localFilePath?.includes("raw/");
    const registryIsProcessed = src.localFileFound && src.localFilePath?.includes("processed/");

    if (!registryHash) {
      conclusion = "unverifiable";
      explanation = "No registry hash recorded; cannot verify integrity";
      recommendation = "Record registry hash after raw file acquisition";
    } else if (!localFileInfo.hash && !rawFileInfo.hash) {
      conclusion = "missing";
      explanation = "Neither local file nor raw file found on disk";
      recommendation = "Acquire source file before hash verification";
    } else if (registryHash === localFileInfo.hash) {
      conclusion = "verified";
      explanation = "Registry hash matches local file hash";
      recommendation = "No action needed";
    } else if (registryHash === rawFileInfo.hash) {
      // Registry recorded raw file hash, but local file path points to processed artifact
      conclusion = "mismatch_expected";
      explanation = `Registry hash matches raw file (${rawFilePath}), not processed artifact (${localFilePath}). Different artifacts legitimately have different hashes.`;
      recommendation = "Record separate hashes for raw file and processed artifact in registry";
    } else if (artifactHash && registryHash === artifactHash) {
      conclusion = "mismatch_expected";
      explanation = `Registry hash matches processed artifact hash. Local file at ${localFilePath} is a different artifact.`;
      recommendation = "No action needed; hash refers to processed artifact, not raw file";
    } else {
      conclusion = "mismatch_unexpected";
      explanation = `Registry hash (${registryHash}) does not match local file (${localFileInfo.hash}) or raw file (${rawFileInfo.hash})`;
      recommendation = "Re-acquire source file and re-record hash; investigate possible corruption";
    }

    results.push({
      sourceId: src.sourceId,
      sourceName: src.sourceName,
      academicYear: src.academicYear,
      tier: src.tier,
      registryHash,
      localFileHash: localFileInfo.hash,
      artifactHash,
      rawFileHash: rawFileInfo.hash,
      registryMatch: registryHash ? registryHash === localFileInfo.hash : false,
      artifactMatch: artifactHash ? registryHash === artifactHash : false,
      conclusion,
      explanation,
      recommendation,
    });
  }

  // Compute summary
  let verified = 0;
  let mismatchExpected = 0;
  let mismatchUnexpected = 0;
  let unverifiable = 0;
  let missing = 0;

  let rawFilesPresent = 0;
  let processedArtifactsPresent = 0;
  let registryHashesPresent = 0;
  let hashesMatchRegistry = 0;
  let hashesDifferExpected = 0;
  let hashesDifferUnexpected = 0;

  for (const r of results) {
    switch (r.conclusion) {
      case "verified": verified++; break;
      case "mismatch_expected": mismatchExpected++; break;
      case "mismatch_unexpected": mismatchUnexpected++; break;
      case "unverifiable": unverifiable++; break;
      case "missing": missing++; break;
    }

    if (r.rawFileHash) rawFilesPresent++;
    if (r.artifactHash) processedArtifactsPresent++;
    if (r.registryHash) registryHashesPresent++;
    if (r.registryMatch) hashesMatchRegistry++;
    if (r.conclusion === "mismatch_expected") hashesDifferExpected++;
    if (r.conclusion === "mismatch_unexpected") hashesDifferUnexpected++;
  }

  const recommendations: string[] = [];
  if (mismatchUnexpected > 0) {
    recommendations.push(
      `${mismatchUnexpected} sources have unexpected hash mismatches; re-acquire and re-record hashes`,
    );
  }
  if (mismatchExpected > 0) {
    recommendations.push(
      `${mismatchExpected} sources have expected mismatches (raw vs processed artifact); update registry to record separate hashes`,
    );
  }
  const unverifiablePlusMissing = unverifiable + missing;
  if (unverifiablePlusMissing > 0) {
    recommendations.push(
      `${unverifiablePlusMissing} sources cannot be hash-verified; acquire missing files or record registry hashes`,
    );
  }

  return {
    generatedAt: now,
    verificationVersion: SHA_VERIFICATION_VERSION,
    totalSources: results.length,
    verified,
    mismatchExpected,
    mismatchUnexpected,
    unverifiable,
    missing,
    sources: results,
    summary: {
      rawFilesPresent,
      processedArtifactsPresent,
      registryHashesPresent,
      hashesMatchRegistry,
      hashesDifferExpected,
      hashesDifferUnexpected,
    },
    recommendations,
  };
}

