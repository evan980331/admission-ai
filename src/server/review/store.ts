/**
 * Review store (P5-N1.7 extended: multi-report via manifest, research-only).
 * File-backed, append-only history. Reads existing research outputs; writes
 * ONLY under the review store dir. Never touches formal DB (no database
 * client imports in this module). 008 behavior preserved (legacy bare keys
 * map to report "114-008").
 */
import fs from "node:fs";
import path from "node:path";

export type ReviewStatus = "confirmed" | "corrected" | "undetermined" | "needs_second_review";
export type Action = "confirm" | "correct" | "undetermined" | "second_review";

export interface HistoryEntry {
  ts: string;
  action: Action;
  from: string | null;
  to: string | null;
  reason: string;
}

export interface ReviewRecord {
  year: string;
  school: string;
  report: string;
  code: string;
  field: string;
  fieldLabel: string;
  ocrRaw: string | null;
  ocrEngine: string;
  sourceFile: string;
  sourceSha: string;
  coords: { x0: number; y0: number; x1: number; y1: number; source: string } | null;
  status: ReviewStatus | null;
  history: HistoryEntry[];
}

export interface QueueItem {
  key: string;
  report: string;
  school: string;
  code: string;
  occ: number;
  name: string;
  fieldCount: number;
  /** Fields with a confirmed/corrected record (undetermined/needs_second_review/pending do NOT count). */
  doneFields: number;
  status: ReviewStatus | "pending";
  table: number;
}

export interface ReportInfo {
  key: string;
  year: string;
  school: string;
  image: string | null;
  imageSha: string | null;
  capture: string | null;
  originVerified: boolean;
  ocr: string | null;
  ocrEngine: string | null;
  deptTotal: number;
  loaded: number;
  provenanceComplete: boolean;
  missingReason: string | null;
  review: string;
}

const researchRoot = () => process.env.REVIEW_RESEARCH_ROOT ?? path.join(process.cwd(), "data", "research");
const storeDir = () => process.env.REVIEW_STORE_DIR ?? path.join(process.cwd(), "data", "research", "review", "v1");
const storeFile = () => path.join(storeDir(), "records.json");

const ENGINE = "img2table2.0.0+PaddleOCR3.7.0-ch-defaults";
const LEGACY_REPORT = "114-008";

interface TableJson { columns: unknown[]; index: unknown[]; data: (string | null)[][] }

