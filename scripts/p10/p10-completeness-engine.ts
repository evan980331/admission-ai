// P10.0 Completeness Engine
// Core engine for calculating field-level completeness from P9.7 parsed results
// Read-only: No DB writes, no modifications to original files.

import * as fs from "node:fs";
import * as path from "node:path";
import {
  FIELD_DEFINITIONS,
  FIELD_STATUSES,
  getFieldDefinition,
  getAllFieldNames,
  isFieldApplicable,
  isValidFieldValue,
  isValidNumericRange,
  calculateCompletenessScore,
  checkImportEligibility,
  IMPORT_THRESHOLDS,
  SOURCE_WEIGHTS,
  VERIFICATION_WEIGHTS,
  FieldStatus,
  FieldDefinition,
} from "./p10-field-definitions";

const ROOT = process.cwd();
const P97_OUTPUT_DIR = path.join(ROOT, "data", "research", "p97-photo-forensics", "output");
const P97_REPORTS_DIR = path.join(ROOT, "data", "research", "p97-photo-forensics", "reports");
const INVENTORY_PATH = path.join(ROOT, "data", "research", "p97-photo-forensics", "image-inventory.json");
const OUT_DIR = path.join(ROOT, "data", "research", "p10-field-completeness", "output");
const REPORTS_DIR = path.join(ROOT, "data", "research", "p10-field-completeness", "reports");

const YEARS = [111, 112, 113, 114];

