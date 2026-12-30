/**
 * P5.3 gap inventory builder (research_only, OFFLINE, no network, no DB).
 * Reads only committed/local evidence and emits a per-(year,school) ledger
 * with SEVEN INDEPENDENT states. States are never merged: link existence,
 * download, hash consistency and content verification stay separate fields.
 * Usage: npx tsx scripts/p5r-gap-inventory.ts [--out data/research/p5r/gap-inventory-111-115.json]
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (p: string): unknown | null => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8")) as unknown;
  } catch {
    return null;
  }
};

type State = "yes" | "no" | "partial" | "asserted-unverified" | "unknown" | "na";

interface GapRow {
  year: number;
  school: string;
  states: {
    link_exists: State;
    page_read: State;
    image_acquired: State;
    sha_consistent: State;
    origin_verified: State;
    content_reviewed: State;
    parsed_validated: State;
  };
  note: string;
  next_action: string;
}

const BER = "manual single-page capture per cac-manual-capture-runbook.md (authorization first; no bulk, no invented URLs)";

function shaOf(p: string): string | null {
  try {
    return crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, p))).digest("hex");
  } catch {
    return null;
  }
}

function main(): void {
  const outArg = process.argv.indexOf("--out");
  const out = outArg >= 0 ? process.argv[outArg + 1]! : "data/research/p5r/gap-inventory-111-115.json";
  const universe = read("data/raw/official/115/application/universe/school-index.json") as {
    schools: { schoolCode: string }[];
  } | null;
  const schools = (universe?.schools ?? []).map((s) => s.schoolCode);
  if (schools.length === 0) throw new Error("school universe unavailable; refusing invented school list");
  const inv = read("data/research/p5r/source-inventory-v2.json") as {
    knownReports: { schoolCode: string; year: number; sha256: string; note: string }[];
  } | null;
  const known114 = new Map((inv?.knownReports ?? []).map((r) => [r.schoolCode, r]));

  const rows: GapRow[] = [];
  for (const year of [111, 112, 113, 114, 115]) {
    for (const school of schools) {
      if (year === 114 && known114.has(school)) {
        const k = known114.get(school)!;
        const local = `data/raw/official/114/apply-sieve/report/114_${school}.png`;
        const recomputed = shaOf(local);
        rows.push({
          year, school,
          states: {
            link_exists: "yes", page_read: "yes", image_acquired: "yes",
            sha_consistent: recomputed !== null && recomputed === k.sha256 ? "yes" : "no",
            origin_verified: "no", content_reviewed: "partial", parsed_validated: "partial",
          },
          note: `acquired 2026-10-11 via browser-cdp-canvas-readback; bytes differ from server file by construction; parse/content: ${k.note}`,
          next_action: "human review of remaining rows in P5.0 workbench; no refetch needed",
        });
        continue;
      }
      if (year === 114) {
        rows.push({
          year, school,
          states: { link_exists: "unknown", page_read: "unknown", image_acquired: "no", sha_consistent: "na", origin_verified: "no", content_reviewed: "no", parsed_validated: "no" },
          note: "unsurveyed; URL patterns for unverified schools must not be invented",
          next_action: BER,
        });
        continue;
      }
      if (year >= 111 && year <= 113) {
        rows.push({
          year, school,
          states: {
            link_exists: school === "008" ? "asserted-unverified" : "unknown",
            page_read: "unknown", image_acquired: "no", sha_consistent: "na",
            origin_verified: "no", content_reviewed: "no", parsed_validated: "no",
          },
          note: school === "008"
            ? "history page asserted via FingerTips collegeList ref + UTW 008012 outbound hrefs (103-114); raw pict unverified; structured data third_party TSV only (asserted, NOT downloaded)"
            : "year-level collegeList assertion only; per-school link unverified; structured data third_party TSV only",
          next_action: school === "008" ? `priority manual capture candidate (frozen GT exists); ${BER}` : BER,
        });
        continue;
      }
      rows.push({
        year, school,
        states: { link_exists: "unknown", page_read: "unknown", image_acquired: "no", sha_consistent: "na", origin_verified: "no", content_reviewed: "no", parsed_validated: "no" },
        note: "115 sieve-standard per-school pages unverified (current-year CacLink index found, different path; his_report path for 115 unconfirmed). 115 application detail htms (2206, separate pipeline) are NOT sieve reports.",
        next_action: "confirm whether a 115 his_report path exists before any capture planning; no fetching",
      });
    }
  }
  const summary: Record<string, Record<string, number>> = {};
  for (const r of rows) {
    const s = (summary[r.year] ??= {});
    for (const [k, v] of Object.entries(r.states)) s[`${k}=${v}`] = (s[`${k}=${v}`] ?? 0) + 1;
  }
  const payload = { research_only: true, generatedAt: new Date().toISOString(), generator: "scripts/p5r-gap-inventory.ts", years: [111, 112, 113, 114, 115], schools: schools.length, rows, summary };
  fs.mkdirSync(path.dirname(path.join(ROOT, out)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, out), JSON.stringify(payload, null, 1) + "\n");
  console.log(JSON.stringify({ out, rows: rows.length, summary }, null, 1));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-gap-inventory.ts") ?? false;
if (isMain) {
  try {
    main();
  } catch (e) {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  }
}
