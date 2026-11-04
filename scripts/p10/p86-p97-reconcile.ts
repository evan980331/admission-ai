/**
 * P11.0 — reconcile the two historical OCR datasets (P8.6 vs P9.7) using the
 * correct identity key (academic year | school code | 6-digit department code),
 * then adjudicate school 003 against the official NCHU XLSX.
 *
 * Read-only. Writes JSON + Markdown + CSV ledger under data/research/p10-official/.
 */

import fs from "node:fs";
import path from "node:path";
import { parseNchuWorkbook, type NchuYearParse } from "../../src/data/historical/nchu-official";

const P86_FILE = path.join(
  process.cwd(),
  "data/research/p86-pipeline-v2/historical_p86-2026-11-03T14-31-29-981Z.json",
);
const P97_FILE = path.join(process.cwd(), "data/research/p97-photo-forensics/output/parsed-improved-results.json");
const P86_CSV = path.join(process.cwd(), "data/research/p86-pipeline-v2/historical_p86-2026-11-03T14-31-29-981Z.csv");
const OUT_DIR = path.join(process.cwd(), "data/research/p10-official");
const NCHU_DIR = path.join(process.cwd(), "data/raw/university/nchu");
const YEARS = [111, 112, 113, 114];

interface P86Dept {
  code: string;
  name: string | null;
  quota: number | null;
  gender: string | null;
  screeningRules: unknown;
}
interface P86Record {
  year: number;
  schoolCode: string;
  schoolName: string;
  fileName: string;
  sha256: string;
  departments: P86Dept[];
}
interface P97Result {
  admission_year: number;
  school_code: string;
  image_id: string;
  dept_code: string;
  dept_name: string | null;
  quota: number | null;
  gender: string | null;
  confidence: number | null;
  source_file: string;
  source_type: string;
}

type Verdict =
  | "agreed"
  | "quota_conflict"
  | "quota_missing_in_ocr"
  | "only_p86"
  | "only_p97";

interface LedgerRow {
  key: string;
  year: number;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  p86Present: boolean;
  p97Present: boolean;
  p86Quota: number | null;
  p97Quota: number | null;
  officialQuota: number | null;
  officialRowPresent: boolean | null;
  decision: string;
  evidence: string;
}

function key(year: number, school: string, code: string): string {
  return `${year}|${school}|${code}`;
}

function loadNchu(): Map<string, NchuYearParse> {
  const out = new Map<string, NchuYearParse>();
  for (const year of YEARS) {
    const base = path.join(NCHU_DIR, `S4-B${year}_selection_stats.xlsx`);
    const meta = JSON.parse(fs.readFileSync(`${base}.meta.json`, "utf8"));
    out.set(
      String(year),
      parseNchuWorkbook({
        academicYear: year,
        filePath: base,
        documentTitle: meta.document_title,
        sourceUrl: meta.source_url,
        retrievedAt: meta.retrieved_at,
      }),
    );
  }
  return out;
}

