import { describe, expect, it, vi, beforeAll, beforeEach } from "vitest";

var mockQuery: ReturnType<typeof vi.fn>;
var mockConnect: ReturnType<typeof vi.fn>;
var mockEnd: ReturnType<typeof vi.fn>;
var mockClient: ReturnType<typeof vi.fn>;
vi.mock("pg", () => {
  mockQuery = vi.fn();
  mockConnect = vi.fn();
  mockEnd = vi.fn();
  mockClient = vi.fn(() => ({
    connect: mockConnect,
    query: mockQuery,
    end: mockEnd,
  }));
  return { default: { Client: mockClient }, Client: mockClient };
});

import { POST } from "../../../../src/app/api/fit-check/route";

// Route reads DATABASE_URL at request time; pg.Client is mocked, so only the
// presence check matters. Vitest does not load .env.local, so set it explicitly.
beforeAll(() => {
  process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/test";
});

function mockAdmissions(departments: any[]) {
  mockQuery.mockImplementation((sql: string) => {
    const s = String(sql);
    if (s.includes("FROM department_admissions a")) {
      return Promise.resolve({
        rows: departments.map((d) => ({
          school_code: d.schoolCode,
          dept_name: d.deptName,
          department_code: d.departmentCode,
          source_url: d.sourceUrl,
          data_version: d.dataVersion,
          gender_requirement: d.genderRequirement,
        })),
        rowCount: departments.length,
      });
    }
    if (s.includes("FROM screening_subject_rules x")) {
      return Promise.resolve({
        rows: [
          { subject: "國文", requirement: "前列", multiplier: 2, score_method: "*2", status: "active" },
          { subject: "英文", requirement: null, multiplier: null, score_method: null, status: "not_applicable" },
        ],
        rowCount: 2,
      });
    }
    if (s.includes("FROM second_stage_items x")) {
      return Promise.resolve({ rows: [], rowCount: 0 });
    }
    if (s.includes("FROM tech_screening_groups")) {
      return Promise.resolve({ rows: [{ c: 0 }], rowCount: 1 });
    }
    if (s.includes("FROM apcs_requirements")) {
      return Promise.resolve({ rows: [], rowCount: 0 });
    }
    if (s.includes("score_statistics")) {
      return Promise.resolve({
        rows: [
          { subject: "國文", top_standard: 13, high_standard: 12, average_standard: 10, low_standard: 8, bottom_standard: 6 },
          { subject: "英文", top_standard: 13, high_standard: 12, average_standard: 10, low_standard: 8, bottom_standard: 6 },
        ],
        rowCount: 2,
      });
    }
    return Promise.resolve({ rows: [], rowCount: 0 });
  });
}

describe("POST /api/fit-check (end-to-end via mocked DB)", () => {
  beforeEach(() => {
    mockConnect.mockResolvedValue(undefined);
    mockEnd.mockResolvedValue(undefined);
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });
  });

  it("returns compliant + non-compliant + insufficient-data results for a batch", async () => {
    mockAdmissions([
      { schoolCode: "001", deptName: "歷史學系", departmentCode: "001032", sourceUrl: "u1", dataVersion: "v1", genderRequirement: null },
      { schoolCode: "001", deptName: "外語學系", departmentCode: "001022", sourceUrl: "u2", dataVersion: "v2", genderRequirement: null },
    ]);
    const res = await POST(new Request("http://localhost/api/fit-check", {
      method: "POST",
      body: JSON.stringify({
        academicYear: 115,
        programType: "application",
        scores: { academicYear: 115, chinese: 13, english: 12, mathA: 11, mathB: null, social: 12, science: 11, listening: "B", gender: null },
        departmentCodes: ["001032", "001022"],
        interests: ["歷史"],
      }),
    }));
    expect(res.status).toBe(200);
    const b = (await res.json()) as any;
    expect(b.eligibility).toHaveLength(2);
    expect(b.probability.available).toBe(false);
    const hist = b.eligibility.find((e: any) => e.departmentCode === "001032");
    expect(["meets-thresholds", "fails-thresholds", "insufficient-data"]).toContain(hist.status);
  });

  it("returns 400 for invalid year", async () => {
    const res = await POST(new Request("http://localhost/api/fit-check", {
      method: "POST",
      body: JSON.stringify({ academicYear: 99, programType: "application", scores: {} }),
    }));
    expect(res.status).toBe(400);
    const b = await res.json();
    expect(b.error).toContain("academicYear");
  });

});
