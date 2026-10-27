import { describe, expect, it, vi, beforeEach } from "vitest";
import { GET } from "../../../../src/app/api/admissions/route";

const mockRunQuery = vi.fn();
vi.mock("../../../../src/lib/db", () => ({
  runQuery: (...args: unknown[]) => mockRunQuery(...args),
  safeLimit: () => 50,
  safeOffset: () => 0,
  safeOrder: (raw: string | null, fallback: string) => raw ?? fallback,
}));

const mockJson = vi.fn();
vi.mock("next/server", () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => {
      mockJson(body, init);
      return { body, init };
    },
  },
}));

beforeEach(() => {
  vi.resetAllMocks();
});

function mockRequest(url: string): Request {
  return new Request(url);
}

function bodyOf(callIndex = 0): unknown {
  return mockJson.mock.calls[callIndex]?.[0];
}

describe("GET /api/admissions", () => {
  it("validates year parameter", async () => {
    await GET(mockRequest("http://localhost/api/admissions?year=999"));
    expect(bodyOf(0)).toMatchObject({ ok: false, error: expect.stringContaining("year") });
    expect(mockJson.mock.calls[0]?.[1]?.status).toBe(400);
    expect(mockRunQuery).not.toHaveBeenCalled();
  });

  it("validates programType parameter", async () => {
    await GET(mockRequest("http://localhost/api/admissions?year=115&programType=bogus"));
    expect(bodyOf(0)).toMatchObject({ ok: false, error: expect.stringContaining("programType") });
    expect(mockJson.mock.calls[0]?.[1]?.status).toBe(400);
    expect(mockRunQuery).not.toHaveBeenCalled();
  });

  it("queries admissions with parameterized SQL", async () => {
    mockRunQuery.mockResolvedValue({ rows: [], rowCount: 0 });
    await GET(mockRequest("http://localhost/api/admissions?year=115&programType=application&limit=20"));
    const [sql, params] = mockRunQuery.mock.calls[0] as [unknown, unknown[]];
    expect(String(sql)).toContain("WHERE a.year = $1 AND ap.program_type = $2");
    expect(params[0]).toBe(115);
    expect(params[1]).toBe("application");
    expect(bodyOf(0)).toMatchObject({ ok: true, data: expect.any(Array) });
  });

  it("returns 500 when database is unavailable", async () => {
    mockRunQuery.mockRejectedValue(new Error("database_unavailable"));
    await GET(mockRequest("http://localhost/api/admissions?year=115&programType=application"));
    expect(bodyOf(0)).toMatchObject({ ok: false, error: "database_unavailable" });
    expect(mockJson.mock.calls[0]?.[1]?.status).toBe(500);
  });
});