function main(): void {
  const p86 = JSON.parse(fs.readFileSync(P86_FILE, "utf8")) as { records: P86Record[] };
  const p97 = JSON.parse(fs.readFileSync(P97_FILE, "utf8")) as { results: P97Result[] };
  const nchu = loadNchu();

  const official = new Map<string, { quota: number | null; name: string; sheet: string; cell: string }>();
  for (const [year, parsed] of nchu) {
    for (const r of parsed.records) {
      if (!r.departmentCode) continue;
      official.set(key(Number(year), "003", r.departmentCode), {
        quota: r.quota,
        name: r.departmentName,
        sheet: r.evidence.quota?.sheet ?? "",
        cell: r.evidence.quota?.cell ?? "",
      });
    }
  }

  const A = new Map<string, { rec: P86Record; dept: P86Dept }>();
  for (const rec of p86.records) {
    for (const dept of rec.departments) A.set(key(rec.year, rec.schoolCode, dept.code), { rec, dept });
  }
  const B = new Map<string, P97Result>();
  for (const r of p97.results) B.set(key(r.admission_year, r.school_code, r.dept_code), r);

  const allKeys = new Set<string>([...A.keys(), ...B.keys()]);
  const ledger: LedgerRow[] = [];

  for (const k of [...allKeys].sort()) {
    const [yearStr, schoolCode, departmentCode] = k.split("|");
    const year = Number(yearStr);
    const a = A.get(k);
    const b = B.get(k);
    const off = official.get(k);
    const inOfficialScope = schoolCode === "003";

    let decision: string;
    let verdict: Verdict;
    if (a && b) {
      if (a.dept.quota != null && b.quota != null) {
        if (a.dept.quota === b.quota) {
          verdict = "agreed";
          decision = "兩份 OCR 一致；仍非官方確認";
        } else {
          verdict = "quota_conflict";
          if (off && off.quota != null) {
            const aOk = a.dept.quota === off.quota;
            const bOk = b.quota === off.quota;
            decision = `官方 XLSX 名額=${off.quota}（${off.sheet}!${off.cell}）；P8.6 ${aOk ? "正確" : "錯誤"}、P9.7 ${bOk ? "正確" : "錯誤"}`;
          } else {
            decision = "OCR 互相衝突，且該校系無可合法取得之官方來源可裁決";
          }
        }
      } else {
        verdict = "quota_missing_in_ocr";
        decision = "共有列但至少一方名額缺漏（OCR 未辨識），不補值";
      }
    } else if (a && !b) {
      verdict = "only_p86";
      decision = inOfficialScope && off == null
        ? "僅 P8.6 有；官方 111–114 XLSX 無此校系 → OCR 偽列"
        : "僅 P8.6 有；P9.7 未提取（OCR 漏列）";
    } else {
      verdict = "only_p97";
      decision = inOfficialScope && off == null
        ? "僅 P9.7 有；官方 111–114 XLSX 無此校系 → OCR 偽列"
        : "僅 P9.7 有；P8.6 未提取（OCR 漏列）";
    }

    const officialRowPresent = inOfficialScope ? off != null : null;
    if (inOfficialScope) {
      if (!off) {
        decision += "；官方文件查無此校系代碼（不納入正式資料）";
      } else if (off.quota != null && a?.dept.quota != null && a.dept.quota === off.quota && b?.quota === off.quota) {
        decision += "；三方一致";
      }
    }

    ledger.push({
      key: k,
      year,
      schoolCode,
      departmentCode,
      departmentName: a?.dept.name ?? b?.dept_name ?? null,
      p86Present: Boolean(a),
      p97Present: Boolean(b),
      p86Quota: a?.dept.quota ?? null,
      p97Quota: b?.quota ?? null,
      officialQuota: off?.quota ?? null,
      officialRowPresent,
      decision: `${verdict}: ${decision}`,
      evidence: off ? `${off.sheet}!${off.cell}` : "",
    });
  }

  const common = ledger.filter((r) => r.p86Present && r.p97Present);
  const bothQuota = common.filter((r) => r.p86Quota != null && r.p97Quota != null);
  const conflicts = bothQuota.filter((r) => r.p86Quota !== r.p97Quota);
  const only86 = ledger.filter((r) => r.p86Present && !r.p97Present);
  const only97 = ledger.filter((r) => !r.p86Present && r.p97Present);
  const agreed = bothQuota.filter((r) => r.p86Quota === r.p97Quota);

  const s003 = ledger.filter((r) => r.schoolCode === "003");
  const s003Official = s003.filter((r) => r.officialRowPresent);

  const stats = {
    generatedAt: new Date().toISOString(),
    p86Total: A.size,
    p97Total: B.size,
    common: common.length,
    onlyP86: only86.length,
    onlyP97: only97.length,
    netDifference: only86.length - only97.length,
    bothQuotaPresent: bothQuota.length,
    quotaAgreed: agreed.length,
    quotaConflicts: conflicts.length,
    school003Rows: s003.length,
    school003OfficialRows: s003Official.length,
    school003OcrOnlyRows: s003.filter((r) => r.officialRowPresent === false).length,
    byYear: YEARS.map((y) => {
      const rows = ledger.filter((r) => r.year === y);
      const c = rows.filter((r) => r.p86Present && r.p97Present);
      const bq = c.filter((r) => r.p86Quota != null && r.p97Quota != null);
      return {
        year: y,
        union: rows.length,
        common: c.length,
        onlyP86: rows.filter((r) => r.p86Present && !r.p97Present).length,
        onlyP97: rows.filter((r) => !r.p86Present && r.p97Present).length,
        quotaConflicts: bq.filter((r) => r.p86Quota !== r.p97Quota).length,
      };
    }),
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(OUT_DIR, "reconciliation.json"),
    JSON.stringify({ stats, ledger }, null, 2) + "\n",
  );

  const header = [
    "key",
    "year",
    "school_code",
    "department_code",
    "department_name",
    "p86_present",
    "p97_present",
    "p86_quota",
    "p97_quota",
    "official_quota",
    "decision",
    "evidence_cell",
  ];
  const csv = [header.join(",")]
    .concat(
      ledger.map((r) =>
        [
          r.key,
          r.year,
          r.schoolCode,
          r.departmentCode,
          JSON.stringify(r.departmentName ?? ""),
          r.p86Present,
          r.p97Present,
          r.p86Quota ?? "",
          r.p97Quota ?? "",
          r.officialQuota ?? "",
          JSON.stringify(r.decision),
          JSON.stringify(r.evidence),
        ].join(","),
      ),
    )
    .join("\n");
  fs.writeFileSync(path.join(OUT_DIR, "reconciliation-ledger.csv"), csv + "\n");

  console.log("P8.6 total departments:", stats.p86Total);
  console.log("P9.7 total departments:", stats.p97Total);
  console.log("common:", stats.common, "| only P8.6:", stats.onlyP86, "| only P9.7:", stats.onlyP97);
  console.log("net difference:", stats.netDifference);
  console.log("both quotas present:", stats.bothQuotaPresent, "| agreed:", stats.quotaAgreed, "| conflicts:", stats.quotaConflicts);
  console.log("school 003 rows in union:", stats.school003Rows, "| in official XLSX:", stats.school003OfficialRows, "| OCR-only:", stats.school003OcrOnlyRows);
  console.log("per year:", JSON.stringify(stats.byYear));
  console.log("ledger rows:", ledger.length);
  console.log("artifacts:", path.relative(process.cwd(), OUT_DIR));
}

main();
