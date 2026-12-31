/**
 * Per-year department name resolution (residual lane1, 2026-12-31).
 *
 * `departments.name` is the 115 master name and is NEVER overwritten
 * (repairB decision): 1,112/2,240 of the 116 rows differ from it, so any
 * query that displays `d.name` for a non-115 year shows the wrong 系名.
 * The per-year truth lives in `department_year_identity`, exposed as
 * `v_department_name_by_year` (year, school_code, department_code,
 * department_name, department_id, identity_confidence, identity_notes;
 * coverage 115=2,206 / 116=2,240, verified 2026-12-31).
 *
 * Every user-facing query that shows a department name for a specific
 * academic year must LEFT JOIN the view on (department_id, year) and
 * select COALESCE(year name, master name) together with an explicit
 * source label. The fallback exists for years without identity rows
 * (111-114 admissions have none); it is labelled, never silent, and the
 * fallback name must not be presented as that year's official name.
 * Requires sql/repairB.sql applied (view exists) before deploying.
 */

export const DEPT_NAME_SOURCE_YEAR_IDENTITY = "department_year_identity";
export const DEPT_NAME_SOURCE_MASTER_FALLBACK = "departments_master_fallback";

export type DepartmentNameSource =
  | typeof DEPT_NAME_SOURCE_YEAR_IDENTITY
  | typeof DEPT_NAME_SOURCE_MASTER_FALLBACK;

/**
 * Join for queries that already alias department_admissions as `a` and
 * departments as `d`. The year key is the admission's own year, so a
 * 116 row can never pick up the 115 name (and vice versa).
 */
export const DEPT_NAME_JOIN_ADMISSION =
  "LEFT JOIN v_department_name_by_year dyn " +
  "ON dyn.department_id = a.department_id AND dyn.year = a.year";

/**
 * Join for master-list queries (departments alias `d`, no admission row)
 * where the caller supplies the year as a bound parameter, e.g. `$3`.
 */
export function deptNameJoinForYearParam(param: string): string {
  return (
    "LEFT JOIN v_department_name_by_year dyn " +
    `ON dyn.department_id = d.id AND dyn.year = ${param}`
  );
}

/**
 * SELECT fragment: per-year name with labelled master fallback.
 * `alias` is the output column name (department_name / dept_name / name).
 * Also emits `<alias>_source` and, for the default alias only,
 * `department_name_identity_confidence` (null on fallback; 116 rows are
 * confidence 85 pending live official re-verify, per repairB).
 */
export function deptNameSelect(alias = "department_name"): string {
  const base =
    `COALESCE(dyn.department_name, d.name) AS ${alias}, ` +
    `CASE WHEN dyn.department_name IS NOT NULL ` +
    `THEN '${DEPT_NAME_SOURCE_YEAR_IDENTITY}' ` +
    `ELSE '${DEPT_NAME_SOURCE_MASTER_FALLBACK}' END AS ${alias}_source`;
  return alias === "department_name"
    ? `${base}, dyn.identity_confidence AS department_name_identity_confidence`
    : base;
}

/** Name expression for search/filter clauses (matches what is displayed). */
export const DEPT_NAME_EXPR = "COALESCE(dyn.department_name, d.name)";
