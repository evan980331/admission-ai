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
  /**
   * P1: distinct non-empty group segments observed for this key across queue
   * sources (variant arbitration identityKeys carry a 5th group segment).
   * The task key stays code-level for API compatibility; when >1 group
   * collides here the item must stay pending until a human disambiguates —
   * groups must never be silently merged.
   */
  groups: string[];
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
  /**
   * P5.6 code-mapping change. systemCode is ALWAYS the task code (never
   * overwritten by a report-code edit); both codes are stored separately.
   * Absent on legacy records — loadDecisions stays backward compatible.
   */
  mapping?: {
    systemCode: string;
    oldReportCode: string;
    newReportCode: string;
    reason: string;
  } | null;
}

/**
 * Cross-year code reassignment marker (P0 002452 root cause).
 * UTW-side codes and report-image codes come from different eras: joining
 * image evidence by raw code equality pairs the wrong departments
 * (e.g. task 114|002|002452 showed image 音樂學系/1 against UTW 企業管理學系/17
 * because the image row for 企管 lives under 002382). When a rekey proposal
 * maps this task's code to a different image code, image evidence MUST be
 * resolved via the proposed image code and the mapping stays visible until
 * a human confirms it. Never silently present same-code image rows.
 */
export interface P50CodeMapping {
  utwCode: string;
  imageCode: string;
  /**
   * P5.2 mapping lifecycle (three distinct states):
   * - "proposed-unconfirmed": a rekey proposal exists; image evidence is shown
   *   ONLY as comparison aid. Never READY, never formal, never model input.
   * - "human-confirmed": a reviewer confirmed this exact pairing in the
   *   workbench (a `confirm` decision exists in history).
   *   Still NOT formal adoption — there is no adoption path: import previews
   *   admit only `cac_verified` rows and freeze classes rekey rows REVIEW.
   *   Human confirmation is NEVER CAC verification.
   * - "amended-unconfirmed" (P5.6): a reviewer typed a different report code;
   *   recorded with old/new codes + reason, pending re-confirmation.
   * (`correct` field edits without a mapping object never touch the mapping.)
   */
  status: "proposed-unconfirmed" | "human-confirmed" | "amended-unconfirmed";
  reason: string;
}

