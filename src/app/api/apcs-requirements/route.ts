import { NextResponse } from "next/server";
import { runQuery } from "@/lib/db";

export async function GET(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const admissionId = (searchParams.get("admissionId") ?? "").trim();
  if (!admissionId) {
    return NextResponse.json({ ok: false, error: "admissionId is required" }, { status: 400 });
  }
  try {
    const { rows } = await runQuery(
      `SELECT position, subject, requirement, multiplier, note, source_text
       FROM apcs_requirements WHERE admission_id = $1 ORDER BY position`,
      [admissionId],
    );
    return NextResponse.json({ ok: true, data: rows, meta: { count: rows.length } });
  } catch (err) {
    return NextResponse.json({ ok: false, error: "database_unavailable" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
