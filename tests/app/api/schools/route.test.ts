import { describe, expect, it, vi, beforeEach } from "vitest";
import { GET } from "../../../../src/app/api/schools/route";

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

describe("GET /api/schools", () => {
  it("returns schools list with pagination meta", async () => {
    mockRunQuery.mockResolvedValue({
      rows: [
        { school_code: "001", name: "臺大", short_name: null, school_type: null, location: null },
      ],
      rowCount: 1,
    });
    await GET(mockRequest("http://localhost/api/schools?q=台&limit=10&offset=0&orderBy=name"));
    expect(mockRunQuery).toHaveBeenCalledTimes(1);
    const calledSql = String(mockRunQuery.mock.calls[0][0]);
    expect(calledSql).toContain("ILIKE");
    expect(bodyOf(0)).toMatchObject({ ok: true, data: expect.any(Array) });
  });

  it("returns 500 when database is unavailable", async () => {
    mockRunQuery.mockRejectedValue(new Error("database_unavailable"));
    await GET(mockRequest("http://localhost/api/schools"));
    expect(bodyOf(0)).toMatchObject({ ok: false, error: "database_unavailable" });
    expect(mockJson.mock.calls[0]?.[1]?.status).toBe(500);
  });
});
