/**
 * P12.3 — 完整招生資料模型定義 (25 欄)
 *
 * 依據招生簡章表格結構，定義全部 25 個欄位與其狀態機。
 * 本模組僅供研究用資料模型定義，不寫入正式招生資料庫。
 *
 * 欄位狀態定義：
 *   recognized    - OCR 成功辨識並有有效值
 *   unrecognized  - OCR 嘗試辨識但無法取得可用值
 *   empty_verified - 原圖確認該欄位為空白（非 OCR 漏抓）
 *   not_applicable - 該欄位不適用（如無術科的校系）
 *   unmatched     - 有辨識文字但無法對應標準欄位或校系
 *   conflict      - 不同資料來源或處理階段結果不一致
 *   unknown       - 現有資料不足以判斷（預設狀態）
 */

export const FIELD_STATUS = {
  RECOGNIZED: "recognized",
  UNRECOGNIZED: "unrecognized",
  EMPTY_VERIFIED: "empty_verified",
  NOT_APPLICABLE: "not_applicable",
  UNMATCHED: "unmatched",
  CONFLICT: "conflict",
  UNKNOWN: "unknown",
};

export const FIELD_CATEGORY = {
  BASIC: "basic",
  SCREENING_STANDARD: "screening_standard",
  SCREENING_MULTIPLIER: "screening_multiplier",
  TIE_BREAK_ORDER: "tie_break_order",
  OTHER: "other",
};

/**
 * 25 欄完整定義
 *
 * 每個欄位包含：
 *   - fieldName: 資料庫欄位名稱
 *   - category: 欄位類別
 *   - label: 人類可讀標籤
 *   - description: 欄位說明
 *   - dataType: 資料類型 (text | number | boolean)
 *   - required: 是否為必填欄位
 */
export const FIELD_DEFINITIONS = [
  // A. 基本資料 (4 欄)
  {
    fieldName: "dept_code",
    category: FIELD_CATEGORY.BASIC,
    label: "校系代碼",
    description: "六位數校系代碼",
    dataType: "text",
    required: true,
  },
  {
    fieldName: "gender_requirement",
    category: FIELD_CATEGORY.BASIC,
    label: "性別要求",
    description: "男/女/無",
    dataType: "text",
    required: false,
  },
  {
    fieldName: "dept_name",
    category: FIELD_CATEGORY.BASIC,
    label: "校系名稱",
    description: "校系完整名稱",
    dataType: "text",
    required: true,
  },
  {
    fieldName: "quota",
    category: FIELD_CATEGORY.BASIC,
    label: "招收名額",
    description: "該校系招收名額數量",
    dataType: "number",
    required: true,
  },

  // B. 檢定標準 (7 欄)
  {
    fieldName: "check_國文",
    category: FIELD_CATEGORY.SCREENING_STANDARD,
    label: "國文檢定標準",
    description: "國文科檢定標準分數",
    dataType: "number",
    required: false,
  },
  {
    fieldName: "check_英文",
    category: FIELD_CATEGORY.SCREENING_STANDARD,
    label: "英文檢定標準",
    description: "英文科檢定標準分數",
    dataType: "number",
    required: false,
  },
  {
    fieldName: "check_數學A",
    category: FIELD_CATEGORY.SCREENING_STANDARD,
    label: "數學A檢定標準",
    description: "數學A科檢定標準分數",
    dataType: "number",
    required: false,
  },
  {
    fieldName: "check_數學B",
    category: FIELD_CATEGORY.SCREENING_STANDARD,
    label: "數學B檢定標準",
    description: "數學B科檢定標準分數",
    dataType: "number",
    required: false,
  },
  {
    fieldName: "check_社會",
    category: FIELD_CATEGORY.SCREENING_STANDARD,
    label: "社會檢定標準",
    description: "社會科檢定標準分數",
    dataType: "number",
    required: false,
  },
  {
    fieldName: "check_自然",
    category: FIELD_CATEGORY.SCREENING_STANDARD,
    label: "自然檢定標準",
    description: "自然科檢定標準分數",
    dataType: "number",
    required: false,
  },
  {
    fieldName: "check_英聽",
    category: FIELD_CATEGORY.SCREENING_STANDARD,
    label: "英聽檢定標準",
    description: "英語聽力科檢定標準分數",
    dataType: "number",
    required: false,
  },

  // C. 篩選倍率 (7 欄)
  {
    fieldName: "multiplier_國文",
    category: FIELD_CATEGORY.SCREENING_MULTIPLIER,
    label: "國文篩選倍率",
    description: "國文科篩選倍率",
    dataType: "number",
    required: false,
  },
  {
    fieldName: "multiplier_英文",
    category: FIELD_CATEGORY.SCREENING_MULTIPLIER,
    label: "英文篩選倍率",
    description: "英文科篩選倍率",
    dataType: "number",
    required: false,
  },
  {
    fieldName: "multiplier_數學A",
    category: FIELD_CATEGORY.SCREENING_MULTIPLIER,
    label: "數學A篩選倍率",
    description: "數學A科篩選倍率",
    dataType: "number",
    required: false,
  },
  {
    fieldName: "multiplier_數學B",
    category: FIELD_CATEGORY.SCREENING_MULTIPLIER,
    label: "數學B篩選倍率",
    description: "數學B科篩選倍率",
    dataType: "number",
    required: false,
  },
  {
    fieldName: "multiplier_社會",
    category: FIELD_CATEGORY.SCREENING_MULTIPLIER,
    label: "社會篩選倍率",
    description: "社會科篩選倍率",
    dataType: "number",
    required: false,
  },
  {
    fieldName: "multiplier_自然",
    category: FIELD_CATEGORY.SCREENING_MULTIPLIER,
    label: "自然篩選倍率",
    description: "自然科篩選倍率",
    dataType: "number",
    required: false,
  },
  {
    fieldName: "multiplier_學測科目組合",
    category: FIELD_CATEGORY.SCREENING_MULTIPLIER,
    label: "學測科目組合篩選倍率",
    description: "學測科目組合篩選倍率",
    dataType: "number",
    required: false,
  },

  // D. 同分參酌順序 (6 欄)
  {
    fieldName: "same_score_order_1",
    category: FIELD_CATEGORY.TIE_BREAK_ORDER,
    label: "同分參酌順序一",
    description: "同分參酌第一順序科目",
    dataType: "text",
    required: false,
  },
  {
    fieldName: "same_score_order_2",
    category: FIELD_CATEGORY.TIE_BREAK_ORDER,
    label: "同分參酌順序二",
    description: "同分參酌第二順序科目",
    dataType: "text",
    required: false,
  },
  {
    fieldName: "same_score_order_3",
    category: FIELD_CATEGORY.TIE_BREAK_ORDER,
    label: "同分參酌順序三",
    description: "同分參酌第三順序科目",
    dataType: "text",
    required: false,
  },
  {
    fieldName: "same_score_order_4",
    category: FIELD_CATEGORY.TIE_BREAK_ORDER,
    label: "同分參酌順序四",
    description: "同分參酌第四順序科目",
    dataType: "text",
    required: false,
  },
  {
    fieldName: "same_score_order_5",
    category: FIELD_CATEGORY.TIE_BREAK_ORDER,
    label: "同分參酌順序五",
    description: "同分參酌第五順序科目",
    dataType: "text",
    required: false,
  },
  {
    fieldName: "same_score_order_6",
    category: FIELD_CATEGORY.TIE_BREAK_ORDER,
    label: "同分參酌順序六",
    description: "同分參酌第六順序科目",
    dataType: "text",
    required: false,
  },

  // E. 其他 (1 欄)
  {
    fieldName: "practical_exam_required",
    category: FIELD_CATEGORY.OTHER,
    label: "術科考試",
    description: "是否需要參加術科考試",
    dataType: "boolean",
    required: false,
  },
];

