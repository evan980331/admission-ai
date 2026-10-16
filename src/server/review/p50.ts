/**
 * P5.0 review queue (research_only, file-backed, Neon-free).
 * Builds the work list from P5.0 evidence files (rekey proposals, closure
 * verdicts, offset scans, variant arbitration, image-task gaps) and records
 * row-level decisions in data/research/p5r/review-decisions.json —
 * separate from the field-level review store (src/server/review/store.ts).
 * Same code appearing in several queues yields ONE item with all issue refs.
 */
import fs from "node:fs";
import path from "node:path";

const researchRoot = () => process.env.REVIEW_RESEARCH_ROOT ?? path.join(process.cwd(), "data", "research");
const p5rDir = () => path.join(researchRoot(), "p5r");
const decisionsFile = () => path.join(p5rDir(), "review-decisions.json");

export type P50Action = "confirm" | "correct" | "undetermined" | "needs_evidence";

export interface P50Issue {
  kind: "rekey" | "offset" | "variant" | "unmapped" | "unverified" | "insufficient" | "verify";
  detail: string;
  source: string;
}

export interface P50Item {
  key: string;
  year: string;
  school: string;
  code: string;
  group: string | null;
  issues: P50Issue[];
  status: "pending" | P50Action;
}

export interface P50Decision {
  key: string;
  action: P50Action;
  value: string | null;
  reason: string;
  evidence: string[];
  imageSha: string | null;
  ts: string;
}

interface RekeyFile {
  proposals: { utwCode: string; utwName: string | null; utwQuota: string | null; proposal: string | null; reason: string }[];
}
interface ClosureFile {
  records: { code: string; bucket: string; basis: string[] }[];
}
interface OffsetFile {
  events: { kind: string; codes: string[]; basis: string }[];
}

function loadJson(p: string): unknown | null {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as unknown;
  } catch {
    return null;
  }
}

function manifestSha(school: string): string | null {
  const m = loadJson(path.join(process.cwd(), "data", "raw", "official", "114", "apply-sieve", "report", `114_${school}.manifest.json`)) as { sha256?: string } | null;
  return typeof m?.sha256 === "string" ? m.sha256 : null;
}

export function reportPageUrl(year: string, school: string): string {
  return `https://www.cac.edu.tw/cacportal/apply_his_report/${year}/${year}_sieve_standard/report/${school}.htm`;
}

export function utwDeptUrl(school: string, code: string): string {
  return `https://university-tw.ldkrsi.men/caac/${school}/${code}`;
}

function stripFor(year: string, school: string, code: string): string | null {
  const cands = [
    `strips-002x/${code}.png`,
    `strips-002/${code}.png`,
    `strips/${code}.png`,
  ];
  if (year === "114" && school === "002" && code === "002312") {
    return "strips-002x/_search_002312.png";
  }
  for (const c of cands) {
    if (fs.existsSync(path.join(process.cwd(), "data", "research", "p5r", c))) return c;
  }
  return null;
}

/** Report-level PNG present locally? (strips are per-code; report covers all). */
function reportImage(school: string): string | null {
  const p = `data/raw/official/114/apply-sieve/report/114_${school}.png`;
  return fs.existsSync(path.join(process.cwd(), p)) ? p : null;
}

