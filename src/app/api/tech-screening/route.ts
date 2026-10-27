import { NextResponse } from "next/server";
import { runQuery } from "@/lib/db";

/**
 * GET /api/tech-screening
 * Read-only tech screening groups for an admission.
 * Query: ?admissionId=...
 */
export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const admissionId = (searchParams.get("admissionId") ?? "").trim();
  if (!admissionId) {
    return NextResponse.json(
      { ok: false, error: "admissionId is required" },
      { status: 400 },
    );
  }
  try {
    const { rows } = await runQuery(
      `SELECT weight, weight_status, source_text
       FROM tech_screening_groups
       WHERE admission_id = $1`,
      [admissionId],
    );
    return NextResponse.json({ ok: true, data: rows, meta: { count: rows.length } });
  } catch (err) {
    return NextResponse.json({ ok: false, error: "database_unavailable" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
