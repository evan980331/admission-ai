/**
 * Residual lane1: per-year department name join (2026-12-31).
 * departments.name is the 115 master name; 116 display must come from
 * v_department_name_by_year keyed by (department_id, year), with the
 * master fallback explicitly labelled. DB-level verification (116 names
 * vs official index capture, 115 unchanged) is in
 * reports/residual-lane1-app-join.md; these tests pin the SQL shape so a
 * future edit cannot silently revert to bare d.name.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  DEPT_NAME_EXPR, DEPT_NAME_JOIN_ADMISSION,
  DEPT_NAME_SOURCE_MASTER_FALLBACK, DEPT_NAME_SOURCE_YEAR_IDENTITY,
  deptNameJoinForYearParam, deptNameSelect,
} from "@/lib/department-name";
import { evaluateEligibility } from "@/domain/eligibility/engine";
import { suitabilityService } from "@/server/analysis/services";

const mockRunQuery = vi.fn();
vi.mock("@/lib/db", () => ({
  runQuery: (...args: unknown[]) => mockRunQuery(...args),
  safeLimit: () => 50,
  safeOffset: () => 0,
  safeOrder: (raw: string | null, fallback: string) => raw ?? fallback,
}));
vi.mock("next/server", () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ body, init }),
  },
}));

beforeEach(() => vi.resetAllMocks());

describe("department-name SQL fragments", () => {
  it("joins the per-year view on department_id AND the admission year", () => {
    expect(DEPT_NAME_JOIN_ADMISSION).toContain("LEFT JOIN v_department_name_by_year dyn");
    expect(DEPT_NAME_JOIN_ADMISSION).toContain("dyn.department_id = a.department_id");
    expect(DEPT_NAME_JOIN_ADMISSION).toContain("dyn.year = a.year");
  });

  it("selects year name with labelled master fallback + confidence", () => {
    const s = deptNameSelect();
    expect(s).toContain("COALESCE(dyn.department_name, d.name) AS department_name");
    expect(s).toContain(`'${DEPT_NAME_SOURCE_YEAR_IDENTITY}'`);
    expect(s).toContain(`'${DEPT_NAME_SOURCE_MASTER_FALLBACK}'`);
    expect(s).toContain("AS department_name_source");
    expect(s).toContain("dyn.identity_confidence AS department_name_identity_confidence");
    expect(s).not.toMatch(/(^|[^.])\bd\.name AS department_name/);
  });

  it("supports dept_name / name aliases and bound-year join", () => {
    expect(deptNameSelect("dept_name")).toContain("AS dept_name,");
    expect(deptNameSelect("dept_name")).toContain("AS dept_name_source");
    expect(deptNameSelect("name")).toContain("AS name,");
    expect(deptNameJoinForYearParam("$3")).toContain("dyn.department_id = d.id AND dyn.year = $3");
    expect(DEPT_NAME_EXPR).toBe("COALESCE(dyn.department_name, d.name)");
  });
});

describe("GET /api/admissions (list)", () => {
  it("116 list SQL joins per-year name and searches the displayed name", async () => {
    mockRunQuery.mockResolvedValue({ rows: [], rowCount: 0 });
    const { GET } = await import("@/app/api/admissions/route");
    await GET(new Request("http://localhost/api/admissions?year=116&q=幼兒"));
    const [sql, params] = mockRunQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("LEFT JOIN v_department_name_by_year dyn");
    expect(sql).toContain("dyn.year = a.year");
    expect(sql).toContain("COALESCE(dyn.department_name, d.name) AS department_name");
    expect(sql).toContain("department_name_source");
    // search must match the per-year name, not only the 115 master name
    expect(sql).toContain("in lower(COALESCE(dyn.department_name, d.name))");
    expect(sql).not.toContain("d.name AS department_name");
    expect(params[0]).toBe(116);
  });
});

describe("GET /api/departments", () => {
  it("without year: master name, labelled as fallback, meta.year null", async () => {
    mockRunQuery.mockResolvedValue({ rows: [], rowCount: 0 });
    const { GET } = await import("@/app/api/departments/route");
    const res = (await GET(new Request("http://localhost/api/departments"))) as unknown as {
      body: { meta: { year: unknown } };
    };
    const [sql] = mockRunQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).not.toContain("v_department_name_by_year");
    expect(sql).toContain(`'${DEPT_NAME_SOURCE_MASTER_FALLBACK}' AS name_source`);
    expect(res.body.meta.year).toBeNull();
  });

  it("with year=116: joins per-year view with bound year param", async () => {
    mockRunQuery.mockResolvedValue({ rows: [], rowCount: 0 });
    const { GET } = await import("@/app/api/departments/route");
    const res = (await GET(
      new Request("http://localhost/api/departments?year=116&q=幼兒"),
    )) as unknown as { body: { meta: { year: unknown } } };
    const [sql, params] = mockRunQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("LEFT JOIN v_department_name_by_year dyn");
    expect(sql).toContain("dyn.department_id = d.id AND dyn.year = $1");
    expect(sql).toContain("COALESCE(dyn.department_name, d.name) AS name");
    expect(sql).toContain("COALESCE(dyn.department_name, d.name) ILIKE");
    expect(params[0]).toBe(116);
    expect(res.body.meta.year).toBe(116);
  });

  it("rejects invalid year", async () => {
    const { GET } = await import("@/app/api/departments/route");
    const res = (await GET(
      new Request("http://localhost/api/departments?year=999"),
    )) as unknown as { body: { ok: boolean }; init?: { status?: number } };
    expect(res.body.ok).toBe(false);
    expect(res.init?.status).toBe(400);
    expect(mockRunQuery).not.toHaveBeenCalled();
  });
});

describe("suitability year plumbing", () => {
  const deps = (seen: unknown[]) => ({
    loadDepartments: async (filter: unknown) => {
      seen.push(filter);
      return { profiles: [], truncated: false };
    },
  });

  it("passes year through; no master-name warning when year given", async () => {
    const seen: unknown[] = [];
    const r = await suitabilityService({ keywords: ["資訊"], year: 116 }, deps(seen));
    expect(seen[0]).toMatchObject({ year: 116 });
    expect(r.body.warnings.join()).not.toContain("115 主檔名");
  });

  it("without year: year null + explicit 115-master-name warning", async () => {
    const seen: unknown[] = [];
    const r = await suitabilityService({ keywords: ["資訊"] }, deps(seen));
    expect(seen[0]).toMatchObject({ year: null });
    expect(r.body.warnings.join()).toContain("115 主檔名");
  });
});

describe("fit-check verdict carries name source", () => {
  it("departmentNameSource propagates; absent source stays null", () => {
    const base = {
      academicYear: 116, schoolCode: "002", departmentCode: "002082",
      departmentName: "幼兒與家庭科學學系幼兒發展與教育組(青年儲蓄帳戶組)",
      sourceUrl: null, dataVersion: null, subjects: [], secondStage: [],
      genderRequirement: null, hasTechScreening: false,
    };
    const withSource = evaluateEligibility(
      { ...base, departmentNameSource: DEPT_NAME_SOURCE_YEAR_IDENTITY }, { scores: {}, listening: null, gender: null }, {},
    );
    expect(withSource.departmentName).toBe(base.departmentName);
    expect(withSource.departmentNameSource).toBe(DEPT_NAME_SOURCE_YEAR_IDENTITY);
    const without = evaluateEligibility(base, { scores: {}, listening: null, gender: null }, {});
    expect(without.departmentNameSource).toBeNull();
  });
});
