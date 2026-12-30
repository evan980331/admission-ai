/**
 * P5.15 Unified source & evidence management.
 *
 * Defines source tiers and verification levels so no single boolean
 * conflates "file exists" / "file parsed" / "row mapped to source" /
 * "evidence independently verified".
 *
 * All sources are research_only unless explicitly promoted through an
 * independent authorization flow. Third-party data never becomes
 * official-verified by default.
 */

export type SourceTier =
  | "official"
  | "official_mirror"
  | "third_party"
  | "university"
  | "unverified";

export type SourceStatus =
  | "source_exists"        // URL/file known to exist
  | "source_acquired"      // bytes retrieved & hash recorded
  | "content_parsed"       // parsed into structured rows
  | "rows_mapped"          // rows linked to target records
  | "evidence_verified";   // independently verified against primary

export type VerificationLevel =
  | "none"
  | "structural"     // schema/structure validated only
  | "cross_checked"  // compared against a second source
  | "primary_verified"; // verified against official primary source

export interface SourceRecord {
  /** Stable source identifier (UUID or content hash). */
  sourceId: string;
  /** Human-readable source name. */
  sourceName: string;
  /** Source type/tier. */
  tier: SourceTier;
  /** Source URL or file path. */
  sourceUrl: string | null;
  /** Academic year this source covers. */
  academicYear: number;
  /** Original file/content hash (sha256). */
  contentHash: string | null;
  /** Bytes retrieved (if acquired). */
  bytes: number | null;
  /** When the source was acquired. */
  acquiredAt: string | null;
  /** Parser/extractor version used. */
  parserVersion: string | null;
  /** Current verification status. */
  status: SourceStatus;
  /** Depth of independent verification. */
  verificationLevel: VerificationLevel;
  /** Whether this source is approved for formal import. */
  importApproved: boolean;
  /** Reason if not approved or blocked. */
  importBlockedReason: string | null;
  /** Research-only flag (never formal admission data). */
  researchOnly: boolean;
  /** Notes / limitations. */
  notes: string | null;
}

export interface RowSourceLink {
  /** Target table row identifier. */
  rowId: string;
  /** Target table name. */
  tableName: string;
  /** Source this row traces to. */
  sourceId: string;
  /** When the link was established. */
  linkedAt: string;
  /** Verification level at link time. */
  verificationLevel: VerificationLevel;
  /** Optional notes. */
  notes: string | null;
}

/**
 * Classify a source tier from raw metadata. Never promotes third_party
 * to official automatically.
 */
export function classifySourceTier(args: {
  isOfficialPrimary: boolean;
  isOfficialMirror: boolean;
  isThirdParty: boolean;
  isUnverified: boolean;
}): SourceTier {
  if (args.isOfficialPrimary) return "official";
  if (args.isOfficialMirror) return "official_mirror";
  if (args.isThirdParty) return "third_party";
  return "unverified";
}

/**
 * Determine whether a source is eligible for formal import.
 * Requires official tier + content_parsed status + evidence verified.
 */
export function isImportEligible(source: SourceRecord): boolean {
  if (source.researchOnly && !source.importApproved) return false;
  if (source.tier !== "official" && source.tier !== "official_mirror")
    return false;
  if (source.status !== "rows_mapped" && source.status !== "evidence_verified")
    return false;
  if (source.importBlockedReason) return false;
  return true;
}

export const SOURCE_REGISTRY_VERSION = "source-registry-v0.1.0";