export function buildP50Queue(): { items: P50Item[]; counts: Record<string, number> } {
  const byKey = new Map<string, P50Item>();
  const dec = loadDecisions();
  const statusOf = (key: string): P50Item["status"] => {
    const h = dec[key];
    if (!h || h.length === 0) return "pending";
    return h[h.length - 1]!.action;
  };
  const add = (year: string, school: string, code: string, group: string | null, issue: P50Issue) => {
    const key = `${year}|${school}|${code}`;
    const cur = byKey.get(key);
    if (cur) {
      if (!cur.issues.some((i) => i.kind === issue.kind && i.detail === issue.detail)) cur.issues.push(issue);
      return;
    }
    byKey.set(key, { key, year, school, code, group, issues: [issue], status: statusOf(key) });
  };

  // 1. rekey proposals (002): 33 re-key + null-proposal (insufficient).
  const rekey = loadJson(path.join(p5rDir(), "rekey-002.json")) as RekeyFile | null;
  for (const p of rekey?.proposals ?? []) {
    if (typeof p.proposal === "string" && p.proposal !== "keep-code") {
      add("114", "002", p.utwCode, p.utwName, { kind: "rekey", detail: `proposed image code ${p.proposal}; ${p.reason}`, source: "rekey-002.json" });
    } else if (p.proposal === null) {
      add("114", "002", p.utwCode, p.utwName, { kind: "insufficient", detail: p.reason, source: "rekey-002.json" });
    }
  }
  // 2. offset events (001 + 002).
  for (const school of ["001", "002"]) {
    const off = loadJson(path.join(p5rDir(), `offset-scan-${school}.json`)) as { events?: { codes: string[]; basis: string }[] } | null;
    for (const e of off?.events ?? []) {
      for (const code of e.codes) {
        add("114", school, code, null, { kind: "offset", detail: e.basis, source: `offset-scan-${school}.json` });
      }
    }
  }
  // 3. variant arbitration needsReview (111-113).
  for (const year of ["111", "112", "113"]) {
    const arb = loadJson(path.join(p5rDir(), "history", year, "arbitration.json")) as {
      needsReview: { identityKey: string; diffFields: string[] }[];
    } | null;
    for (const n of arb?.needsReview ?? []) {
      const m = /^(\d+)\|(\d+)\|(\d+)\|/.exec(n.identityKey);
      if (!m) continue;
      add(m[1]!, m[2]!, m[3]!, null, { kind: "variant", detail: `parsed diff in ${n.diffFields.join(", ")}; OCR variants disagree`, source: `history/${year}/arbitration.json` });
    }
  }
  // 4+5. 002 closure leftovers + 008 unmappable (008422).
  const c002 = loadJson(path.join(p5rDir(), "utw-cac-closure-002.json")) as ClosureFile | null;
  for (const r of c002?.records ?? []) {
    if (r.bucket === "unmappable") {
      add("114", "002", r.code, null, { kind: "unmapped", detail: r.basis.join(" | ").slice(0, 300), source: "utw-cac-closure-002.json" });
    } else if (r.bucket === "insufficient_evidence") {
      add("114", "002", r.code, null, { kind: "insufficient", detail: r.basis.join(" | ").slice(0, 300), source: "utw-cac-closure-002.json" });
    } else if (r.bucket === "utw_only_unverified") {
      add("114", "002", r.code, null, { kind: "unverified", detail: "UTW present, no CAC row; needs image/CAC check", source: "utw-cac-closure-002.json" });
    }
  }
  const c008 = loadJson(path.join(p5rDir(), "utw-cac-closure-008.json")) as ClosureFile | null;
  for (const r of c008?.records ?? []) {
    if (r.bucket === "unmappable") {
      add("114", "008", r.code, null, { kind: "unmapped", detail: r.basis.join(" | ").slice(0, 300), source: "utw-cac-closure-008.json" });
    }
  }
  // 6. quick-confirm: cac_verified rows (008: 14).
  const gt = loadJson(path.join(p5rDir(), "gt-008-frozen.json")) as { rows?: { code: string; status: string }[] } | null;
  for (const r of gt?.rows ?? []) {
    if (r.status === "verified-visual") {
      add("114", "008", r.code, null, { kind: "verify", detail: "frozen GT visual row; confirm against strip", source: "gt-008-frozen.json" });
    }
  }

  const items = [...byKey.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  for (const i of items) i.status = statusOf(i.key);
  const counts: Record<string, number> = { total: items.length };
  for (const i of items) counts[i.status] = (counts[i.status] ?? 0) + 1;
  return { items, counts };
}

export interface P50Task {
  item: P50Item;
  utw: Record<string, string | null> | null;
  candidatesCoords: { x0: number; y0: number; x1: number; y1: number; note: string } | null;
  image: { strip: string | null; reportImage: string | null; imageSha: string | null; reportPageUrl: string; utwUrl: string } | null;
  noImageReason: string | null;
  history: P50Decision[];
}

export function getP50Task(key: string): P50Task | { error: string } {
  const { items } = buildP50Queue();
  const item = items.find((i) => i.key === key);
  if (!item) return { error: `unknown task: ${key}` };
  let utw: Record<string, string | null> | null = null;
  try {
    const tsvPath = process.env.P50_UTW_TSV;
    if (tsvPath && fs.existsSync(tsvPath)) {
      const text = fs.readFileSync(tsvPath, "utf8");
      const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
      const head = lines[0]!.split("\t");
      for (const line of lines.slice(1)) {
        const cells = line.split("\t");
        const row: Record<string, string> = {};
        head.forEach((h, i) => { row[h] = cells[i] ?? ""; });
        if (row["school_key"] === item.school && row["dep_key"] === item.code) {
          utw = {
            depName: row["dep_name"] || null, enrollment: row["enrollment_114"] || null,
            filter1: row["filter_1"] || null, filter2: row["filter_2"] || null,
            filter3: row["filter_3"] || null, excess: row["filter_excess"] || null,
          };
          break;
        }
      }
    }
  } catch { utw = null; }
  if (!utw && item.school === "002") {
    // Fallback: committed rekey evidence carries UTW name+quota (no TSV needed).
    const rekey = loadJson(path.join(p5rDir(), "rekey-002.json")) as {
      proposals: { utwCode: string; utwName: string | null; utwQuota: string | null }[];
    } | null;
    const hit = rekey?.proposals.find((p) => p.utwCode === item.code);
    if (hit) utw = { depName: hit.utwName, enrollment: hit.utwQuota, filter1: null, filter2: null, filter3: null, excess: null };
  }
  const strip = stripFor(item.year, item.school, item.code);
  const rep = reportImage(item.school);
  return {
    item,
    utw,
    candidatesCoords: null,
    image: {
      strip,
      reportImage: rep,
      imageSha: manifestSha(item.school),
      reportPageUrl: reportPageUrl(item.year, item.school),
      utwUrl: utwDeptUrl(item.school, item.code),
    },
    noImageReason: !strip && !rep ? "no local image; open the CAC report page URL manually (policy: no auto-fetch)" : null,
    history: loadDecisions()[key] ?? [],
  };
}

export function loadDecisions(): Record<string, P50Decision[]> {
  try {
    const raw = JSON.parse(fs.readFileSync(decisionsFile(), "utf8")) as { version: number; records: Record<string, P50Decision[]> };
    if (raw && typeof raw === "object" && raw.records && typeof raw.records === "object") return raw.records;
    return {};
  } catch {
    return {};
  }
}

function saveDecisions(records: Record<string, P50Decision[]>): void {
  fs.mkdirSync(p5rDir(), { recursive: true });
  const tmp = decisionsFile() + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, records }, null, 2));
  fs.renameSync(tmp, decisionsFile());
}