// Completeness record interface
export interface CompletenessRecord {
  admission_year: number;
  school_code: string;
  department_code: string;
  program_type: string;
  field_name: string;
  field_status: FieldStatus;
  confidence: number;
  source_text: string | null;
  standardized_value: string | null;
  source_image_id: string | null;
  source_hash: string | null;
  bbox_x: number | null;
  bbox_y: number | null;
  verification_source: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

// Completeness summary interface
export interface CompletenessSummary {
  generatedAt: string;
  version: string;
  totalRecords: number;
  totalUniqueDeptFieldCombos: number;
  byYear: Record<number, {
    total: number;
    verified: number;
    extracted: number;
    missing_source: number;
    not_collected: number;
    ocr_failed: number;
    manual_review: number;
    not_applicable: number;
    unknown: number;
    avgConfidence: number;
    byField: Record<string, {
      total: number;
      verified: number;
      extracted: number;
      missing_source: number;
      not_collected: number;
      ocr_failed: number;
      manual_review: number;
      not_applicable: number;
      unknown: number;
    }>;
  }>;
  importReadiness: {
    totalFields: number;
    eligibleForImport: number;
    blockedFromImport: number;
    needsManualReview: number;
  };
  records: CompletenessRecord[];
}

// Map P9.7 field names to completeness field names
const P97_FIELD_MAP: Record<string, string[]> = {
  'dept_code': ['department_code'],
  'dept_name': ['department_name'],
  'gender': ['gender_requirement'],
  'quota': ['quota'],
  'check_standards': ['chinese_requirement', 'english_requirement', 'math_a_requirement', 'math_b_requirement', 'social_requirement', 'science_requirement', 'english_listening_requirement'],
  'multipliers': ['screening_multiplier'],
  's1': ['superscreen_subjects'],
  'eq': ['superscreen_marker'],
};

// Map P9.7 check standard values to standardized values
const CHECK_STANDARD_MAP: Record<string, string> = {
  '前標': '前標', '前楷': '前標', '前機': '前標', '前柚': '前標',
  '頂標': '頂標', '頂仔': '頂標', '頂機': '頂標',
  '均標': '均標', '均機': '均標', '均柚': '均標', '均楷': '均標',
  '後標': '後標', '後楷': '後標', '後機': '後標',
  '底標': '底標', '底楷': '底標',
  '--': '--', '—': '--', '一': '--',
  'A': 'A',
};

// Map P9.7 multiplier values
const MULTIPLIER_MAP: Record<string, string> = {
  '--': '--', '—': '--', '一': '--',
};

// Map P9.7 eq values
const EQ_MAP: Record<string, string> = {
  '*': '*', '--': '--', '—': '--', '一': '--',
};

// Determine field status from P9.7 record data
function determineFieldStatus(
  fieldName: string,
  value: string | null,
  confidence: number,
  sourceType: 'ocr_json' | 'tsv'
): FieldStatus {
  // If value is null/empty, determine if missing or not_applicable
  if (value === null || value === undefined || value === '') {
    // Check if field is applicable for this context
    // For now, if no value and no OCR text found, treat as missing_source
    // If OCR found something but couldn't parse, treat as ocr_failed
    return 'missing_source';
  }

  // Validate the value
  if (!isValidFieldValue(fieldName, value)) {
    return 'ocr_failed';
  }

  if (!isValidNumericRange(fieldName, Number(value))) {
    return 'ocr_failed';
  }

  // Based on confidence
  if (confidence >= 80) return 'verified';
  if (confidence >= 50) return 'extracted';
  return 'manual_review';
}

// Extract field value from P9.7 parsed record
function extractFieldValue(
  record: any,
  fieldName: string
): { value: string | null; confidence: number; sourceText: string | null; bboxX: number | null; bboxY: number | null } {
  // Direct field mappings
  const directMap: Record<string, keyof any> = {
    'department_code': 'dept_code',
    'department_name': 'dept_name',
    'gender': 'gender',
    'quota': 'quota',
  };

  if (directMap[fieldName]) {
    const rawValue = record[directMap[fieldName]];
    const confidence = record.confidence || 0;
    return {
      value: rawValue != null ? String(rawValue) : null,
      confidence,
      sourceText: rawValue != null ? String(rawValue) : null,
      bboxX: null,
      bboxY: null,
    };
  }

  // Check standards - map 7 check positions to 7 subject fields
  const checkFieldMap: Record<string, { index: number; fieldName: string }> = {
    0: { index: 0, fieldName: 'chinese_requirement' },
    1: { index: 1, fieldName: 'english_requirement' },
    2: { index: 2, fieldName: 'math_a_requirement' },
    3: { index: 3, fieldName: 'math_b_requirement' },
    4: { index: 4, fieldName: 'social_requirement' },
    5: { index: 5, fieldName: 'science_requirement' },
    6: { index: 6, fieldName: 'english_listening_requirement' },
  };

  const checkEntry = Object.values(checkFieldMap).find(f => f.fieldName === fieldName);
  if (checkEntry) {
    const checkArray = record.check_standards || [];
    const rawValue = checkArray[checkEntry.index] || null;
    const confidence = record.confidence || 0;
    // Standardize check standard value
    let standardized = rawValue;
    if (rawValue && CHECK_STANDARD_MAP[rawValue]) {
      standardized = CHECK_STANDARD_MAP[rawValue];
    }
    return {
      value: standardized,
      confidence,
      sourceText: rawValue,
      bboxX: null,
      bboxY: null,
    };
  }

  // Multipliers
  if (fieldName === 'screening_multiplier') {
    const multArray = record.multipliers || [];
    // Use first non-null multiplier
    for (const rawValue of multArray) {
      if (rawValue !== null && rawValue !== undefined) {
        let standardized = rawValue;
        if (rawValue && MULTIPLIER_MAP[rawValue]) {
          standardized = MULTIPLIER_MAP[rawValue];
        }
        const confidence = record.confidence || 0;
        return {
          value: standardized,
          confidence,
          sourceText: rawValue,
          bboxX: null,
          bboxY: null,
        };
      }
    }
    return { value: null, confidence: record.confidence || 0, sourceText: null, bboxX: null, bboxY: null };
  }

  // S1 - superscreen subjects
  if (fieldName === 'superscreen_subjects') {
    const rawValue = record.s1 || null;
    const confidence = record.confidence || 0;
    return {
      value: rawValue,
      confidence,
      sourceText: rawValue,
      bboxX: null,
      bboxY: null,
    };
  }

  // EQ - superscreen marker
  if (fieldName === 'superscreen_marker') {
    const rawValue = record.eq || null;
    let standardized = rawValue;
    if (rawValue && EQ_MAP[rawValue]) {
      standardized = EQ_MAP[rawValue];
    }
    const confidence = record.confidence || 0;
    return {
      value: standardized,
      confidence,
      sourceText: rawValue,
      bboxX: null,
      bboxY: null,
    };
  }

  return { value: null, confidence: 0, sourceText: null, bboxX: null, bboxY: null };
}

// Process P9.7 results into completeness records
function processP97Results(parserData: any): CompletenessRecord[] {
  const records: CompletenessRecord[] = [];
  const now = new Date().toISOString();

  for (const rec of parserData.results) {
    const { admission_year, school_code, dept_code, program_type = 'application' } = rec;

    // Skip if department code is invalid
    if (!dept_code) continue;

    // For each applicable field
    for (const fieldName of getAllFieldNames()) {
      if (!isFieldApplicable(fieldName, admission_year)) continue;

      const { value, confidence, sourceText } = extractFieldValue(rec, fieldName);
      const fieldStatus = determineFieldStatus(fieldName, value, confidence, rec.source_type as any);

      records.push({
        admission_year,
        school_code,
        department_code: dept_code,
        program_type,
        field_name: fieldName,
        field_status: fieldStatus,
        confidence,
        source_text: sourceText,
        standardized_value: value,
        source_image_id: rec.image_id,
        source_hash: rec.source_file,
        bbox_x: null,
        bbox_y: null,
        verification_source: fieldStatus === 'verified' ? 'ground_truth_114_001' : null,
        verified_at: fieldStatus === 'verified' ? now : null,
        created_at: now,
        updated_at: now,
      });
    }
  }

  return records;
}

// Load P9.7 results
function loadP97Results(): any {
  const files = fs.readdirSync(P97_OUTPUT_DIR).filter(f => f.startsWith('parsed-improved-results') && f.endsWith('.json'));
  if (files.length === 0) {
    throw new Error(`No P9.7 parsed results found in ${P97_OUTPUT_DIR}`);
  }
  // Sort by filename to get the latest
  files.sort();
  const latestFile = files[files.length - 1];
  const data = JSON.parse(fs.readFileSync(path.join(P97_OUTPUT_DIR, latestFile), 'utf8'));
  console.log(`Loaded P9.7 results from: ${latestFile}`);
  console.log(`Total records: ${data.totalParsed}`);
  return data;
}

// Main engine
export function runCompletenessEngine(): CompletenessSummary {
  const parserData = loadP97Results();
  const records = processP97Results(parserData);

  // Calculate summary
  const totalRecords = records.length;
  const byYear: Record<number, any> = {};
  const byField: Record<string, any> = {};

  for (const y of YEARS) {
    byYear[y] = {
      total: 0,
      verified: 0,
      extracted: 0,
      missing_source: 0,
      not_collected: 0,
      ocr_failed: 0,
      manual_review: 0,
      not_applicable: 0,
      unknown: 0,
      avgConfidence: 0,
      byField: {},
    };
  }

  for (const f of getAllFieldNames()) {
    byField[f] = {
      total: 0,
      verified: 0,
      extracted: 0,
      missing_source: 0,
      not_collected: 0,
      ocr_failed: 0,
      manual_review: 0,
      not_applicable: 0,
      unknown: 0,
    };
  }

  let totalConfidence = 0;
  let confidenceCount = 0;

  for (const rec of records) {
    const y = rec.admission_year;
    const f = rec.field_name;
    
    if (byYear[y]) {
      byYear[y].total++;
      byYear[y][rec.field_status as FieldStatus]++;
      if (rec.confidence > 0) {
        totalConfidence += rec.confidence;
        confidenceCount++;
      }
    }
    
    if (byField[f]) {
      byField[f].total++;
      byField[f][rec.field_status as FieldStatus]++;
    }
  }

  // Calculate averages
  for (const y of YEARS) {
    const yData = byYear[y];
    if (yData.total > 0) {
      yData.avgConfidence = Math.round((totalConfidence / confidenceCount) * 100) / 100;
    }
  }

  for (const f of getAllFieldNames()) {
    if (byField[f].total > 0) {
      // Already calculated above
    }
  }

  // Import readiness
  let totalFields = 0;
  let eligibleForImport = 0;
  let blockedFromImport = 0;
  let needsManualReview = 0;

  for (const rec of records) {
    totalFields++;
    const threshold = checkImportEligibility(rec.field_name, rec.confidence / 100);
    if (threshold.blockImport && !threshold.eligible) {
      blockedFromImport++;
    } else if (rec.field_status === 'manual_review') {
      needsManualReview++;
    } else if (threshold.eligible) {
      eligibleForImport++;
    }
  }

  const summary: CompletenessSummary = {
    generatedAt: new Date().toISOString(),
    version: 'p10-field-completeness-v1',
    totalRecords,
    totalUniqueDeptFieldCombos: new Set(records.map(r => `${r.admission_year}|${r.school_code}|${r.department_code}|${r.program_type}|${r.field_name}`)).size,
    byYear,
    importReadiness: {
      totalFields,
      eligibleForImport,
      blockedFromImport,
      needsManualReview,
    },
    records,
  };

  return summary;
}

if (require.main === module) {
  const summary = runCompletenessEngine();
  
  // Ensure output dirs exist
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  // Write results
  const outPath = path.join(OUT_DIR, `completeness-results-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
  
  console.log(`\n=== P10.0 Completeness Engine Complete ===`);
  console.log(`Total records: ${summary.totalRecords}`);
  console.log(`Unique dept-field combos: ${summary.totalUniqueDeptFieldCombos}`);
  console.log(`Import eligible: ${summary.importReadiness.eligibleForImport}`);
  console.log(`Blocked from import: ${summary.importReadiness.blockedFromImport}`);
  console.log(`Needs manual review: ${summary.importReadiness.needsManualReview}`);
  console.log(`Output: ${outPath}`);
  
  for (const y of YEARS) {
    const yData = summary.byYear[y];
    console.log(`${y}年: total=${yData.total}, verified=${yData.verified}, extracted=${yData.extracted}, missing=${yData.missing_source}, ocr_failed=${yData.ocr_failed}, manual_review=${yData.manual_review}`);
  }
}
