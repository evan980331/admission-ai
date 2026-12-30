// P10.0 Field Definitions Module
// Defines all fields subject to completeness tracking, with applicability rules
// Read-only: No DB writes, no modifications to original files.

// Field definition interface
export interface FieldDefinition {
  fieldName: string;
  displayName: string;
  category: 'identity' | 'admission' | 'screening' | 'second_stage' | 'historical_result' | 'source_evidence';
  required: boolean;
  applicableYears: number[]; // [] means all years
  applicableGenders?: string[]; // undefined means all
  validValues?: string[]; // For check constraints
  minValue?: number;
  maxValue?: number;
  sourceTables: string[]; // Which DB tables this field maps to
  description: string;
}

// All field definitions for historical admission data
export const FIELD_DEFINITIONS: FieldDefinition[] = [
  // A. Identity fields
  {
    fieldName: 'school_code',
    displayName: '學校代碼',
    category: 'identity',
    required: true,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['schools', 'departments', 'department_admissions'],
    description: '學校代碼（3碼），必須對應 schools 表'
  },
  {
    fieldName: 'school_name',
    displayName: '學校名稱',
    category: 'identity',
    required: true,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['schools'],
    description: '學校名稱'
  },
  {
    fieldName: 'department_code',
    displayName: '系所代碼',
    category: 'identity',
    required: true,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['departments', 'department_year_identity', 'department_admissions'],
    description: '系所代碼（6碼，首3碼應與學校代碼一致）'
  },
  {
    fieldName: 'department_name',
    displayName: '系所名稱',
    category: 'identity',
    required: true,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['departments', 'department_year_identity'],
    description: '系所名稱'
  },
  {
    fieldName: 'group_name',
    displayName: '招生組別',
    category: 'identity',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['departments', 'department_year_identity'],
    description: '招生組別（如日間組、進修組）'
  },
  {
    fieldName: 'program_type',
    displayName: '招生管道',
    category: 'identity',
    required: true,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['admission_programs', 'department_admissions'],
    description: '招生管道類型（application/stars/distribution/tech_application）'
  },

  // B. Admission info fields
  {
    fieldName: 'quota',
    displayName: '招生名額',
    category: 'admission',
    required: true,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['department_admissions', 'historical_admission_results'],
    description: '招生名額（1-500，不得為負數，不得與錄取人數混用）',
    minValue: 1,
    maxValue: 1000
  },
  {
    fieldName: 'applicants_count',
    displayName: '報名人數',
    category: 'admission',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['historical_admission_results'],
    description: '報名總人數'
  },
  {
    fieldName: 'first_stage_pass_count',
    displayName: '第一階段通過人數',
    category: 'admission',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['historical_admission_results'],
    description: '通過第一階段篩選進入第二階段的人數'
  },
  {
    fieldName: 'second_stage_registered_count',
    displayName: '第二階段報名人數',
    category: 'admission',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['historical_admission_results'],
    description: '實際報名參加第二階段甄試的人數'
  },
  {
    fieldName: 'admitted_count',
    displayName: '錄取人數',
    category: 'admission',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['historical_admission_results'],
    description: '最終錄取人數（正取+備取遞補）'
  },
  {
    fieldName: 'regular_admission_count',
    displayName: '正取人數',
    category: 'admission',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['historical_admission_results'],
    description: '正取（直接錄取）人數'
  },
  {
    fieldName: 'waitlist_count',
    displayName: '備取人數',
    category: 'admission',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['historical_admission_results'],
    description: '備取正取人數'
  },
  {
    fieldName: 'final_admission_count',
    displayName: '最終錄取人數',
    category: 'admission',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['historical_admission_results'],
    description: '實際完成註冊入學人數'
  },
  {
    fieldName: 'minimum_admission_score',
    displayName: '最低錄取分數',
    category: 'admission',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['historical_admission_results'],
    description: '最低錄取分數或級分'
  },

  // C. First stage screening fields
  {
    fieldName: 'chinese_requirement',
    displayName: '國文檢定標準',
    category: 'screening',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['department_admissions', 'screening_subject_rules'],
    description: '國文科目檢定標準（前標/頂標/均標/後標/底標/--/A）',
    validValues: ['前標', '頂標', '均標', '後標', '底標', '--', 'A']
  },
  {
    fieldName: 'english_requirement',
    displayName: '英文檢定標準',
    category: 'screening',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['department_admissions', 'screening_subject_rules'],
    description: '英文科目檢定標準',
    validValues: ['前標', '頂標', '均標', '後標', '底標', '--', 'A']
  },
  {
    fieldName: 'math_a_requirement',
    displayName: '數學A檢定標準',
    category: 'screening',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['department_admissions', 'screening_subject_rules'],
    description: '數學A科目檢定標準',
    validValues: ['前標', '頂標', '均標', '後標', '底標', '--', 'A']
  },
  {
    fieldName: 'math_b_requirement',
    displayName: '數學B檢定標準',
    category: 'screening',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['department_admissions', 'screening_subject_rules'],
    description: '數學B科目檢定標準',
    validValues: ['前標', '頂標', '均標', '後標', '底標', '--', 'A']
  },
  {
    fieldName: 'social_requirement',
    displayName: '社會檢定標準',
    category: 'screening',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['department_admissions', 'screening_subject_rules'],
    description: '社會科目檢定標準',
    validValues: ['前標', '頂標', '均標', '後標', '底標', '--', 'A']
  },
  {
    fieldName: 'science_requirement',
    displayName: '自然檢定標準',
    category: 'screening',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['department_admissions', 'screening_subject_rules'],
    description: '自然科目檢定標準',
    validValues: ['前標', '頂標', '均標', '後標', '底標', '--', 'A']
  },
  {
    fieldName: 'english_listening_requirement',
    displayName: '英聽檢定標準',
    category: 'screening',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['department_admissions', 'screening_subject_rules', 'special_requirements'],
    description: '英聽檢定標準（A/B/C/F）',
    validValues: ['A', 'B', 'C', 'F', '--']
  },
  {
    fieldName: 'screening_multiplier',
    displayName: '篩選倍率',
    category: 'screening',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['screening_subject_rules'],
    description: '特定科目的篩選倍率（1-20，不得與招生名額混用）',
    minValue: 1,
    maxValue: 20
  },
  {
    fieldName: 'screening_order',
    displayName: '篩選順序',
    category: 'screening',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['screening_subject_rules', 'screening_sequences'],
    description: '第一階段篩選的科目順序'
  },
  {
    fieldName: 'superscreen_marker',
    displayName: '超額篩選標記',
    category: 'screening',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['department_admissions'],
    description: '超額篩選標記（* 或 --，不得與檢定標準混用）',
    validValues: ['*', '--']
  },
  {
    fieldName: 'superscreen_subjects',
    displayName: '超額篩選科目',
    category: 'screening',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['department_admissions'],
    description: '超額篩選使用的科目（如 社會13, 英文15）'
  },

  // D. Second stage fields
  {
    fieldName: 'gender_requirement',
    displayName: '性別要求',
    category: 'second_stage',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['special_requirements'],
    description: '性別限制（無/男/女）',
    validValues: ['無', '男', '女']
  },
  {
    fieldName: 'second_stage_items',
    displayName: '第二階段甄試項目',
    category: 'second_stage',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['second_stage_items'],
    description: '第二階段甄試項目（如 面試, 書面審查, 術科）'
  },
  {
    fieldName: 'second_stage_weight',
    displayName: '第二階段評分權重',
    category: 'second_stage',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['second_stage_items'],
    description: '第二階段評分權重（不得與篩選倍率混用）'
  },
  {
    fieldName: 'second_stage_requirements',
    displayName: '第二階段檢定要求',
    category: 'second_stage',
    required: false,
    applicableYears: [111, 112, 113, 114],
    sourceTables: ['second_stage_items'],
    description: '第二階段檢定要求（不得與第一階段檢定標準混用）'
  },
];