export function validateDecision(input: { key?: unknown; action?: unknown; value?: unknown; reason?: unknown }): string | null {
  if (typeof input.key !== "string" || !/^\d{3}\|\d{3}\|\d{6}$/.test(input.key)) return "unknown task key (expected YYY|SSS|DDDDDD)";
  if (!["confirm", "correct", "undetermined", "needs_evidence"].includes(input.action as string)) return "unknown action";
  if (input.action === "correct" && typeof input.value !== "string") return "correct requires an explicit string value";
  if (input.action === "correct" && input.value === "" && !(typeof input.reason === "string" && input.reason.trim())) {
    return "empty correction requires a reason (no silent blank)";
  }
  if ((input.action === "undetermined" || input.action === "needs_evidence") && input.value !== undefined && input.value !== null) {
    return `${input.action} takes no value`;
  }
  if (input.action === "confirm" && input.value !== undefined && input.value !== null) {
    return "confirm takes no value (evidence as-is)";
  }
  return null;
}

export function submitDecision(input: { key: string; action: P50Action; value?: string | null; reason?: string; evidence?: string[]; imageSha?: string | null }): P50Decision {
  const { items } = buildP50Queue();
  if (!items.some((i) => i.key === input.key)) throw new Error(`unknown task: ${input.key}`);
  const records = loadDecisions();
  const entry: P50Decision = {
    key: input.key,
    action: input.action,
    value: input.action === "correct" ? (input.value ?? null) : null,
    reason: (input.reason ?? "").slice(0, 500),
    evidence: input.evidence ?? [],
    imageSha: input.imageSha ?? null,
    ts: new Date().toISOString(),
  };
  const hist = records[input.key] ?? [];
  hist.push(entry);
  records[input.key] = hist;
  saveDecisions(records);
  return entry;
}
