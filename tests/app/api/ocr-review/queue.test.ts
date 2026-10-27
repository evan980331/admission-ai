import { describe, expect, it, vi, beforeEach } from "vitest";

const mockLoadCandidates = vi.fn();
const mockCountByStatus = vi.fn();
const mockCountByRiskLevel = vi.fn();
const mockGetReviewQueueSummary = vi.fn();

vi.mock("@/lib/ocr-review", () => ({
  loadCandidates: (...args: unknown[]) => mockLoadCandidates(...args),
  countByStatus: () => mockCountByStatus(),
  countByRiskLevel: () => mockCountByRiskLevel(),
  getReviewQueueSummary: () => mockGetReviewQueueSummary(),
}));

const mockJson = vi.fn();
const mockStatus = vi.fn((_s: number) => ({ json: mockJson }));
vi.mock("next/server", () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => {
      mockJson(body, init);
      mockStatus(init?.status ?? 200);
      return { body, init };
    },
  },
}));

import { GET } from "@/app/api/ocr-review/queue/route";

function bodyOf(i = 0): unknown {
  return mockJson.mock.calls[i]?.[0];
}

function statusOf(i = 0): number | undefined {
  return mockStatus.mock.calls[i]?.[0];
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("GET /api/ocr-review/queue", () => {
  it("returns paginated candidates with risk counts", async () => {
    mockLoadCandidates.mockReturnValue({
      candidates: [],
      total: 0,
      page: 1,
      limit: 50,
    });
    mockCountByStatus.mockReturnValue({ pending: 0, verified: 0, rejected: 0, unreadable: 0, unresolved: 0 });
    mockCountByRiskLevel.mockReturnValue({ high: 0, medium: 0, low: 0 });

    const req = new Request("http://localhost/api/ocr-review/queue?year=114&riskLevel=high&page=1&limit=50");
    await GET(req);

    expect(mockLoadCandidates).toHaveBeenCalledWith({
      year: 114,
      schoolCode: undefined,
      status: undefined,
      riskLevel: "high",
      needsReview: undefined,
      page: 1,
      limit: 50,
    });
    expect(bodyOf(0)).toMatchObject({ ok: true, researchOnly: true, data: [] });
  });

  it("rejects invalid year", async () => {
    const req = new Request("http://localhost/api/ocr-review/queue?year=999");
    await GET(req);
    expect(statusOf(0)).toBe(400);
    expect(bodyOf(0)).toMatchObject({ ok: false, error: expect.stringContaining("year") });
  });

  it("rejects invalid riskLevel", async () => {
    const req = new Request("http://localhost/api/ocr-review/queue?riskLevel=extreme");
    await GET(req);
    expect(statusOf(0)).toBe(400);
    expect(bodyOf(0)).toMatchObject({ ok: false, error: expect.stringContaining("riskLevel") });
  });

  it("returns summary when summary=1", async () => {
    mockGetReviewQueueSummary.mockReturnValue({
      total: 1603,
      high: 1601,
      medium: 2,
      low: 0,
      byReason: {},
      byYear: { 111: 285, 112: 430, 113: 394, 114: 494 },
      byStatus: { pending: 1603, verified: 0, rejected: 0, unreadable: 0, unresolved: 0 },
    });

    const req = new Request("http://localhost/api/ocr-review/queue?summary=1");
    await GET(req);

    expect(mockGetReviewQueueSummary).toHaveBeenCalled();
    expect(bodyOf(0)).toMatchObject({
      ok: true,
      researchOnly: true,
      summary: { total: 1603, high: 1601, medium: 2, low: 0 },
    });
  });
});
