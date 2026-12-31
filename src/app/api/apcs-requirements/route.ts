import { NextResponse } from "next/server";

/**
 * GET /api/apcs-requirements — DISABLED 2026-12-31 (repairA).
 * The apcs_requirements table contains mis-ingested 分則 table headers
 * (387 rows, zero APCS content; see DB COMMENT + reports/repairA.md).
 * It must never be served as APCS requirements. Presence flag lives in
 * v_apcs_requirement_flag;級分門檻 detail is unavailable until rebuilt
 * from the official 簡章 (stage B/D).
 */
export async function GET(): Promise<Response> {
  return NextResponse.json(
    {
      ok: false,
      error: "apcs_requirements_disabled",
      detail:
        "APCS 篩選要求明細資料已下架（原表為誤灌表頭，非 APCS 內容）；門檻資料未取得，不以假資料呈現。",
      data: [],
      meta: { count: 0, dataStatus: "unavailable_disabled_fake_table" },
    },
    { status: 410 },
  );
}

export const dynamic = "force-dynamic";