// Field applicability rules: which fields apply to which field categories
export const FIELD_APPLICABILITY: Record<string, { minYear: number; maxYear: number; required: boolean }> = {
  'school_code': { minYear: 111, maxYear: 114, required: true },
  'school_name': { minYear: 111, maxYear: 114, required: true },
  'department_code': { minYear: 111, maxYear: 114, required: true },
  'department_name': { minYear: 111, maxYear: 114, required: true },
  'group_name': { minYear: 111, maxYear: 114, required: false },
  'program_type': { minYear: 111, maxYear: 114, required: true },
  'quota': { minYear: 111, maxYear: 114, required: true },
  'applicants_count': { minYear: 111, maxYear: 114, required: false },
  'first_stage_pass_count': { minYear: 111, maxYear: 114, required: false },
  'second_stage_registered_count': { minYear: 111, maxYear: 114, required: false },
  'admitted_count': { minYear: 111, maxYear: 114, required: false },
  'regular_admission_count': { minYear: 111, maxYear: 114, required: false },
  'waitlist_count': { minYear: 111, maxYear: 114, required: false },
  'final_admission_count': { minYear: 111, maxYear: 114, required: false },
  'minimum_admission_score': { minYear: 111, maxYear: 114, required: false },
  'chinese_requirement': { minYear: 111, maxYear: 114, required: false },
  'english_requirement': { minYear: 111, maxYear: 114, required: false },
  'math_a_requirement': { minYear: 111, maxYear: 114, required: false },
  'math_b_requirement': { minYear: 111, maxYear: 114, required: false },
  'social_requirement': { minYear: 111, maxYear: 114, required: false },
  'science_requirement': { minYear: 111, maxYear: 114, required: false },
  'english_listening_requirement': { minYear: 111, maxYear: 114, required: false },
  'screening_multiplier': { minYear: 111, maxYear: 114, required: false },
  'screening_order': { minYear: 111, maxYear: 114, required: false },
  'superscreen_marker': { minYear: 111, maxYear: 114, required: false },
  'superscreen_subjects': { minYear: 111, maxYear: 114, required: false },
  'gender_requirement': { minYear: 111, maxYear: 114, required: false },
  'second_stage_items': { minYear: 111, maxYear: 114, required: false },
  'second_stage_weight': { minYear: 111, maxYear: 114, required: false },
  'second_stage_requirements': { minYear: 111, maxYear: 114, required: false },
};

