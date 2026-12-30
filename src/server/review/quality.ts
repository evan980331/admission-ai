/**
 * Recomputable report/dept/field quality summary (research-only, read-only
 * on sources; writes nothing). All counts are derived from actual files at
 * request time: manifest, p5g A-outputs, coverage.json, review records,
 * audit CSV. Never invents a universe total; never counts non-empty OCR
 * as correct; never reads missing OCR as "officially nonexistent".
 */
import fs from "node:fs";
import path from "node:path";
import { listReports, loadReport, loadRecords, buildQueue } from "./store";
import { loadAuditMap } from "./audit";

export interface DeptQuality {
  report: string;
  code: string;
  occ: number;
  name: string | null;
  nameOrigin: string | null;
  identityReliable: "reliable" | "ocr-derived-unconfirmed" | "unresolved" | "unknown";
  hasImage: boolean;
  hasOcrCandidate: boolean;
  hasCredibleCoords: boolean;
  pendingGaps: string[];
  mappingIssue: string | null;
  reviewStatus: string;
}

export interface ReportQuality {
  key: string;
  year: string;
  school: string;
  imagePresent: boolean;
  ocrPresent: boolean;
  provenanceComplete: boolean;
  reviewConnected: boolean;
  knownLimits: string[];
  reviewReady: boolean;
  reviewReadyReason: string;
  deptTotal: number | null;
  loadedDepts: number;
  loadedRows: number;
  uncoveredCodes: string[];
  note: string;
}

export interface FieldQuality {
  report: string;
  code: string;
  occ: number;
  field: string;
  ocrRaw: string | null;
  reviewStatus: string | null;
  auditRules: string[];
  sourceVerification: "未驗證";
  coordsAvailable: boolean;
  hasHistory: boolean;
  openConcern: string | null;
}

function loadCoverage(): {
  reports: Record<string, { uncovered_manifest_codes?: string[] }>;
  universe_total?: unknown;
} {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "data", "research", "p5-n1.9", "coverage.json"), "utf8"),
    );
  } catch {
    return { reports: {} };
  }
}

function manifestNameOrigin(school: string, code: string): { name: string | null; origin: string | null } {
  try {
    const m = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "data", "research", "acquisition", "reports.json"), "utf8"),
    ) as { rows: { school: string; code: string; name: string | null; nameOrigin: string }[] };
    const r = m.rows.find((x) => x.school === school && x.code === code);
    return { name: r?.name ?? null, origin: (r?.nameOrigin ?? null) as string | null };
  } catch {
    return { name: null, origin: null };
  }
}

const KNOWN_LIMITS: Record<string, string[]> = {
  "114-001": [
    "頂部 5 列（001012–001052）無 A-output（見 gaps.md；缺漏≠不存在）",
    "001402 quota 爭議（OCR 25 vs GT 29，未仲裁）",
    "非 GT 34 碼無真值；cell 級可信座標 0",
  ],
  "114-002": [
    "主表體 45 碼無 A-output（僅 6 碼 11 列 defaults；borderless 碎裂已排除不用）",
    "校系名全 unresolved（manifest nameOrigin）",
    "cell 級可信座標 0",
  ],
  "114-008": [
    "尾欄脫落 14 格＋誤讀 6 格（zoom 已裁定，待引擎修正另案）",
    "其餘 null 格多數未裁定；cell 級可信座標 0（僅列 strip 區）",
  ],
};

export function reportQuality(): { reports: ReportQuality[]; universeTotal: "unknown" } {
  const reps = listReports();
  const cov = loadCoverage();
  return {
    universeTotal: "unknown",
    reports: reps.map((r) => {
      const uncovered =
        cov.reports[r.school]?.uncovered_manifest_codes ?? [];
      const loadedRows = buildQueue(r.key).length;
      const reviewReady = r.loaded > 0;
      return {
        key: r.key,
        year: r.year,
        school: r.school,
        imagePresent: Boolean(r.imageSha),
        ocrPresent: Boolean(r.ocr),
        provenanceComplete: r.provenanceComplete,
        reviewConnected: true,
        knownLimits: KNOWN_LIMITS[r.key] ?? ["尚無已知限制紀錄（未知≠無限制）"],
        reviewReady,
        reviewReadyReason: reviewReady
          ? `有 ${r.loaded} 系 A-output 可供人工對圖審查`
          : `無可用 A-output（${r.missingReason ?? "原因見 missingReason"}）；不可開始人工審查`,
        deptTotal: r.deptTotal,
        loadedDepts: r.loaded,
        loadedRows,
        uncoveredCodes: uncovered,
        note: "目標報表總數未知（無 collegeList，政策 blocked）；此處不報整體覆蓋率。缺 OCR 者計為未覆蓋，不得解讀為官方不存在該校系。",
      };
    }),
  };
}

export function deptQuality(report: string): DeptQuality[] {
  const school = report.split("-")[1] ?? "";
  const audit = loadAuditMap();
  const records = loadRecords();
  const queue = buildQueue(report);
  const statusOf = (code: string, occ: number) =>
    queue.find((q) => q.code === code && q.occ === occ)?.status ?? "pending";
  return loadReport(report).map((d) => {
    const { name, origin } = manifestNameOrigin(school, d.code);
    const identityReliable =
      origin === "gt-human-transcribed" ? "reliable"
      : origin === "ocr-derived-unconfirmed" ? "ocr-derived-unconfirmed"
      : origin === "unresolved" ? "unresolved" : "unknown";
    const gaps: string[] = [];
    // pending gaps: tail-null flags on this row still without review record
    d.row.forEach((_, i) => {
      const f = audit.get(`${report}:${d.code}:col${i}`);
      const rec = records[`${report}:${d.code}#${d.occ}:${i}`];
      if (f && f.rules.length > 0 && !rec) gaps.push(`col${i}：${f.rules.join("+")} 待人工`);
    });
    return {
      report,
      code: d.code,
      occ: d.occ,
      name: d.row[2] !== null && d.row[2] !== undefined ? String(d.row[2]) : name,
      nameOrigin: origin,
      identityReliable: identityReliable as DeptQuality["identityReliable"],
      hasImage: true,
      hasOcrCandidate: true,
      hasCredibleCoords: false,
      pendingGaps: gaps,
      mappingIssue: identityReliable === "unresolved" || identityReliable === "unknown"
        ? "校系對應未解決：manifest 名稱缺或未確認（未解決≠不存在）"
        : null,
      reviewStatus: statusOf(d.code, d.occ),
    };
  });
}

export function fieldQuality(report: string, code: string, occ = 0): FieldQuality[] {
  const entry = loadReport(report).find((d) => d.code === code && d.occ === occ);
  if (!entry) return [];
  const audit = loadAuditMap();
  const records = loadRecords();
  return entry.row.map((v, i) => {
    const key = `${report}:${code}#${occ}:${i}`;
    const rec = records[key] ?? records[`${report}:${code}:${i}`] ?? null;
    const rules = audit.get(`${report}:${code}:col${i}`)?.rules ?? [];
    const status = rec?.status ?? null;
    const openConcern =
      rules.length > 0 && !rec ? `審計旗未處理：${rules.join("+")}`
      : status === "undetermined" || status === "needs_second_review" ? `審查狀態未結案：${status}`
      : null;
    return {
      report, code, occ,
      field: `col${i}`,
      ocrRaw: v ?? null,
      reviewStatus: status,
      auditRules: rules,
      sourceVerification: "未驗證",
      coordsAvailable: false,
      hasHistory: (rec?.history.length ?? 0) > 0,
      openConcern,
    };
  });
}