/** Scope of the rekey proposal file (UTW-114 era, school 002 only). */
const REKEY_PROPOSAL_SCOPE = { school: "002", year: "114" };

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
    if (fs.existsSync(path.join(p5rDir(), c))) return c;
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
  const add = (year: string, school: string, code: string, group: string | null, issue: P50Issue, subGroup?: string) => {
    const key = `${year}|${school}|${code}`;
    const cur = byKey.get(key);
    if (cur) {
      if (!cur.issues.some((i) => i.kind === issue.kind && i.detail === issue.detail)) cur.issues.push(issue);
      if (subGroup && !cur.groups.includes(subGroup)) {
        cur.groups.push(subGroup);
        cur.issues.push({ kind: "variant", detail: `group collision on ${code}: ${cur.groups.join(" vs ")}; split rows must not merge — human disambiguation required`, source: issue.source });
      }
      return;
    }
    byKey.set(key, { key, year, school, code, group, groups: subGroup ? [subGroup] : [], issues: [issue], status: statusOf(key) });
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
  // 3. variant arbitration needsReview (111-113). The 5th identityKey
  // segment is the group (∅ = none); P1: preserve it instead of dropping it.
  for (const year of ["111", "112", "113"]) {
    const arb = loadJson(path.join(p5rDir(), "history", year, "arbitration.json")) as {
      needsReview: { identityKey: string; diffFields: string[] }[];
    } | null;
    for (const n of arb?.needsReview ?? []) {
      const m = /^(\d+)\|(\d+)\|(\d+)\|([^|]*)\|?(.*)$/.exec(n.identityKey);
      if (!m) continue;
      const sub = (m[5] ?? "").trim();
      add(m[1]!, m[2]!, m[3]!, null, { kind: "variant", detail: `parsed diff in ${n.diffFields.join(", ")}; OCR variants disagree`, source: `history/${year}/arbitration.json` }, sub && sub !== "∅" ? sub : undefined);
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
  imageValues: { name: string | null; quota: string | null; eq: string | null } | null;
  /** Non-null when image evidence is resolved via a rekey-proposed code. */
  codeMapping: P50CodeMapping | null;
  candidatesCoords: { x0: number; y0: number; x1: number; y1: number; note: string } | null;
  image: { strip: string | null; reportImage: string | null; imageSha: string | null; reportPageUrl: string; utwUrl: string } | null;
  noImageReason: string | null;
  history: P50Decision[];
}

/** Rekey proposal target for a UTW-side code. Null when absent/keep-code/ambiguous/out-of-scope.
 * P5.2 guards: school+year must match the proposal file scope (blocks
 * cross-school and cross-year leakage); conflicting duplicate proposals for
 * the same utwCode (distinct targets) resolve to null — ambiguity never
 * silently picks a department. */
function rekeyProposalFor(school: string, year: string, utwCode: string): { imageCode: string; reason: string } | null {
  if (school !== REKEY_PROPOSAL_SCOPE.school || year !== REKEY_PROPOSAL_SCOPE.year) return null;
  const rekey = loadJson(path.join(p5rDir(), "rekey-002.json")) as {
    proposals: { utwCode: string; proposal: string | null; reason: string }[];
  } | null;
  const targets = new Map<string, string>();
  for (const p of rekey?.proposals ?? []) {
    if (p.utwCode !== utwCode || typeof p.proposal !== "string") continue;
    if (p.proposal === "keep-code" || p.proposal === utwCode) continue;
    if (!/^\d{6}$/.test(p.proposal)) continue;
    targets.set(p.proposal, p.reason);
  }
  if (targets.size !== 1) return null;
  const imageCode = [...targets.keys()][0]!;
  return { imageCode, reason: targets.get(imageCode)! };
}

function imageValuesFor(school: string, code: string): P50Task["imageValues"] {
  if (school === "002") {
    const v = loadJson(path.join(p5rDir(), "visual-002.json")) as { code: string; name: string; quota: string; eq: string }[] | null;
    const hit = Array.isArray(v) ? v.find((r) => r.code === code) : undefined;
    return hit ? { name: hit.name, quota: hit.quota, eq: hit.eq } : null;
  }
  if (school === "008") {
    const gt = loadJson(path.join(p5rDir(), "gt-008-frozen.json")) as { rows?: { code: string; status: string; quotaGt: string | null; eqGt: string | null }[] } | null;
    const hit = gt?.rows?.find((r) => r.code === code && r.status === "verified-visual");
    return hit ? { name: null, quota: hit.quotaGt, eq: hit.eqGt } : null;
  }
  return null;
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
  // P0: follow an explicit rekey proposal for the IMAGE side. The task key
  // is a UTW-side code; same-string image rows belong to another department
  // when codes were reassigned across years. The mapping stays flagged until
  // a human confirms it in the workbench.
  const rekey = rekeyProposalFor(item.school, item.year, item.code);
  const history = loadDecisions()[key] ?? [];
  // P5.6: the latest mapping decision overrides the file proposal. A confirm
  // carrying a mapping confirms that pairing; a correct carrying a mapping
  // records a human-amended report code (still unconfirmed, never verified).
  // The task key (systemCode) is never rewritten by a report-code edit.
  const latestMap = [...history].reverse().find((h) => h.mapping);
  const amended = latestMap?.mapping ?? null;
  const mappingConfirmed = !amended && !!rekey && history.some((h) => h.action === "confirm");
  const effMapping = amended
    ? {
      utwCode: item.code,
      imageCode: amended.newReportCode,
      status: (latestMap!.action === "confirm" ? "human-confirmed" : "amended-unconfirmed") as P50CodeMapping["status"],
      reason: amended.reason || rekey?.reason || "human-amended report code",
    }
    : rekey
      ? { utwCode: item.code, imageCode: rekey.imageCode, status: (mappingConfirmed ? "human-confirmed" : "proposed-unconfirmed") as P50CodeMapping["status"], reason: rekey.reason }
      : null;
  const imageCode = effMapping?.imageCode ?? item.code;
  const mappedStrip = effMapping ? (stripFor(item.year, item.school, imageCode) ?? strip) : strip;
  return {
    item,
    utw,
    imageValues: imageValuesFor(item.school, imageCode),
    codeMapping: effMapping,
    candidatesCoords: null,
    image: {
      strip: mappedStrip,
      reportImage: rep,
      imageSha: manifestSha(item.school),
      reportPageUrl: reportPageUrl(item.year, item.school),
      utwUrl: utwDeptUrl(item.school, item.code),
    },
    noImageReason: !strip && !rep ? "no local image; open the CAC report page URL manually (policy: no auto-fetch)" : null,
    history,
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

export function validateDecision(input: { key?: unknown; action?: unknown; value?: unknown; reason?: unknown; mapping?: unknown }): string | null {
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
  if (input.mapping !== undefined && input.mapping !== null) {
    return validateMappingChange(input.key, input.mapping);
  }
  return null;
}

export interface P50MappingInput {
  systemCode: string;
  oldReportCode: string;
  newReportCode: string;
  reason?: string;
}

/** P5.6 mapping guards. systemCode is never rewritten: it must equal the task code. */
export function validateMappingChange(key: string, mapping: unknown): string | null {
  const m = mapping as Partial<P50MappingInput>;
  const [, school, code] = key.split("|");
  if (typeof m?.systemCode !== "string" || typeof m?.oldReportCode !== "string" || typeof m?.newReportCode !== "string") {
    return "mapping requires systemCode, oldReportCode and newReportCode strings";
  }
  if (m.systemCode !== code) return "mapping systemCode must equal the task code (task id is never overwritten)";
  for (const c of [m.oldReportCode, m.newReportCode]) {
    if (!/^\d{6}$/.test(c)) return `invalid report code ${c} (expected six digits)`;
  }
  // Cross-school guard: report codes carry the school prefix (001xxx, 002xxx, 008xxx).
  if (!m.newReportCode.startsWith(school!)) return `cross-school mapping refused (${m.newReportCode} is not a ${school} code)`;
  if (m.newReportCode !== m.oldReportCode && !(typeof m.reason === "string" && m.reason.trim())) {
    return "amended report code requires a reason";
  }
  // Identity guard (P3): when BOTH sides are on file, name-only agreement is
  // not enough — a row whose name AND quota both disagree is refused. Either
  // side missing means the human explicitly takes responsibility (recorded).
  if (m.newReportCode !== code) {
    const utw = rekeyIdentityFor(school!, code);
    const img = imageIdentityFor(school!, m.newReportCode);
    if (utw && img && normCell(utw.name) !== normCell(img.name) && (utw.quota ?? "") !== (img.quota ?? "")) {
      return `image row ${m.newReportCode} identity disagrees (UTW ${utw.name}/${utw.quota} vs image ${img.name}/${img.quota}); kept pending`;
    }
  }
  return null;
}

const normCell = (v: string | null | undefined): string | null => {
  if (v === null || v === undefined) return null;
  const t = v.replace(/[\s　]+/g, "");
  return t === "" ? null : t;
};

function rekeyIdentityFor(school: string, utwCode: string): { name: string | null; quota: string | null } | null {
  if (school !== REKEY_PROPOSAL_SCOPE.school) return null;
  const rekey = loadJson(path.join(p5rDir(), "rekey-002.json")) as {
    proposals: { utwCode: string; utwName: string | null; utwQuota: string | null }[];
  } | null;
  const hit = rekey?.proposals.find((p) => p.utwCode === utwCode);
  return hit ? { name: hit.utwName, quota: hit.utwQuota } : null;
}

function imageIdentityFor(school: string, imageCode: string): { name: string | null; quota: string | null } | null {
  if (school !== "002") return null;
  const v = loadJson(path.join(p5rDir(), "visual-002.json")) as { code: string; name: string; quota: string }[] | null;
  const hit = Array.isArray(v) ? v.find((r) => r.code === imageCode) : undefined;
  return hit ? { name: hit.name, quota: hit.quota } : null;
}

/** P5.6 read-only preview of one image row (powers the amend summary). */
export function previewImageValues(school: string, code: string): { name: string | null; quota: string | null; eq: string | null } | null {
  if (!/^\d{3}$/.test(school) || !/^\d{6}$/.test(code)) return null;
  return imageValuesFor(school, code);
}

/** Effective image code per queue item (latest mapping decision wins, else rekey proposal, else task code). */
function effectiveImageCode(item: P50Item, decisions: Record<string, P50Decision[]>): string {
  const hist = decisions[item.key] ?? [];
  for (let i = hist.length - 1; i >= 0; i--) {
    const mp = hist[i]!.mapping;
    if (mp) return mp.newReportCode;
  }
  return rekeyProposalFor(item.school, item.year, item.code)?.imageCode ?? item.code;
}

/**
 * P5.6 duplicate-target guard: one image row is one department. A second key
 * claiming an already-claimed (school, year, imageCode) is refused and both
 * tasks stay pending for human disambiguation.
 */
export function findMappingConflict(key: string, newReportCode: string): string | null {
  const [year, school] = key.split("|");
  const { items } = buildP50Queue();
  const decisions = loadDecisions();
  for (const item of items) {
    if (item.key === key || item.school !== school || item.year !== year) continue;
    if (effectiveImageCode(item, decisions) === newReportCode) return item.key;
  }
  return null;
}

export function submitDecision(input: { key: string; action: P50Action; value?: string | null; reason?: string; evidence?: string[]; imageSha?: string | null; mapping?: P50MappingInput | null }): P50Decision {
  const { items } = buildP50Queue();
  if (!items.some((i) => i.key === input.key)) throw new Error(`unknown task: ${input.key}`);
  // P5.6: mapping decisions pass the same guards as the HTTP layer.
  if (input.mapping !== undefined && input.mapping !== null) {
    const err = validateMappingChange(input.key, input.mapping);
    if (err) throw new Error(err);
    const clash = findMappingConflict(input.key, input.mapping.newReportCode);
    if (clash) throw new Error(`report code ${input.mapping.newReportCode} already claimed by ${clash}; both stay pending`);
  }
  const records = loadDecisions();
  const mapReason = typeof input.mapping?.reason === "string" && input.mapping.reason.trim()
    ? input.mapping.reason.trim()
    : (input.reason ?? "");
  const entry: P50Decision = {
    key: input.key,
    action: input.action,
    value: input.action === "correct" ? (input.value ?? null) : null,
    reason: (input.reason ?? "").slice(0, 500),
    evidence: input.evidence ?? [],
    imageSha: input.imageSha ?? null,
    ts: new Date().toISOString(),
  };
  if (input.mapping !== undefined && input.mapping !== null) {
    entry.mapping = {
      systemCode: input.mapping.systemCode,
      oldReportCode: input.mapping.oldReportCode,
      newReportCode: input.mapping.newReportCode,
      reason: mapReason.slice(0, 500),
    };
  }
  const hist = records[input.key] ?? [];
  hist.push(entry);
  records[input.key] = hist;
  saveDecisions(records);
  return entry;
}
