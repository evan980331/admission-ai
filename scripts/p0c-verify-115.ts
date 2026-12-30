/**
 * P0-C/D offline row-by-row verifier (READ-ONLY, re-runnable).
 * Re-parses every local 115 detail htm and compares key fields against the
 * formal DB (single read-only transaction). Prints a classified diff list.
 * Writes NOTHING to the database. Needs DATABASE_URL in the environment.
 * Usage: npx tsx scripts/p0c-verify-115.ts [--limit N]
 */
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";
import { parseDetailHtml } from "../src/data/importers/official/application115/detail/parser";

dotenv.config({ path: ".env.local" });
dotenv.config();

const ROOT = process.cwd();
type Cat = "match" | "explainable" | "parse-mismatch" | "source-empty" | "needs-review";
interface Diff { dept: string; field: string; cat: Exclude<Cat, "match">; parsed: unknown; stored: unknown; note: string; }

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const norm = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const t = String(v).trim();
  return t === "" ? null : t;
};

async function main(): Promise<void> {
  const limit = Number(arg("--limit") ?? "0");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = new pg.Client({ connectionString: url, statement_timeout: 60000 });
  await client.connect();
  const db = {
    adm: new Map<string, { quota: number | null }>(),
    subj: new Map<string, { subject: string; requirement: string | null; multiplier: string | null }[]>(),
    seq: new Map<string, { kind: string; description: string }[]>(),
    gender: new Map<string, string | null>(),
    stage2: new Map<string, { name: string; requirement: string | null; weight: string | null }[]>(),
  };
  try {
    await client.query("BEGIN READ ONLY");
    const adm = await client.query(
      `SELECT d.department_code AS code, a.quota FROM department_admissions a
       JOIN departments d ON d.id=a.department_id WHERE a.year=115`);
    for (const r of adm.rows) db.adm.set(r.code as string, { quota: r.quota as number | null });
    const subj = await client.query(
      `SELECT d.department_code AS code, x.subject, x.requirement, x.multiplier FROM screening_subject_rules x
       JOIN department_admissions a ON a.id=x.admission_id JOIN departments d ON d.id=a.department_id
       WHERE a.year=115 ORDER BY d.department_code`);
    for (const r of subj.rows) {
      const arr = db.subj.get(r.code as string) ?? [];
      arr.push({ subject: r.subject as string, requirement: r.requirement as string | null, multiplier: r.multiplier === null ? null : String(r.multiplier) });
      db.subj.set(r.code as string, arr);
    }
    const seq = await client.query(
      `SELECT d.department_code AS code, q.kind, q.description FROM screening_sequences q
       JOIN department_admissions a ON a.id=q.admission_id JOIN departments d ON d.id=a.department_id
       WHERE a.year=115`);
    for (const r of seq.rows) {
      const arr = db.seq.get(r.code as string) ?? [];
      arr.push({ kind: r.kind as string, description: r.description as string });
      db.seq.set(r.code as string, arr);
    }
    const gen = await client.query(
      `SELECT d.department_code AS code, sp.value FROM special_requirements sp
       JOIN department_admissions a ON a.id=sp.admission_id JOIN departments d ON d.id=a.department_id
       WHERE a.year=115 AND sp.kind='gender_restriction'`);
    for (const r of gen.rows) db.gender.set(r.code as string, r.value as string | null);
    const s2 = await client.query(
      `SELECT d.department_code AS code, x.name, x.requirement, x.weight FROM second_stage_items x
       JOIN department_admissions a ON a.id=x.admission_id JOIN departments d ON d.id=a.department_id
       WHERE a.year=115`);
    for (const r of s2.rows) {
      const arr = db.stage2.get(r.code as string) ?? [];
      arr.push({ name: r.name as string, requirement: r.requirement as string | null, weight: r.weight as string | null });
      db.stage2.set(r.code as string, arr);
    }
    await client.query("ROLLBACK");
  } finally {
    await client.end();
  }

  const dir = path.join(ROOT, "data", "raw", "official", "115", "application", "departments");
  let files = fs.readdirSync(dir).filter((f) => f.endsWith(".htm")).sort();
  if (limit > 0) files = files.slice(0, limit);
  const diffs: Diff[] = [];
  let parsed = 0, matched = 0, failed = 0;
  for (const f of files) {
    const code = f.replace("115_", "").replace(".htm", "");
    let rec: ReturnType<typeof parseDetailHtml>["record"];
    try {
      const r = parseDetailHtml(fs.readFileSync(path.join(dir, f), "utf8"), { sourceUrl: "local:" + f, dataVersion: "verify" });
      rec = r.record;
      if (!rec) { failed++; continue; }
    } catch {
      failed++;
      diffs.push({ dept: code, field: "parse", cat: "needs-review", parsed: "exception", stored: null, note: "parser threw" });
      continue;
    }
    parsed++;
    let ok = true;
    const put = (field: string, cat: Diff["cat"], p: unknown, s: unknown, note: string) => { ok = false; diffs.push({ dept: code, field, cat, parsed: p, stored: s, note }); };
    const stored = db.adm.get(code);
    if (!stored) {
      put("row", "source-empty", code, null, "no DB admission row for parsed file");
      continue;
    }
    if ((stored.quota ?? null) !== (rec.quota ?? null)) put("quota", "parse-mismatch", rec.quota, stored.quota, "quota differs");
    const dbSubj = db.subj.get(code) ?? [];
    const dbByName = new Map(dbSubj.map((d) => [d.subject, d]));
    if (rec.subjectRequirements.length !== dbSubj.length) {
      put("subjects.count", "parse-mismatch", rec.subjectRequirements.length, dbSubj.length, "subject row count differs");
    }
    for (const s of rec.subjectRequirements) {
      const d = dbByName.get(s.subject);
      if (!d) {
        put(`subjects[${s.subject}]`, "parse-mismatch", s, null, "subject missing in DB");
      } else if (norm(s.requirement) !== norm(d.requirement) || (s.multiplier === null ? null : String(s.multiplier)) !== d.multiplier) {
        put(`subjects[${s.subject}]`, "parse-mismatch", s, d, "subject cell differs");
      }
    }
    const seqText = [...rec.overQuotaRules.map((d) => `over_quota:${d}`), ...rec.tieBreakingRules.map((d) => `tie_break:${d}`)].sort().join("|");
    const dbSeq = [...(db.seq.get(code) ?? [])].map((s) => `${s.kind}:${s.description}`).sort().join("|");
    if (seqText !== dbSeq) put("sequences", "parse-mismatch", seqText.slice(0, 120), dbSeq.slice(0, 120), "sequence text differs");
    if (norm(rec.genderRequirement) !== norm(db.gender.get(code) ?? null)) put("gender", "parse-mismatch", rec.genderRequirement, db.gender.get(code) ?? null, "gender differs");
    const s2p = rec.secondStageItems.map((s) => `${s.name}|${s.requirement ?? ""}|${s.weight ?? ""}`).sort().join(";");
    const s2d = [...(db.stage2.get(code) ?? [])].map((s) => `${s.name}|${s.requirement ?? ""}|${s.weight ?? ""}`).sort().join(";");
    if (s2p !== s2d) put("stage2", "parse-mismatch", s2p.slice(0, 120), s2d.slice(0, 120), "stage2 differs");
    if (ok) matched++;
  }
  const byCat: Record<string, number> = {};
  for (const d of diffs) byCat[d.cat] = (byCat[d.cat] ?? 0) + 1;
  console.log(JSON.stringify({ files: files.length, parsed, matched, failed, byCat, diffs: diffs.slice(0, 60), truncated: diffs.length > 60 }, null, 1));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p0c-verify-115.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