/**
 * 取得欄位定義
 */
export function getFieldDefinition(fieldName) {
  return FIELD_DEFINITIONS.find((f) => f.fieldName === fieldName) || null;
}

/**
 * 取得所有欄位名稱
 */
export function getAllFieldNames() {
  return FIELD_DEFINITIONS.map((f) => f.fieldName);
}

/**
 * 取得指定類別的欄位名稱
 */
export function getFieldNamesByCategory(category) {
  return FIELD_DEFINITIONS
    .filter((f) => f.category === category)
    .map((f) => f.fieldName);
}

/**
 * 建立一個新的欄位記錄，預設狀態為 unknown
 */
export function createFieldRecord(fieldName, imageSha256, imagePath, bbox = null) {
  const def = getFieldDefinition(fieldName);
  return {
    fieldName,
    label: def ? def.label : fieldName,
    category: def ? def.category : FIELD_CATEGORY.OTHER,
    status: FIELD_STATUS.UNKNOWN,
    value: null,
    originalText: null,
    confidence: null,
    imageSha256,
    imagePath,
    bbox: bbox || null, // { x0, y0, x1, y1 } 原始圖片座標
    provenance: {
      sourceImageId: imageSha256,
      sourceImagePath: imagePath,
      parserVersion: "p12.1-table-locator-v1.0.0",
      capturedAt: new Date().toISOString(),
      researchOnly: true,
    },
    reviewReasons: [],
    existsInReference: null,
  };
}

/**
 * 建立一張圖片的全部 25 欄位記錄
 */
export function buildFieldRecords(imageSha256, imagePath) {
  return getAllFieldNames().map((fieldName) =>
    createFieldRecord(fieldName, imageSha256, imagePath)
  );
}

/**
 * 將欄位狀態轉換為人類可讀說明
 */
export function getStatusDescription(status) {
  const descriptions = {
    [FIELD_STATUS.RECOGNIZED]: "成功辨識並有有效值",
    [FIELD_STATUS.UNRECOGNIZED]: "OCR 嘗試辨識但無法取得可用值",
    [FIELD_STATUS.EMPTY_VERIFIED]: "原圖確認該欄位為空白",
    [FIELD_STATUS.NOT_APPLICABLE]: "該欄位不適用",
    [FIELD_STATUS.UNMATCHED]: "有辨識文字但無法對應標準欄位或校系",
    [FIELD_STATUS.CONFLICT]: "不同資料來源或處理階段結果不一致",
    [FIELD_STATUS.UNKNOWN]: "現有資料不足以判斷",
  };
  return descriptions[status] || status;
}

/**
 * 驗證欄位記錄是否完整
 */
export function validateFieldRecord(record) {
  const errors = [];
  if (!record.fieldName) errors.push("fieldName is required");
  if (!record.imageSha256) errors.push("imageSha256 is required");
  if (!Object.values(FIELD_STATUS).includes(record.status)) {
    errors.push(`invalid status: ${record.status}`);
  }
  if (record.status === FIELD_STATUS.RECOGNIZED && record.value == null) {
    errors.push("recognized field must have a value");
  }
  return errors;
}