// Field status enum (must match P9.9)
export type FieldStatus = 
  | 'verified' 
  | 'extracted' 
  | 'missing_source' 
  | 'not_collected' 
  | 'ocr_failed' 
  | 'manual_review' 
  | 'not_applicable' 
  | 'unknown';

export const FIELD_STATUSES: FieldStatus[] = [
  'verified', 'extracted', 'missing_source', 'not_collected', 
  'ocr_failed', 'manual_review', 'not_applicable', 'unknown'
];

// Source weight for completeness score calculation
export const SOURCE_WEIGHTS: Record<string, number> = {
  'official': 1.0,
  'university': 0.8,
  'third_party': 0.6,
  'research_only': 0.3,
};

// Verification weight for completeness score calculation
export const VERIFICATION_WEIGHTS: Record<FieldStatus, number> = {
  'verified': 1.0,
  'extracted': 0.7,
  'manual_review': 0.3,
  'missing_source': 0.0,
  'not_collected': 0.0,
  'ocr_failed': 0.0,
  'not_applicable': 0.0,
  'unknown': 0.0,
};

// Import acceptance thresholds per field category
export const IMPORT_THRESHOLDS: Record<string, { minVerifiedPlusExtracted: number; blockImport: boolean }> = {
  'school_code': { minVerifiedPlusExtracted: 1.0, blockImport: true },
  'school_name': { minVerifiedPlusExtracted: 0.95, blockImport: false },
  'department_code': { minVerifiedPlusExtracted: 1.0, blockImport: true },
  'department_name': { minVerifiedPlusExtracted: 0.95, blockImport: false },
  'program_type': { minVerifiedPlusExtracted: 1.0, blockImport: true },
  'quota': { minVerifiedPlusExtracted: 0.90, blockImport: false },
  'chinese_requirement': { minVerifiedPlusExtracted: 0.70, blockImport: false },
  'english_requirement': { minVerifiedPlusExtracted: 0.70, blockImport: false },
  'math_a_requirement': { minVerifiedPlusExtracted: 0.70, blockImport: false },
  'math_b_requirement': { minVerifiedPlusExtracted: 0.70, blockImport: false },
  'social_requirement': { minVerifiedPlusExtracted: 0.70, blockImport: false },
  'science_requirement': { minVerifiedPlusExtracted: 0.70, blockImport: false },
  'english_listening_requirement': { minVerifiedPlusExtracted: 0.70, blockImport: false },
  'screening_multiplier': { minVerifiedPlusExtracted: 0.50, blockImport: false },
  'screening_order': { minVerifiedPlusExtracted: 0.30, blockImport: false },
  'superscreen_marker': { minVerifiedPlusExtracted: 0.30, blockImport: false },
  'superscreen_subjects': { minVerifiedPlusExtracted: 0.30, blockImport: false },
  'gender_requirement': { minVerifiedPlusExtracted: 0.30, blockImport: false },
  'second_stage_items': { minVerifiedPlusExtracted: 0.00, blockImport: false },
  'second_stage_weight': { minVerifiedPlusExtracted: 0.00, blockImport: false },
  'second_stage_requirements': { minVerifiedPlusExtracted: 0.00, blockImport: false },
  'applicants_count': { minVerifiedPlusExtracted: 0.00, blockImport: false },
  'first_stage_pass_count': { minVerifiedPlusExtracted: 0.00, blockImport: false },
  'second_stage_registered_count': { minVerifiedPlusExtracted: 0.00, blockImport: false },
  'admitted_count': { minVerifiedPlusExtracted: 0.00, blockImport: false },
  'regular_admission_count': { minVerifiedPlusExtracted: 0.00, blockImport: false },
  'waitlist_count': { minVerifiedPlusExtracted: 0.00, blockImport: false },
  'final_admission_count': { minVerifiedPlusExtracted: 0.00, blockImport: false },
  'minimum_admission_score': { minVerifiedPlusExtracted: 0.00, blockImport: false },
};

