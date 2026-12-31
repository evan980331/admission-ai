import { requireRouteAccess } from "@/server/auth/admin-auth";
import { NextResponse } from "next/server";
import { saveDecision, type OcrReviewStatus, type OcrReviewDecision, RUN_ID } from "@/lib/ocr-review";

/**
 * POST /api/ocr-review/submit
 * Submit a human review decision for an OCR candidate. Append-only: each
 * submission is recorded as a new line; it never overwrites prior decisions
 * and never writes to formal admission tables.
 *
 * Body: {
 *   candidateId, status ("pending"|"verified"|"rejected"|"unreadable"|"unresolved"),
 *   confirmedBy, confirmedValues (field->value), notes,
 *   sourceFile, sourceSha256
 * }
 */
export async function POST(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/ocr-review/submit", "POST");
  if (denied) return denied;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid JSON body" }, { status: 400 });
  }
  const {
    candidateId,
    status,
    confirmedBy,
    confirmedValues,
    notes,
    sourceFile,
    sourceSha256,
  } = body as {
    candidateId?: string;
    status?: OcrReviewStatus;
    confirmedBy?: string | null;
    confirmedValues?: Record<string, string | null> | null;
    notes?: string | null;
    sourceFile?: string;
    sourceSha256?: string;
  };

  if (!candidateId || typeof candidateId !== "string") {
    return NextResponse.json({ ok: false, error: "candidateId is required" }, { status: 400 });
  }
  if (!status || !["pending", "verified", "rejected", "unreadable", "unresolved"].includes(status)) {
    return NextResponse.json({ ok: false, error: "valid status is required" }, { status: 400 });
  }

  const decision: OcrReviewDecision = {
    candidateId,
    status,
    confirmedBy: confirmedBy ?? null,
    confirmedAt: new Date().toISOString(),
    confirmedValues: confirmedValues ?? null,
    notes: notes ?? null,
    secondReviewBy: null,
    secondReviewAt: null,
    secondReviewStatus: null,
    secondReviewAgreed: null,
    sourceFile: sourceFile ?? null,
    sourceSha256: sourceSha256 ?? null,
    runId: RUN_ID,
  };

  try {
    saveDecision(decision);
    return NextResponse.json({ ok: true, data: decision }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: "review_decision_save_failed" },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
