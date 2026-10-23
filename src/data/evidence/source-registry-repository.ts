/**
 * P5.17 Source registry repository.
 * Persistent CRUD for source_records and row_source_links.
 * All operations are read-only or write through explicit methods;
 * no auto-import, no auto-promotion of third_party to official.
 */

import type { PoolClient } from "pg";
import type {
  SourceRecord,
  RowSourceLink,
  SourceTier,
  SourceStatus,
  VerificationLevel,
} from "./source-registry";

export interface SourceRecordRow extends SourceRecord {
  createdAt: string;
  updatedAt: string;
}

export interface RowSourceLinkRow extends RowSourceLink {
  linked_at: Date;
}

/**
 * Insert or upsert a source record. Returns the source id.
 * If a source with the same (source_name, academic_year, content_hash)
 * already exists, its non-null fields are refreshed and the existing id
 * is returned — no duplicate sources are created.
 */
export async function upsertSourceRecord(
  client: PoolClient,
  source: Omit<SourceRecord, "sourceId"> & { sourceId?: string },
): Promise<string> {
  const existing = await client.query(
    `SELECT id FROM source_records
     WHERE source_name = $1 AND academic_year = $2 AND content_hash = $3`,
    [source.sourceName, source.academicYear, source.contentHash],
  );
  if (existing.rowCount! > 0) {
    const id = existing.rows[0]!.id;
    await client.query(
      `UPDATE source_records
       SET source_url = COALESCE($1, source_url),
           tier = COALESCE($2, tier),
           bytes = COALESCE($3, bytes),
           acquired_at = COALESCE($4, acquired_at),
           parser_version = COALESCE($5, parser_version),
           status = COALESCE($6, status),
           verification_level = COALESCE($7, verification_level),
           import_approved = COALESCE($8, import_approved),
           import_blocked_reason = COALESCE($9, import_blocked_reason),
           research_only = COALESCE($10, research_only),
           notes = COALESCE($11, notes),
           updated_at = now()
       WHERE id = $12`,
      [
        source.sourceUrl ?? null,
        source.tier,
        source.bytes ?? null,
        source.acquiredAt ?? null,
        source.parserVersion ?? null,
        source.status,
        source.verificationLevel,
        source.importApproved,
        source.importBlockedReason ?? null,
        source.researchOnly,
        source.notes ?? null,
        id,
      ],
    );
    return id;
  }

  const res = await client.query(
    `INSERT INTO source_records
       (source_name, tier, source_url, academic_year, content_hash, bytes,
        acquired_at, parser_version, status, verification_level,
        import_approved, import_blocked_reason, research_only, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING id`,
    [
      source.sourceName,
      source.tier,
      source.sourceUrl ?? null,
      source.academicYear,
      source.contentHash ?? null,
      source.bytes ?? null,
      source.acquiredAt ?? null,
      source.parserVersion ?? null,
      source.status,
      source.verificationLevel,
      source.importApproved,
      source.importBlockedReason ?? null,
      source.researchOnly,
      source.notes ?? null,
    ],
  );
  return res.rows[0]!.id;
}

/**
 * Link a data row to a source. Idempotent: same (row_id, table_name, source_id)
 * is never duplicated.
 */
export async function linkRowToSource(
  client: PoolClient,
  link: Omit<RowSourceLink, "linkedAt"> & { linkedAt?: string },
): Promise<string> {
  const existing = await client.query(
    `SELECT id FROM row_source_links
     WHERE row_id = $1 AND table_name = $2 AND source_id = $3`,
    [link.rowId, link.tableName, link.sourceId],
  );
  if (existing.rowCount! > 0) {
    return existing.rows[0]!.id;
  }
  const res = await client.query(
    `INSERT INTO row_source_links
       (row_id, table_name, source_id, verification_level, notes)
     VALUES ($1,$2,$3,$4,$5)
     RETURNING id`,
    [
      link.rowId,
      link.tableName,
      link.sourceId,
      link.verificationLevel,
      link.notes ?? null,
    ],
  );
  return res.rows[0]!.id;
}

/**
 * Get all source records for a given academic year.
 */
export async function getSourcesByYear(
  client: PoolClient,
  academicYear: number,
): Promise<SourceRecordRow[]> {
  const res = await client.query(
    `SELECT * FROM source_records WHERE academic_year = $1 ORDER BY source_name`,
    [academicYear],
  );
  return res.rows.map((r: any) => ({
    sourceId: r.id,
    sourceName: r.source_name,
    tier: r.tier,
    sourceUrl: r.source_url,
    academicYear: r.academic_year,
    contentHash: r.content_hash,
    bytes: r.bytes,
    acquiredAt: r.acquired_at,
    parserVersion: r.parser_version,
    status: r.status,
    verificationLevel: r.verification_level,
    importApproved: r.import_approved,
    importBlockedReason: r.import_blocked_reason,
    researchOnly: r.research_only,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

/**
 * Get all sources linked to a specific row.
 */
export async function getSourcesForRow(
  client: PoolClient,
  rowId: string,
  tableName: string,
): Promise<(SourceRecordRow & { linkVerificationLevel: VerificationLevel })[]> {
  const res = await client.query(
    `SELECT sr.*, rsl.verification_level AS link_verification_level
     FROM row_source_links rsl
     JOIN source_records sr ON sr.id = rsl.source_id
     WHERE rsl.row_id = $1 AND rsl.table_name = $2`,
    [rowId, tableName],
  );
  return res.rows.map((r: any) => ({
    sourceId: r.id,
    sourceName: r.source_name,
    tier: r.tier,
    sourceUrl: r.source_url,
    academicYear: r.academic_year,
    contentHash: r.content_hash,
    bytes: r.bytes,
    acquiredAt: r.acquired_at,
    parserVersion: r.parser_version,
    status: r.status,
    verificationLevel: r.verification_level,
    importApproved: r.import_approved,
    importBlockedReason: r.import_blocked_reason,
    researchOnly: r.research_only,
    notes: r.notes,
    linkVerificationLevel: r.link_verification_level,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

/**
 * Check whether a source is eligible for formal import.
 * Mirrors isImportEligible() from source-registry.ts but against the DB.
 */
export async function isSourceImportEligible(
  client: PoolClient,
  sourceId: string,
): Promise<{ eligible: boolean; reason: string | null }> {
  const res = await client.query(
    `SELECT tier, status, import_approved, import_blocked_reason, research_only
     FROM source_records WHERE id = $1`,
    [sourceId],
  );
  if (res.rowCount === 0) {
    return { eligible: false, reason: "source not found" };
  }
  const s = res.rows[0]!;
  if (s.tier !== "official" && s.tier !== "official_mirror") {
    return { eligible: false, reason: `tier=${s.tier} (not official)` };
  }
  if (s.status !== "rows_mapped" && s.status !== "evidence_verified") {
    return { eligible: false, reason: `status=${s.status} (not mapped/verified)` };
  }
  if (s.import_blocked_reason) {
    return { eligible: false, reason: s.import_blocked_reason };
  }
  return { eligible: true, reason: null };
}