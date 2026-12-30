/**
 * P13.B — 116 child-table completion (dry-run by default).
 *
 * Source: data/processed/official/116/application/116-import-candidates.json
 * (produced from the captured official detail HTML; no new data invented).
 *
 * B3 review_requirements : 1 row per admission, mirroring the 115 shape
 *                          (source_text keeps the full official review text).
 * B4 tech_screening      : groups + items from the candidate tech block.
 * B5 special_requirements: gender / offshore rows only when the official page
 *                          actually states a value; other kinds are reported
 *                          as not_applicable pending DOM verification.
 * B6 quality_status      : rows with a null_reason, or READY without any
 *                          second-stage items, are demoted to PARTIAL.
 *
 * APCS is intentionally NOT backfilled: the candidate `apcs` block for 116
 * contains schedule-table rows (第一階段/第二階段/指定項目甄試費), not an APCS
 * requirement block. Importing it would inject non-APCS data.
 *
 * Idempotent: existing child rows are never overwritten or deleted.
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const { Client } = pg;
const APPLY = process.argv.includes("--apply");
const CANDIDATES = path.join(process.cwd(), "data", "processed", "official", "116", "application", "116-import-candidates.json");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p13-completion");

interface Candidate {
  department_code: string;
  school_code: string;
  quality_status: string;
  review_items: string | null;
  gender_requirement: string | null;
  offshore_restriction: string | null;
  tech_screening: {
    weight: string | null;
    weightStatus: "shared" | "attributed_to_stage2" | "unstated" | string;
    items: { name: string; requirement: string | null; multiplier: string | null; scoreMethod: string | null }[];
  } | null;
  null_reason?: string | null;
  apcs: unknown;
}

function num(v: string | null): number | null {
  if (v == null) return null;
  const n = Number(String(v).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : null;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(CANDIDATES, "utf8"));
  const candidates: Candidate[] = data.candidates ?? data;
  console.log(`candidates: ${candidates.length} mode=${APPLY ? "apply" : "dry-run"}`);

  const client = new Client({ connectionString: url });
  await client.connect();
  const q = async (sql: string, params: any[] = []) => (await client.query(sql, params)).rows;

  const admRows = await q(
    `SELECT da.id, d.department_code AS code
     FROM department_admissions da
     JOIN departments d ON d.id = da.department_id
     WHERE da.year = 116`,
  );
  const admId = new Map<string, string>(admRows.map((r: any) => [r.code, r.id]));
  console.log(`116 admissions in DB: ${admId.size}`);

  const existingReview = new Set<string>(
    (await q(`SELECT r.admission_id id FROM review_requirements r JOIN department_admissions a ON a.id=r.admission_id WHERE a.year=116`))
      .map((r: any) => r.id),
  );
  const existingTech = new Set<string>(
    (await q(`SELECT g.admission_id id FROM tech_screening_groups g JOIN department_admissions a ON a.id=g.admission_id WHERE a.year=116`))
      .map((r: any) => r.id),
  );
  const existingSpecial = new Set<string>(
    (await q(`SELECT s.admission_id||'|'||s.kind k FROM special_requirements s JOIN department_admissions a ON a.id=s.admission_id WHERE a.year=116`))
      .map((r: any) => r.k),
  );
  const stage2Count = new Map<string, number>(
    (await q(`SELECT si.admission_id id, count(*)::int n FROM second_stage_items si JOIN department_admissions a ON a.id=si.admission_id WHERE a.year=116 GROUP BY 1`))
      .map((r: any) => [r.id, Number(r.n)]),
  );

  const plan = {
    review: [] as { id: string; text: string }[],
    techGroups: [] as { id: string; weight: string | null; status: string; sourceText: string; items: Candidate["tech_screening"] extends null ? never : NonNullable<Candidate["tech_screening"]>["items"] }[],
    special: [] as { id: string; kind: string; value: string; sourceText: string }[],
    quality: [] as { id: string; code: string; reason: string }[],
    skipped: { noAdmission: [] as string[], apcs: [] as string[], techEmpty: 0, reviewEmpty: 0 },
  };

  for (const c of candidates) {
    const id = admId.get(c.department_code);
    if (!id) {
      plan.skipped.noAdmission.push(c.department_code);
      continue;
    }
    if (c.review_items && c.review_items.trim() && !existingReview.has(id)) {
      plan.review.push({ id, text: c.review_items.trim() });
    } else if (!c.review_items || !c.review_items.trim()) {
      plan.skipped.reviewEmpty++;
    }
    if (c.tech_screening && c.tech_screening.items?.length && !existingTech.has(id)) {
      const ts = c.tech_screening;
      plan.techGroups.push({
        id,
        weight: ts.weight,
        status: ["shared", "attributed_to_stage2", "unstated"].includes(ts.weightStatus) ? ts.weightStatus : "unstated",
        sourceText: ts.items.map((it) => `${it.name}|${it.requirement ?? ""}|${it.multiplier ?? ""}|${it.scoreMethod ?? ""}`).join(" / "),
        items: ts.items,
      });
    } else if (c.tech_screening && !(c.tech_screening.items?.length)) {
      plan.skipped.techEmpty++;
    }
    const specials: [string, string | null][] = [
      ["gender_restriction", c.gender_requirement],
      ["offshore_restriction", c.offshore_restriction],
    ];
    for (const [kind, value] of specials) {
      if (value && value.trim() && !existingSpecial.has(`${id}|${kind}`)) {
        plan.special.push({ id, kind, value: value.trim(), sourceText: value.trim() });
      }
    }
    if (c.apcs) plan.skipped.apcs.push(c.department_code);

    const nullReason = (c as any).null_reasons ? Object.keys((c as any).null_reasons) : [];
    const hasNullReason = Array.isArray((c as any).null_fields) ? (c as any).null_fields.length > 0 : false;
    const noStage2 = (stage2Count.get(id) ?? 0) === 0;
    if (hasNullReason || noStage2) {
      const reason = noStage2 ? "secondStageItems" : nullReason.join(",") || "nullFields";
      plan.quality.push({ id, code: c.department_code, reason });
    }
  }

  console.log(JSON.stringify({
    review: plan.review.length,
    techGroups: plan.techGroups.length,
    techItems: plan.techGroups.reduce((n, g) => n + g.items.length, 0),
    special: plan.special.reduce((acc, s) => { acc[s.kind] = (acc[s.kind] ?? 0) + 1; return acc; }, {} as Record<string, number>),
    qualityDemotions: plan.quality.length,
    skipped: { noAdmission: plan.skipped.noAdmission.length, apcs: plan.skipped.apcs.length, techEmpty: plan.skipped.techEmpty, reviewEmpty: plan.skipped.reviewEmpty },
  }, null, 2));

  if (!APPLY) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(path.join(OUT_DIR, "116-children-dryrun.json"), JSON.stringify({
      generatedAt: new Date().toISOString(),
      counts: { review: plan.review.length, techGroups: plan.techGroups.length, special: plan.special.length, quality: plan.quality.length },
      skipped: plan.skipped,
      sampleReview: plan.review.slice(0, 3),
      sampleTech: plan.techGroups.slice(0, 3),
      qualitySample: plan.quality.slice(0, 10),
    }, null, 2));
    console.log("dry-run complete (no writes); see data/research/p13-completion/116-children-dryrun.json");
    await client.end();
    return;
  }

  const CHUNK = 250;
  let demoted = 0;
  try {
    await client.query("BEGIN");
    // Bulk INSERT with multi-row VALUES (Neon round-trips dominate otherwise).
    for (let i = 0; i < plan.review.length; i += CHUNK) {
      const chunk = plan.review.slice(i, i + CHUNK);
      const values = chunk.map((_, j) => `($${j * 2 + 1},1,$${j * 2 + 2})`).join(",");
      const params = chunk.flatMap((r) => [r.id, r.text]);
      await client.query(`INSERT INTO review_requirements (admission_id, position, source_text) VALUES ${values}`, params);
    }
    for (let i = 0; i < plan.techGroups.length; i += CHUNK) {
      const chunk = plan.techGroups.slice(i, i + CHUNK);
      const values = chunk.map((_, j) => `($${j * 4 + 1},$${j * 4 + 2},$${j * 4 + 3},$${j * 4 + 4})`).join(",");
      const params = chunk.flatMap((g) => [g.id, g.weight, g.status, g.sourceText]);
      const res = await client.query(
        `INSERT INTO tech_screening_groups (admission_id, weight, weight_status, source_text) VALUES ${values}
         RETURNING id, admission_id`,
        params,
      );
      const groupIdByAdm = new Map<string, string>(res.rows.map((r: any) => [r.admission_id, r.id]));
      const itemRows: any[] = [];
      for (const g of chunk) {
        const gid = groupIdByAdm.get(g.id);
        if (!gid) continue;
        let pos = 1;
        for (const it of g.items) {
          if (!it.name) continue;
          itemRows.push([gid, g.id, pos++, it.name, it.requirement, num(it.multiplier), it.scoreMethod,
            `${it.name}|${it.requirement ?? ""}|${it.multiplier ?? ""}|${it.scoreMethod ?? ""}`]);
        }
      }
      for (let k = 0; k < itemRows.length; k += 100) {
        const items = itemRows.slice(k, k + 100);
        const iv = items.map((_, j) => `(${items[j].map((_: any, c: number) => `$${j * 8 + c + 1}`).join(",")})`).join(",");
        await client.query(
          `INSERT INTO tech_screening_items (group_id, admission_id, position, name, requirement, multiplier, score_method, source_text) VALUES ${iv}`,
          items.flat(),
        );
      }
    }
    for (let i = 0; i < plan.special.length; i += CHUNK) {
      const chunk = plan.special.slice(i, i + CHUNK);
      const values = chunk.map((_, j) => `($${j * 4 + 1},$${j * 4 + 2},$${j * 4 + 3},$${j * 4 + 4})`).join(",");
      const params = chunk.flatMap((s) => [s.id, s.kind, s.value, s.sourceText]);
      await client.query(`INSERT INTO special_requirements (admission_id, kind, value, source_text) VALUES ${values}`, params);
    }
    if (plan.quality.length > 0) {
      const res = await client.query(
        `UPDATE department_admissions da
         SET quality_status = CASE WHEN da.quality_status = 'READY' THEN 'PARTIAL' ELSE COALESCE(da.quality_status,'PARTIAL') END,
             null_reason = CASE WHEN da.null_reason IS NULL THEN q.reason
                                WHEN da.null_reason LIKE '%'||q.reason||'%' THEN da.null_reason
                                ELSE da.null_reason || ',' || q.reason END,
             updated_at = now()
         FROM (SELECT unnest($1::uuid[]) AS id, unnest($2::text[]) AS reason) q
         WHERE da.id = q.id`,
        [plan.quality.map((r) => r.id), plan.quality.map((r) => r.reason)],
      );
      demoted = res.rowCount ?? 0;
    }
    await client.query("COMMIT");
    console.log(`applied: review=${plan.review.length} techGroups=${plan.techGroups.length} special=${plan.special.length} qualityDemoted=${demoted}`);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
  await client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
