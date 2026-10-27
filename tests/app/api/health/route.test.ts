import { describe, expect, it, vi, beforeEach } from "vitest";

const mockConnect = vi.fn();
const mockQuery = vi.fn();
const mockEnd = vi.fn();
vi.mock("pg", () => ({
  Client: vi.fn(() => ({
    connect: mockConnect,
    query: mockQuery,
    end: mockEnd,
  })),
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

function bodyOf(callIndex = 0): unknown {
  return mockJson.mock.calls[callIndex]?.[0];
}

function statusOf(callIndex = 0): number | undefined {
  return mockJson.mock.calls[callIndex]?.[1]?.status;
}

describe("GET /api/health", () => {
  it("returns healthy when DB reachable", async () => {
    mockConnect.mockResolvedValue(undefined);
    mockQuery.mockResolvedValue(undefined);
    mockEnd.mockResolvedValue(undefined);
    const mod = await import("../../../../src/app/api/health/route");
    await mod.GET();
    expect(mockConnect).toHaveBeenCalled();
    expect(mockQuery).toHaveBeenCalledWith("SELECT 1");
    expect(bodyOf(0)).toMatchObject({ ok: true, status: "healthy" });
  });

  it("returns unconfigured when DATABASE_URL missing", async () => {
    const prev = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    const mod = await import("../../../../src/app/api/health/route");
    await mod.GET();
    expect(mockConnect).not.toHaveBeenCalled();
    expect(bodyOf(0)).toMatchObject({ ok: false, status: "unconfigured" });
    expect(statusOf(0)).toBe(500);
    if (prev !== undefined) process.env.DATABASE_URL = prev;
  });

  it("returns unhealthy when DB unreachable", async () => {
    mockConnect.mockRejectedValue(new Error("connect ECONNREFUSED"));
    const mod = await import("../../../../src/app/api/health/route");
    await mod.GET();
    expect(bodyOf(0)).toMatchObject({ ok: false, status: "unhealthy" });
    expect(statusOf(0)).toBe(500);
  });
});
