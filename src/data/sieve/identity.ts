/**
 * Department/group identity keys (P4.8-C, pure functions).
 * Codes are reused across admission groups (00247x-00252x 晨光 vs regular;
 * 002512/002522 公費生 vs regular), so the stable key binds the normalized
 * FULL department/group name. Missing names yield an explicitly unresolved
 * key that must never merge with anything.
 */

export const IDENTITY_VERSION = "identity-v0.1.0";

export interface DeptIdentity {
  year: number;
  schoolCode: string;
  departmentCode: string;
  programType: string;
  groupName: string | null;
}

export function normalizeName(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.replace(/[\s　]+/g, "");
  return t === "" ? null : t;
}

/** Parenthetical group qualifier, e.g. "(公費生A組)" or the leading program tag. Null when absent. */
export function extractGroupQualifier(name: string | null): string | null {
  const n = normalizeName(name);
  if (n === null) return null;
  const m = n.match(/[（(]([^（）()]+)[）)]\s*$/);
  if (m) return m[1]!;
  return null;
}

export function buildIdentityKey(id: DeptIdentity): string {
  const g = normalizeName(id.groupName);
  return [id.year, id.schoolCode, id.departmentCode, id.programType, g ?? "∅"].join("|");
}

/** True only when both sides carry names and they match exactly (post-normalization). */
export function sameGroup(a: string | null, b: string | null): boolean | null {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (na === null || nb === null) return null;
  return na === nb;
}
