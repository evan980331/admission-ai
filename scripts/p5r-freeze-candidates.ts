/**
 * Import-candidate freeze v1 (research_only, offline, no DB, no network).
 * Classifies every known row into READY / REVIEW / REJECTED from committed
 * evidence (closures, rekeys, GT, manifests). Writes versioned
 * data/research/p5r/freeze-v1/ (candidates.json + manifest.json).
 * READY requires verified identity + authoritative tier + verified source;
 * canvas-readback images are origin_unverified, so v1 READY is expectedly
 * empty — the manifest records exactly what blocks each row.
 * Usage: npx tsx scripts/p5r-freeze-candidates.ts
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const P5R = path.join(ROOT, "data", "research", "p5r");
const VERSION = "freeze-v1";

const sha = (rel: string) => crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, rel))).digest("hex");
const read = (rel: string): unknown | null => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8")) as unknown;
  } catch {
    return null;
  }
};

interface Out {
  identityKey: string;
  year: number;
  school: string;
  code: string;
  group: string | null;
  class: "READY" | "REVIEW" | "REJECTED";
  reasons: string[];
  evidence: string[];
}

async function main(): Promise<void> {
  const out: Out[] = [];
  const push = (o: Out) => out.push(o);

  // 008: frozen GT + closure buckets.
  const gt = read("data/research/p5r/gt-008-frozen.json") as {
    rows: { code: string; status: string; quotaGt: string | null }[];
  } | null;
  const c008 = read("data/research/p5r/utw-cac-closure-008.json") as {
    records: { code: string; bucket: string }[];
  } | null;
  const bucket008 = new Map((c008?.records ?? []).map((r) => [r.code, r.bucket]));
  for (const r of gt?.rows ?? []) {
    if (r.status === "verified-visual") {
      const b = bucket008.get(r.code) ?? "unknown";
      if (b === "cac_verified") {
        push({
          identityKey: `114|008|${r.code}|application`, year: 114, school: "008", code: r.code, group: null,
          class: "REVIEW",
          reasons: ["quota+eq image-verified; image origin_unverified blocks READY"],
          evidence: ["gt-008-frozen.json", "utw-cac-closure-008.json", "p5r/strips/<code>.png"],
        });
      } else {
        push({
          identityKey: `114|008|${r.code}|application`, year: 114, school: "008", code: r.code, group: null,
          class: "REVIEW",
          reasons: [`closure bucket ${b}; needs human arbitration`],
          evidence: ["gt-008-frozen.json", "utw-cac-closure-008.json"],
        });
      }
    } else {
      push({
        identityKey: `114|008|${r.code}|application`, year: 114, school: "008", code: r.code, group: null,
        class: "REVIEW",
        reasons: [`GT status ${r.status}; unresolved`],
        evidence: ["gt-008-frozen.json"],
      });
    }
  }

  // 002: rekey proposals.
  const rekey = read("data/research/p5r/rekey-002.json") as {
    proposals: { utwCode: string; utwName: string | null; utwQuota: string | null; proposal: string | null; reason: string }[];
  } | null;
  for (const p of rekey?.proposals ?? []) {
    if (p.proposal === "keep-code") {
      push({
        identityKey: `114|002|${p.utwCode}|application`, year: 114, school: "002", code: p.utwCode, group: p.utwName,
        class: "REVIEW",
        reasons: ["UTW/image code agree; image origin_unverified blocks READY"],
        evidence: ["rekey-002.json", "p5r/strips-002x/<code>.png"],
      });
    } else if (typeof p.proposal === "string") {
      push({
        identityKey: `114|002|${p.utwCode}|application=>${p.proposal}`, year: 114, school: "002", code: p.utwCode, group: p.utwName,
        class: "REVIEW",
        reasons: [`re-key proposed to ${p.proposal} (cross-year code reassignment); human must confirm before any use`],
        evidence: ["rekey-002.json", "visual-002.json"],
      });
    } else {
      push({
        identityKey: `114|002|${p.utwCode}|application`, year: 114, school: "002", code: p.utwCode, group: p.utwName,
        class: "REVIEW",
        reasons: [p.reason],
        evidence: ["rekey-002.json"],
      });
    }
  }

  // 001: closure buckets (weak GT; shift rows unmappable).
  const c001 = read("data/research/p5r/utw-cac-closure-001.json") as {
    records: { code: string; bucket: string }[];
  } | null;
  for (const r of c001?.records ?? []) {
    push({
      identityKey: `114|001|${r.code}|application`, year: 114, school: "001", code: r.code, group: null,
      class: "REVIEW",
      reasons: [`closure bucket ${r.bucket}; 001 has no frozen GT`],
      evidence: ["utw-cac-closure-001.json"],
    });
  }

  // j-codes: policy REJECTED (out of CAC application scope, unidentified).
  const manifest114 = read("data/research/p5r/acquired/university-tw-114-results/manifest.json") as null;
  void manifest114;
  push({
    identityKey: "114|j-codes|application-scope-exclusion", year: 114, school: "j*",
    code: "j*", group: "tech-track unidentified",
    class: "REJECTED",
    reasons: ["j-prefixed codes are outside CAC application scope and unidentified; import forbidden by policy"],
    evidence: ["utw-dictionary.md"],
  });

  const counts = {
    READY: out.filter((o) => o.class === "READY").length,
    REVIEW: out.filter((o) => o.class === "REVIEW").length,
    REJECTED: out.filter((o) => o.class === "REJECTED").length,
    total: out.length,
  };
  const dir = path.join(P5R, VERSION);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "candidates.json"), JSON.stringify({ research_only: true, version: VERSION, candidates: out }, null, 1) + "\n");
  const manifest = {
    research_only: true,
    version: VERSION,
    ts: new Date().toISOString(),
    counts,
    byYear: { "114": counts.total, "111": 0, "112": 0, "113": 0, "115": 0 },
    previousDiff: "baseline (no previous freeze; all rows new)",
    inputs: {
      "gt-008-frozen.json": sha("data/research/p5r/gt-008-frozen.json"),
      "utw-cac-closure-008.json": sha("data/research/p5r/utw-cac-closure-008.json"),
      "utw-cac-closure-001.json": sha("data/research/p5r/utw-cac-closure-001.json"),
      "utw-cac-closure-002.json": sha("data/research/p5r/utw-cac-closure-002.json"),
      "rekey-002.json": sha("data/research/p5r/rekey-002.json"),
    },
    blockers: [
      "READY is empty: all images are canvas-readback origin_unverified (needs authorized provenance)",
      "002 re-keys need human confirmation (33 rows)",
      "001 shift rows need CAC-side confirmation (3 rows)",
      "111-113 have no CAC evidence at all (variant queues only)",
      "final scores unconfirmed everywhere (no label source)",
      "migration + source_id/sha backfill pending authorization",
    ],
  };
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  console.log(JSON.stringify({ dir: path.relative(ROOT, dir), counts }));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-freeze-candidates.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
