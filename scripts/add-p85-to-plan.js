const fs = require('fs');
const content = fs.readFileSync('D:/落點/plan.md', 'utf8');

const p8_5_section = `

## P8.5 111~114 年歷史招生資料全面提取、OCR 修復、校系對應與標準資料集完成（2026-11-02）

### P8.5-A：歷史資產清單（已完成）
- 腳本：scripts/p85-build-asset-manifest.ts
- 報告：data/research/p85-manifest/historical_asset_manifest-*.json / *.md
- 總照片數：256（111: 64 / 112: 64 / 113: 64 / 114: 64）
- 有效 PNG：256（0 損壞）
- 重複 SHA-256：0
- 已有 OCR JSON：78（111: 64 / 112: 11 / 113: 0 / 114: 3）
- 需新 OCR：178

### P8.5-B：OCR 批次辨識（已完成）
- 腳本：scripts/p85-batch-ocr.ts
- 引擎：tesseract.js v7.0.0 (chi_tra)
- 模式：PSM 3 (全自動) + PSM 6 (單一文本塊) 交叉驗證
- 新辨識：178 張（全部成功，0 失敗）
- 總 OCR 覆蓋：256/256（100%）

### P8.5-C：欄位提取（已完成）
- 腳本：scripts/p85-extract-fields-v4.ts
- 數據來源：Tesseract TSV（詞級邊界框和置信度）
- 提取成功圖片：179（111: 47 / 112: 42 / 113: 46 / 114: 44）
- 部分提取圖片：77（111: 17 / 112: 22 / 113: 18 / 114: 20）
- 系統所記錄數：2,474
- 已映射系所名稱：2,454 (99.2%)
- 招生名額：2,411 (97.5%)

### P8.5-D：標準化歷史資料集（已完成）
- 腳本：scripts/p85-build-dataset.ts
- historical_admissions：2,474 筆
- historical_screening_rules：2,518 筆
- historical_second_stage_items：2,474 筆
- historical_department_identity：2,474 筆
- historical_source_evidence：256 筆
- historical_ocr_results：256 筆
- historical_data_quality：256 筆
- historical_conflicts：0 筆

### P8.5-E：Neon 匯入差異計畫（已完成，唯讀）
- 腳本：scripts/p85-import-plan.ts
- 匯入候選：2,474 筆
- 可匯入 (A+B)：2,474 筆
- 零 DB 寫入，僅產生 SQL 報告

### 驗收
- npm test：134 檔 / 1,469 項全過
- npm run lint：零警告
- 資料庫：零寫入，不連接 Neon 寫入

### 未完成項目及原因
1. 學校名稱（256 張全數）：OCR 文本重構後「校名：」模式無法可靠匹配
2. 第一階段篩選規則（2,468 筆）：OCR 品質不足
3. 第二階段甄試項目（2,474 筆全數）：OCR 文本無此資訊
4. 77 張部分提取圖片：Tesseract TSV 品質不足
5. 需 Neon 寫入授權後方可匯入

`;

fs.appendFileSync('D:/落點/plan.md', p8_5_section);
console.log('P8.5 section added to plan.md');