function loadJson(p: string): unknown {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function isCode(v: unknown): v is string {
  return typeof v === "string" && /^\d{6}$/.test(v);
}

/** Header labels from leading non-code rows (never invented). */
export function headerLabels(data: (string | null)[][]): string[] {
  const hdr: (string | null)[][] = [];
  for (const r of data) {
    if (isCode(r[0])) break;
    hdr.push(r);
  }
  const n = Math.max(...data.map((r) => r.length));
  const labels: string[] = [];
  for (let i = 0; i < n; i++) {
    const parts = hdr.map((h) => h[i]).filter((v) => v !== null && v !== undefined && String(v) !== "");
    labels.push(parts.length ? parts.map(String).join("/") : `col${i}`);
  }
  return labels;
}

interface ManifestDept {
  year: string; school: string; code: string;
}

function manifestRows(): ManifestDept[] {
  try {
    const m = loadJson(path.join(researchRoot(), "acquisition", "reports.json")) as {
      rows: { year: string; school: string; code: string }[];
    };
    return m.rows;
  } catch {
    return [];
  }
}

function manifestReports(): Record<string, { year: string; school: string; image: string | null; imageSha: string | null; capture: string | null; originVerified: boolean; ocr: string | null; review: string }> {
  try {
    const m = loadJson(path.join(researchRoot(), "acquisition", "reports.json")) as {
      reports: Record<string, { year: string; school: string; image: string | null; imageSha: string | null; capture: string | null; originVerified: boolean; ocr: string | null; review: string }>;
    };
    return m.reports;
  } catch {
    return {};
  }
}

function p5eRegions(reportKey: string): Record<string, { x0: number; y0: number; x1: number; y1: number }> {
  try {
    const school = reportKey.split("-")[1] ?? "";
    const pack = loadJson(path.join(researchRoot(), "p5e", `review-${school}.candidates.json`)) as {
      candidates: { department_code_candidate: string; region_hint: { x0: number; x1: number; y0: number; y1: number } }[];
    };
    const out: Record<string, { x0: number; y0: number; x1: number; y1: number }> = {};
    for (const c of pack.candidates) {
      out[c.department_code_candidate] = {
        x0: c.region_hint.x0, y0: c.region_hint.y0, x1: c.region_hint.x1, y1: c.region_hint.y1,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export interface DeptEntry {
  report: string;
  school: string;
  code: string;
  /** 0-based occurrence among same-code rows (same-code multi-rows stay separate). */
  occ: number;
  table: number;
  labels: string[];
  row: (string | null)[];
  sourceFile: string;
}

/** Load one report's defaults tables (borderless fragments excluded with reason). */
export function loadReport(reportKey: string): DeptEntry[] {
  const [year, school] = reportKey.split("-");
  void year;
  const out: DeptEntry[] = [];
  const seen: Record<string, number> = {};
  const base = path.join(researchRoot(), "p5g", `a-${school}`);
  if (!fs.existsSync(base)) return out;
  for (let t = 0; ; t++) {
    const f = path.join(base, `a-table${t}.json`);
    if (!fs.existsSync(f)) break;
    const j = loadJson(f) as TableJson;
    const labels = headerLabels(j.data);
    const rel = `data/research/p5g/a-${school}/a-table${t}.json`;
    for (const r of j.data) {
      if (!isCode(r[0])) continue;
      const occ = seen[r[0]] ?? 0;
      seen[r[0]] = occ + 1;
      out.push({ report: reportKey, school, code: r[0], occ, table: t, labels, row: r, sourceFile: rel });
    }
  }
  return out;
}

/** All reports present in the manifest (even without outputs). */
export function listReports(): ReportInfo[] {
  const reps = manifestReports();
  const rows = manifestRows();
  return Object.entries(reps).map(([school, r]) => {
    const key = `${r.year}-${school}`;
    const loaded = new Set(loadReport(key).map((d) => d.code)).size;
    const deptTotal = new Set(rows.filter((x) => x.school === school).map((x) => x.code)).size;
    const provenanceComplete = Boolean(r.imageSha && r.ocr);
    const missingReason =
      !r.imageSha ? "缺圖：manifest 無 imageSha（未取得）"
      : !r.ocr ? "缺 OCR：無對應 OCR 輸出"
      : loaded === 0 ? "缺載入：無可用 A-output 表格"
      : loaded < deptTotal ? `部分載入：${loaded}/${deptTotal}（其餘未覆蓋，非不存在）`
      : null;
    return {
      key, year: r.year, school, image: r.image, imageSha: r.imageSha,
      capture: r.capture, originVerified: r.originVerified, ocr: r.ocr,
      ocrEngine: r.ocr ? ENGINE : null, deptTotal, loaded, provenanceComplete,
      missingReason, review: r.review,
    };
  });
}

export function loadRecords(): Record<string, ReviewRecord> {
  try {
    const raw = loadJson(storeFile()) as { version: number; records: Record<string, ReviewRecord> };
    if (raw && typeof raw === "object" && raw.records && typeof raw.records === "object") return raw.records;
    return {};
  } catch {
    return {};
  }
}

function saveRecords(records: Record<string, ReviewRecord>): void {
  fs.mkdirSync(storeDir(), { recursive: true });
  const tmp = storeFile() + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, records }, null, 2));
  fs.renameSync(tmp, storeFile());
}

/** Legacy bare keys ("008012:2") belong to 114-008 occ 0. */
function recFor(records: Record<string, ReviewRecord>, report: string, code: string, occ: number, col: number): ReviewRecord | undefined {
  return records[`${report}:${code}#${occ}:${col}`]
    ?? records[`${report}:${code}:${col}`]
    ?? (report === LEGACY_REPORT && occ === 0 ? records[`${code}:${col}`] : undefined);
}

const actionStatus = (a: Action): ReviewStatus =>
  a === "confirm" ? "confirmed" : a === "correct" ? "corrected" : a === "undetermined" ? "undetermined" : "needs_second_review";

export function buildQueue(report?: string): QueueItem[] {
  const reps = listReports();
  const keys = report ? [report] : reps.map((r) => r.key);
  const records = loadRecords();
  const out: QueueItem[] = [];
  for (const key of keys) {
    const [year, school] = key.split("-");
    void year;
    for (const d of loadReport(key)) {
      const sts = d.row.map((_, i) => recFor(records, key, d.code, d.occ, i)?.status ?? null);
      const any = (s: ReviewStatus) => sts.includes(s);
      const doneFields = sts.filter((s) => s === "confirmed" || s === "corrected").length;
      const status: ReviewStatus | "pending" =
        any("needs_second_review") ? "needs_second_review"
        : any("undetermined") ? "undetermined"
        : any("corrected") ? "corrected"
        : sts.some((s) => s !== null) ? "confirmed"
        : "pending";
      out.push({
        key: `${key}:${d.code}#${d.occ}`, report: key, school, code: d.code, occ: d.occ,
        name: String(d.row[2] ?? ""), fieldCount: d.row.length, doneFields, status, table: d.table,
      });
    }
  }
  return out;
}

export function getTask(report: string, code: string, occ = 0): { entry: DeptEntry; records: Record<string, ReviewRecord>; regions: Record<string, { x0: number; y0: number; x1: number; y1: number }> } | null {
  const entry = loadReport(report).find((d) => d.code === code && d.occ === occ) ?? null;
  if (!entry) return null;
  return { entry, records: loadRecords(), regions: p5eRegions(report) };
}

export interface SubmitInput {
  report?: string;
  code: string;
  occ?: number;
  field: number;
  action: Action;
  value?: string | null;
  reason?: string;
}

/** Null-silence vs literal dash guard (P4.4-C). Raw null (img2table silence,
 * OCR unread, unsurveyed) must never become literal "--" without an explicit
 * human reason; the six states stay distinct and backward compatible (old
 * records untouched, validation applies to new submissions only). */
export function nullToDashNeedsReason(raw: string | null, value: string): boolean {
  return raw === null && value === "--";
}

/** Validate a submission. Returns error string or null. Pure (except default report load). */
export function validateSubmit(input: SubmitInput, depts?: DeptEntry[]): string | null {
  const report = input.report ?? LEGACY_REPORT;
  const occ = input.occ ?? 0;
  const list = depts ?? loadReport(report);
  const entry = list.find((d) => d.code === input.code && d.occ === occ);
  if (!entry) return `unknown task: ${report}/${input.code}#${occ}`;
  if (!Number.isInteger(input.field) || input.field < 0 || input.field >= entry.row.length) {
    return `unknown field for ${input.code}: ${String(input.field)}`;
  }
  if (!["confirm", "correct", "undetermined", "second_review"].includes(input.action)) {
    return `unknown action: ${String(input.action)}`;
  }
  if (input.action === "confirm" && input.value !== undefined && input.value !== null) {
    return "confirm takes no value (raw is right as-is)";
  }
  if (input.action === "correct") {
    if (typeof input.value !== "string") return "correct requires an explicit string value";
    if (input.value === "" && !(input.reason ?? "").trim()) {
      return "empty correction requires a reason (no auto-conversion of blank)";
    }
    const raw = entry.row[input.field] ?? null;
    if (nullToDashNeedsReason(raw, input.value) && !(input.reason ?? "").trim()) {
      return "correcting silence (null) to literal -- requires a reason (states must never merge silently)";
    }
  }
  if ((input.action === "undetermined" || input.action === "second_review") && input.value !== undefined && input.value !== null) {
    return `${input.action} takes no value`;
  }
  return null;
}

export function submit(input: SubmitInput): ReviewRecord {
  const report = input.report ?? LEGACY_REPORT;
  const occ = input.occ ?? 0;
  const err = validateSubmit({ ...input, report, occ });
  if (err) throw new Error(err);
  const entry = loadReport(report).find((d) => d.code === input.code && d.occ === occ)!;
  const records = loadRecords();
  const raw = entry.row[input.field] ?? null;
  const prev = recFor(records, report, input.code, occ, input.field);
  const from = prev && prev.history.length > 0 ? prev.history[prev.history.length - 1]!.to : raw;
  const to = input.action === "confirm" ? raw : input.action === "correct" ? (input.value as string) : raw;
  const rg = p5eRegions(report)[input.code];
  const reps = manifestReports();
  const school = report.split("-")[1] ?? "";
  const year = report.split("-")[0] ?? "";
  const rec: ReviewRecord = {
    year,
    school,
    report,
    code: input.code,
    field: `col${input.field}`,
    fieldLabel: entry.labels[input.field] ?? `col${input.field}`,
    ocrRaw: raw,
    ocrEngine: ENGINE,
    sourceFile: entry.sourceFile,
    sourceSha: (reps[school]?.imageSha ?? "") as string,
    coords: rg ? { ...rg, source: `P5-E review-${school} region_hint (row strip, approximate)` } : null,
    status: actionStatus(input.action),
    history: [
      ...(prev?.history ?? []),
      { ts: new Date().toISOString(), action: input.action, from, to, reason: (input.reason ?? "").slice(0, 500) },
    ],
  };
  records[`${report}:${input.code}#${occ}:${input.field}`] = rec;
  saveRecords(records);
  return rec;
}

export function imageEntry(report: string): { path: string; sha: string } | null {
  const reps = manifestReports();
  const school = report.split("-")[1] ?? "";
  const r = reps[school];
  if (!r?.image) return null;
  return { path: path.join(process.cwd(), r.image), sha: r.imageSha ?? "" };
}

/** Backward-compatible shims (008 default). */
export function load008(): DeptEntry[] {
  return loadReport(LEGACY_REPORT);
}
export function imagePath008(): string {
  return imageEntry(LEGACY_REPORT)?.path ?? "";
}
export function imageSha008(): string {
  return imageEntry(LEGACY_REPORT)?.sha ?? "";
}
