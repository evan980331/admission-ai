/**
 * UTW -> CAC verification buckets (P4.5 task phase, pure functions, no I/O).
 * CAC absence never implies UTW error; unverified stays unverified.
 * Same code with different department/group names refuses correspondence
 * (codes are reused across groups, e.g. 00247x-00252x 晨光 vs regular).
 * Third-party values keep third_party tier here; promotion rules live in
 * history-tiers.ts. "?" damage forces semantics_unknown (never guessed).
 */

export type VerifyBucket =
  | "cac_verified"
  | "utw_only_unverified"
  | "inconsistent"
  | "semantics_unknown"
  | "unmappable"
  | "insufficient_evidence";

export interface UtwRow {
  code: string;
  enroll: string | null;
  filter1: string | null;
  filter2: string | null;
  filter3: string | null;
  excess: string | null;
  /** Department/group name on the UTW side (optional; enables group check). */
  name?: string | null;
}

export interface CacEvidence {
  /** Row exists in CAC-derived sources (a-table / candidates / manifest). */
  present: boolean;
  /** Frozen GT visual values, when a human read the strip. */
  gtQuota: string | null;
  gtEq: string | null;
  /** Raw a-table quota cell (ASCII-stable digits expected). */
  atableQuota: string | null;
  /** Department/group name on the CAC side (optional; enables group check). */
  name?: string | null;
}

export interface VerifyRecord {
  code: string;
  bucket: VerifyBucket;
  basis: string[];
}

const hasDamage = (v: string | null): boolean =>
  typeof v === "string" && v.includes("?");

const isBlank = (v: string | null): boolean =>
  v === null || v.trim() === "";

const norm = (v: string | null): string | null => {
  if (v === null) return null;
  const t = v.trim();
  return t === "" ? null : t;
};

const normName = (v: string | null | undefined): string | null => {
  if (v === null || v === undefined) return null;
  const t = v.replace(/[\s　]+/g, "");
  return t === "" ? null : t;
};

export function verifyRow(utw: UtwRow, cac: CacEvidence): VerifyRecord {
  const basis: string[] = [];
  if (!/^\d{6}$/.test(utw.code) || !cac.present) {
    basis.push("code absent from CAC-derived sources; no correspondence asserted");
    return { code: utw.code, bucket: "unmappable", basis };
  }
  const un = normName(utw.name);
  const cn = normName(cac.name);
  if (un !== null && cn !== null && un !== cn) {
    basis.push(`group mismatch: UTW ${JSON.stringify(utw.name)} vs CAC ${JSON.stringify(cac.name)}; same code, different groups; code-only matching refused`);
    return { code: utw.code, bucket: "unmappable", basis };
  }
  const enroll = norm(utw.enroll);
  const f1 = norm(utw.filter1);
  if (enroll === null && f1 === null && norm(utw.filter2) === null && norm(utw.filter3) === null) {
    basis.push("enrollment and all filter cells blank; nothing to verify");
    return { code: utw.code, bucket: "insufficient_evidence", basis };
  }
  const damaged =
    hasDamage(utw.enroll) || hasDamage(f1) || hasDamage(utw.excess);
  // ASCII-stable agreement against frozen GT (quota digits; eq via mapping table only).
  if (cac.gtQuota !== null) {
    const quotaAgree = enroll !== null && enroll === cac.gtQuota;
    if (!quotaAgree) {
      basis.push(`enrollment ${JSON.stringify(enroll)} disagrees with GT quota ${cac.gtQuota}`);
      return { code: utw.code, bucket: "inconsistent", basis };
    }
    if (damaged || norm(utw.excess) === null) {
      basis.push("quota agrees with GT; excess/semantic cells damaged or blank -> meaning unknown");
      return { code: utw.code, bucket: "semantics_unknown", basis };
    }
    basis.push("quota agrees with frozen GT visual; excess cell intact");
    return { code: utw.code, bucket: "cac_verified", basis };
  }
  // No GT: cross-check enrollment digits against a-table only (weak, recorded as such).
  if (cac.atableQuota !== null && enroll !== null && enroll !== cac.atableQuota) {
    basis.push(`enrollment ${enroll} disagrees with a-table ${cac.atableQuota}; no GT to arbitrate`);
    return { code: utw.code, bucket: "inconsistent", basis };
  }
  if (damaged) {
    basis.push("no GT; cells carry ? damage; meaning not guessed");
    return { code: utw.code, bucket: "semantics_unknown", basis };
  }
  basis.push("UTW present; no CAC evidence covers this row; not verified, not refuted");
  return { code: utw.code, bucket: "utw_only_unverified", basis };
}

export function summarizeBuckets(records: VerifyRecord[]): Record<string, number> {
  const s: Record<string, number> = { total: records.length };
  for (const r of records) s[r.bucket] = (s[r.bucket] ?? 0) + 1;
  return s;
}

export interface RekeyProposal {
  utwCode: string;
  proposal: string | null;
  reason: string;
}

const normKey = (v: string | null | undefined): string | null => {
  if (v === null || v === undefined) return null;
  const t = v.replace(/[\s　]+/g, "").replace(/~+$/g, "");
  return t === "" ? null : t;
};

/**
 * Re-key proposals: match UTW rows to image rows by exact (normalized name,
 * quota). Blank rows can never match. Ambiguous matches stay null.
 * REVIEW-only output; nothing is relabeled here.
 */
export function proposeRekeys(
  utwRows: { code: string; name: string | null; quota: string | null }[],
  imageRows: { code: string; name: string; quota: string }[],
): RekeyProposal[] {
  const byPair = new Map<string, string[]>();
  for (const v of imageRows) {
    const k = `${normKey(v.name)}|${v.quota}`;
    const arr = byPair.get(k) ?? [];
    arr.push(v.code);
    byPair.set(k, arr);
  }
  return utwRows.map((r) => {
    const n = normKey(r.name);
    const q = (r.quota ?? "").trim() || null;
    if (n === null || q === null) {
      return { utwCode: r.code, proposal: null, reason: "blank name or quota: nothing to match on (insufficient)" };
    }
    const hits = byPair.get(`${n}|${q}`) ?? [];
    if (hits.length === 1) {
      const hit = hits[0]!;
      const keep = hit === r.code;
      return {
        utwCode: r.code,
        proposal: keep ? "keep-code" : hit,
        reason: keep
          ? "same code, name+quota agree (no re-key needed)"
          : "CROSS-YEAR CODE REASSIGNMENT suspected: UTW carries newer-era code with older values; human must confirm before use",
      };
    }
    if (hits.length === 0) {
      return { utwCode: r.code, proposal: null, reason: "no image row matches (name,quota); stays unmapped" };
    }
    return { utwCode: r.code, proposal: null, reason: `ambiguous: ${hits.length} image rows match; human must disambiguate` };
  });
}
