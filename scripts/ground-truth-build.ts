/**
 * P7.4 Workstream C1/C2/C4: Independent Ground Truth Build & Quality Metrics
 *
 * Provides tools to build an independent human-visual ground truth dataset
 * from original photos, separate from OCR output.
 *
 * Commands:
 *   --init [version]        Initialize a new ground truth dataset file
 *   --validate [file]       Validate an existing ground truth dataset
 *   --report [file]         Report ground truth coverage stats
 *   --export-dev-accept [file] [devRatio] Split records into development
 *       and acceptance sets by photo (not by row) to avoid over-optimistic
 *       evaluation from near-duplicate rows in the same photo.
 *
 * Ground truth field records:
 *   - year, schoolCode, rowId, departmentCode, field, value, status
 *   - provenance: sourceSha256, academicYear, schoolCode, imagePath,
 *     capturedAt, parserVersion, dataVersion
 *   - notes, secondReviewBy, secondReviewAgreed
 *
 * Statuses: confirmed | unreadable | unresolved | cross-validated
 * unreadable/unresolved: cannot guess values; excluded from accuracy denominator.
 *
 * Outputs JSON to data/research/ground-truth/.
 * Read-only: never writes to formal admission tables.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  GroundTruthDataset,
  GroundTruthField,
  GroundTruthStatus,
  GROUND_TRUTH_VERSION,
  validateDataset,
  validateField,
  compareField,
  summarizeComparisons,
  secondReviewConsistency,
} from "../src/data/sieve/ground-truth";

const GT_DIR = path.join(process.cwd(), "data", "research", "ground-truth");

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function initDataset(version: string): GroundTruthDataset {
  return {
    version,
    generatedAt: new Date().toISOString(),
    researchOnly: true,
    records: [],
  };
}

function loadDataset(filePath: string): GroundTruthDataset | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as GroundTruthDataset;
  } catch {
    return null;
  }
}

function saveDataset(filePath: string, ds: GroundTruthDataset): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(ds, null, 2));
}

function addField(
  ds: GroundTruthDataset,
  field: Omit<GroundTruthField, "provenance"> & {
    provenance: Omit<GroundTruthField["provenance"], "sourceSha256"> & {
      imagePath: string;
    };
  },
): GroundTruthDataset {
  const sha = sha256File(field.provenance.imagePath);
  const newField: GroundTruthField = {
    ...field,
    provenance: {
      ...field.provenance,
      sourceSha256: sha,
    },
  };
  const errors = validateField(newField);
  if (errors.length) {
    throw new Error(`Invalid ground truth field: ${errors.join(", ")}`);
  }
  ds.records.push(newField);
  return ds;
}

function splitDevAccept(
  ds: GroundTruthDataset,
  devRatio: number,
): { dev: GroundTruthField[]; accept: GroundTruthField[] } {
  // Group records by photo (year + schoolCode + imagePath) to avoid
  // near-duplicate rows from the same photo landing in both sets.
  const byPhoto = new Map<string, GroundTruthField[]>();
  for (const r of ds.records) {
    const key = `${r.provenance.academicYear}|${r.provenance.schoolCode}|${r.provenance.imagePath}`;
    if (!byPhoto.has(key)) byPhoto.set(key, []);
    byPhoto.get(key)!.push(r);
  }

  const photoKeys = Array.from(byPhoto.keys());
  // Deterministic shuffle by photo key
  photoKeys.sort();

  const devCount = Math.round(photoKeys.length * devRatio);
  const devKeys = new Set(photoKeys.slice(0, devCount));

  const dev: GroundTruthField[] = [];
  const accept: GroundTruthField[] = [];
  for (const [key, records] of byPhoto) {
    if (devKeys.has(key)) dev.push(...records);
    else accept.push(...records);
  }

  return { dev, accept };
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!fs.existsSync(GT_DIR)) fs.mkdirSync(GT_DIR, { recursive: true });

  if (cmd === "--init") {
    const version = args[1] ?? GROUND_TRUTH_VERSION;
    const filePath = path.join(GT_DIR, `ground-truth-${version}.json`);
    const ds = initDataset(version);
    saveDataset(filePath, ds);
    console.log(`Initialized ground truth dataset: ${filePath}`);
    return;
  }

  if (cmd === "--validate") {
    const filePath = args[1] ?? path.join(GT_DIR, `ground-truth-${GROUND_TRUTH_VERSION}.json`);
    const ds = loadDataset(filePath);
    if (!ds) {
      console.error(`Dataset not found: ${filePath}`);
      process.exit(1);
    }
    const result = validateDataset(ds);
    console.log(JSON.stringify({
      ok: result.ok,
      errors: result.errors,
      recordCount: ds.records.length,
      version: ds.version,
    }, null, 2));
    if (!result.ok) process.exit(1);
    return;
  }

  if (cmd === "--report") {
    const filePath = args[1] ?? path.join(GT_DIR, `ground-truth-${GROUND_TRUTH_VERSION}.json`);
    const ds = loadDataset(filePath);
    if (!ds) {
      console.error(`Dataset not found: ${filePath}`);
      process.exit(1);
    }

    const byYear: Record<number, number> = {};
    const bySchool: Record<string, number> = {};
    const byField: Record<string, number> = {};
    const byStatus: Record<GroundTruthStatus, number> = {
      confirmed: 0, unreadable: 0, unresolved: 0, "cross-validated": 0,
    };
    let secondReviewed = 0;
    let secondReviewAgreed = 0;

    for (const r of ds.records) {
      byYear[r.year] = (byYear[r.year] ?? 0) + 1;
      bySchool[r.schoolCode] = (bySchool[r.schoolCode] ?? 0) + 1;
      byField[r.field] = (byField[r.field] ?? 0) + 1;
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
      if (r.secondReviewBy) {
        secondReviewed++;
        if (r.secondReviewAgreed) secondReviewAgreed++;
      }
    }

    const report = {
      version: ds.version,
      generatedAt: ds.generatedAt,
      totalRecords: ds.records.length,
      byYear,
      bySchool,
      byField,
      byStatus,
      secondReview: {
        reviewed: secondReviewed,
        agreed: secondReviewAgreed,
        agreementRate: secondReviewed > 0 ? secondReviewAgreed / secondReviewed : 0,
      },
      schools: Object.keys(bySchool).length,
      fields: Object.keys(byField).length,
      years: Object.keys(byYear).length,
    };
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  if (cmd === "--export-dev-accept") {
    const filePath = args[1] ?? path.join(GT_DIR, `ground-truth-${GROUND_TRUTH_VERSION}.json`);
    const devRatio = args[2] ? parseFloat(args[2]) : 0.7;
    const ds = loadDataset(filePath);
    if (!ds) {
      console.error(`Dataset not found: ${filePath}`);
      process.exit(1);
    }
    const { dev, accept } = splitDevAccept(ds, devRatio);

    const devPath = filePath.replace(".json", ".dev.json");
    const acceptPath = filePath.replace(".json", ".accept.json");

    const devDs: GroundTruthDataset = { ...ds, records: dev, generatedAt: new Date().toISOString() };
    const acceptDs: GroundTruthDataset = { ...ds, records: accept, generatedAt: new Date().toISOString() };

    saveDataset(devPath, devDs);
    saveDataset(acceptPath, acceptDs);

    console.log(JSON.stringify({
      devPath,
      acceptPath,
      devCount: dev.length,
      acceptCount: accept.length,
      devRatio,
      totalRecords: ds.records.length,
    }, null, 2));
    return;
  }

  console.error("Unknown command. Usage:");
  console.error("  tsx scripts/ground-truth-build.ts --init [version]");
  console.error("  tsx scripts/ground-truth-build.ts --validate [file]");
  console.error("  tsx scripts/ground-truth-build.ts --report [file]");
  console.error("  tsx scripts/ground-truth-build.ts --export-dev-accept [file] [devRatio]");
  process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
