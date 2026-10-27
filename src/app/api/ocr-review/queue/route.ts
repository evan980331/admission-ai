import { NextResponse } from "next/server";
import { loadCandidates, countByStatus, type OcrReviewStatus } from "@/lib/ocr-review";

/**
 * GET /api/ocr-review/queue
 * Read-only list of OCR standardization candidates with their human review status.
 * Query: ?year=115&schoolCode=001&status=pending|verified|rejected|unreadable|unresolved
 *        &needsReview=true|false&page=1&limit=50
 *
 * Research_only. Never writes to formal admission tables.
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const yearRaw = searchParams.get("year");
  let year: number | undefined;
  if (yearRaw) {
    year = Number(yearRaw);
    if (!Number.isInteger(year) || year < 100 || year > 200) {
      return NextResponse.json(
        { ok: false, error: "year must be an integer between 100 and 200" },
        { status: 400 },
      );
    }
  }
  const schoolCode = (searchParams.get("schoolCode") ?? "").trim() || undefined;
  const status = (searchParams.get("status") ?? "").trim() as OcrReviewStatus | undefined;
  if (status && !["pending", "verified", "rejected", "unreadable", "unresolved"].includes(status)) {
    return NextResponse.json({ ok: false, error: "invalid status" }, { status: 400 });
  }
  const needsReviewRaw = searchParams.get("needsReview");
  const needsReview = needsReviewRaw === "" ? undefined : needsReviewRaw === "true";
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const limit = Math.min(200, Math.max(1, Number(searchParams.get("limit")) || 50));

  try {
    const { candidates, total, page: p, limit: l } = loadCandidates({
      year,
      schoolCode,
      status,
      needsReview,
      page,
      limit,
    });
    return NextResponse.json({
      ok: true,
      researchOnly: true,
      data: candidates,
      statusCounts: countByStatus(),
      meta: { total, page: p, limit: l },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: "review_queue_unavailable" },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
