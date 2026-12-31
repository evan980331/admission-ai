/**
 * Input validation for the analysis compute APIs (placement / suitability /
 * evidence / essay-check). Pure parsing of unknown JSON into typed inputs.
 * Red lines enforced here: missing scores stay null (never coerced to 0),
 * unknown fields are ignored, sizes are capped, and every rejection is an
 * explicit 400 via ValidationError — nothing is guessed or clamped.
 */
import {
  SUBJECT_KEYS, validateScores,
  type GsatScores, type SubjectKey,
} from "@/domain/shared/subjects";
import type { Artifact, ReviewRequirement } from "@/domain/portfolio-evidence/organise";

export class ValidationError extends Error {}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function asRecord(v: unknown, field = "body"): Record<string, unknown> {
  if (!isRecord(v)) throw new ValidationError(`${field} 須為 JSON 物件`);
  return v;
}

export function reqString(v: unknown, field: string, maxLen = 200): string {
  if (typeof v !== "string" || v.trim() === "") throw new ValidationError(`${field} 為必填字串`);
  if (v.length > maxLen) throw new ValidationError(`${field} 過長（上限 ${maxLen} 字）`);
  return v.trim();
}

export function optString(v: unknown, field: string, maxLen = 200): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new ValidationError(`${field} 須為字串或 null`);
  if (v.length > maxLen) throw new ValidationError(`${field} 過長（上限 ${maxLen} 字）`);
  const t = v.trim();
  return t === "" ? null : t;
}

export function stringArray(v: unknown, field: string, maxItems = 50, maxLen = 100): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new ValidationError(`${field} 須為字串陣列`);
  if (v.length > maxItems) throw new ValidationError(`${field} 項目過多（上限 ${maxItems}）`);
  return v.map((x, i) => {
    if (typeof x !== "string") throw new ValidationError(`${field}[${i}] 須為字串`);
    if (x.length > maxLen) throw new ValidationError(`${field}[${i}] 過長（上限 ${maxLen} 字）`);
    return x.trim();
  }).filter((x) => x !== "");
}

export function optInt(v: unknown, field: string, min: number, max: number): number | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) {
    throw new ValidationError(`${field} 須為 ${min}-${max} 整數或 null`);
  }
  return v;
}

export function deptCode(v: unknown, field = "departmentCode"): string {
  const s = reqString(v, field, 6);
  if (!/^[0-9]{6}$/.test(s)) throw new ValidationError(`${field} 須為 6 碼數字校系代碼`);
  return s;
}

/** Scores: absent/null subject = not taken (null), never 0. */
export function parseScores(v: unknown): GsatScores {
  const rec = asRecord(v, "scores");
  const scores = {} as GsatScores;
  for (const key of SUBJECT_KEYS) {
    const raw = rec[key] ?? rec[camelSubject(key)];
    if (raw === undefined || raw === null) {
      scores[key] = null;
    } else if (typeof raw === "number") {
      scores[key] = raw;
    } else {
      throw new ValidationError(`scores.${key} 須為 0-15 整數或 null`);
    }
  }
  const errors = validateScores(scores).filter((i) => i.level === "error");
  if (errors.length > 0) throw new ValidationError(errors.map((e) => e.message).join("；"));
  return scores;
}

/** Accept fit-check style camelCase keys (mathA/mathB) as aliases. */
function camelSubject(key: SubjectKey): string {
  return key === "math_a" ? "mathA" : key === "math_b" ? "mathB" : key;
}

export function parseArtifacts(v: unknown): Artifact[] {
  if (!Array.isArray(v)) throw new ValidationError("artifacts 須為陣列");
  if (v.length > 100) throw new ValidationError("artifacts 項目過多（上限 100）");
  return v.map((raw, i) => {
    const a = asRecord(raw, `artifacts[${i}]`);
    return {
      id: optString(a.id, `artifacts[${i}].id`, 64) ?? `artifact-${i + 1}`,
      title: reqString(a.title, `artifacts[${i}].title`, 300),
      type: optString(a.type, `artifacts[${i}].type`, 100),
      tags: stringArray(a.tags, `artifacts[${i}].tags`, 20, 50),
      date: optString(a.date, `artifacts[${i}].date`, 32),
      description: optString(a.description, `artifacts[${i}].description`, 2000),
    };
  });
}

export function parseRequirements(v: unknown): ReviewRequirement[] {
  if (!Array.isArray(v)) throw new ValidationError("requirements 須為陣列");
  if (v.length > 100) throw new ValidationError("requirements 項目過多（上限 100）");
  return v.map((raw, i) => {
    const r = asRecord(raw, `requirements[${i}]`);
    return {
      name: reqString(r.name, `requirements[${i}].name`, 300),
      requirementText: optString(r.requirementText, `requirements[${i}].requirementText`, 2000),
      weightText: optString(r.weightText, `requirements[${i}].weightText`, 32),
    };
  });
}