// Check constraint valid values for requirement fields
export const VALID_CHECK_STANDARDS = ['前標', '頂標', '均標', '後標', '底標', '--', 'A'];
export const VALID_ENGLISH_LISTENING = ['A', 'B', 'C', 'F', '--'];
export const VALID_GENDER = ['無', '男', '女'];
export const VALID_SUPERSCREEN_MARKER = ['*', '--'];

// Get field definition by name
export function getFieldDefinition(fieldName: string): FieldDefinition | undefined {
  return FIELD_DEFINITIONS.find(f => f.fieldName === fieldName);
}

// Get all field names
export function getAllFieldNames(): string[] {
  return FIELD_DEFINITIONS.map(f => f.fieldName);
}

// Get fields by category
export function getFieldsByCategory(category: string): FieldDefinition[] {
  return FIELD_DEFINITIONS.filter(f => f.category === category);
}

// Check if a field is applicable for a given year
export function isFieldApplicable(fieldName: string, year: number): boolean {
  const rule = FIELD_APPLICABILITY[fieldName];
  if (!rule) return false;
  return year >= rule.minYear && year <= rule.maxYear;
}

// Check if a value is valid for a field
export function isValidFieldValue(fieldName: string, value: string | null): boolean {
  if (value === null || value === undefined || value === '') return true; // NULL is allowed
  
  const def = getFieldDefinition(fieldName);
  if (!def || !def.validValues) return true; // No constraint defined
  
  return def.validValues.includes(value);
}

// Check if a numeric value is in valid range
export function isValidNumericRange(fieldName: string, value: number | null): boolean {
  if (value === null || value === undefined) return true;
  const def = getFieldDefinition(fieldName);
  if (!def) return true;
  if (def.minValue !== undefined && value < def.minValue) return false;
  if (def.maxValue !== undefined && value > def.maxValue) return false;
  return true;
}

// Calculate completeness score
export function calculateCompletenessScore(
  fieldStatus: FieldStatus,
  sourceType: string,
  confidence: number
): number {
  const sourceWeight = SOURCE_WEIGHTS[sourceType] || 0.3;
  const verificationWeight = VERIFICATION_WEIGHTS[fieldStatus] || 0.0;
  const confidenceFactor = Math.max(0, Math.min(1, confidence / 100));
  return Math.round(100 * sourceWeight * verificationWeight * confidenceFactor * 100) / 100;
}

// Check import eligibility for a field
export function checkImportEligibility(
  fieldName: string,
  verifiedPlusExtractedRatio: number
): { eligible: boolean; threshold: number; blockImport: boolean } {
  const threshold = IMPORT_THRESHOLDS[fieldName];
  if (!threshold) return { eligible: true, threshold: 0, blockImport: false };
  
  const eligible = verifiedPlusExtractedRatio >= threshold.minVerifiedPlusExtracted;
  return { eligible, threshold: threshold.minVerifiedPlusExtracted, blockImport: threshold.blockImport };
}
