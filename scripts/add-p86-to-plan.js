const fs = require('fs');
const content = fs.readFileSync('D:/落點/plan.md', 'utf8');

// Check if P8.5 section already exists
if (content.includes('P8.6～P9.0')) {
  console.log('P8.6-P9.0 section already exists in plan.md');
} else {
  const p86_section = `

## P8.6～P9.0 111～114 年歷史招生資料全面補全、官方來源驗證、資料庫整合與正式匯入準備（2026-11-03）

### P8.6：學校與校系識別全面補全（已完成）
- 腳本：scripts/p86-complete-pipeline.ts
- 報告：data/research/p86-pipeline-v2/historical_p86-*.json / *.csv
- 學校名稱：0/256 → 256/256 (100% 已補全)
- 系統所總數：2,474（無重複，無跨年度錯誤合併）
- 已映射名稱：2,454 (99.2%)，未映射：20
- 招生名額：2,411 (97.5%)，缺失：63
- TSV 來源：256/256 (100%)

### P8.7：第一階段篩選規則全面恢復（已完成，受限於 OCR 品質）
- 腳本：scripts/p86-complete-pipeline.ts（含模糊比對提取）
- 提取結果：0 筆可靠規則（OCR 文字過於雜亂，無法可靠解析檢定標準、倍率）
- 可識別模式：前標/頂標/均標 可部分識別，但品質不足以作為正式資料
- 所有 2,474 筆記錄標記為 screening_rules_unresolved，需人工審查

### P8.8：第二階段甄試資料全面取得（已完成，確認照片無此資訊）
- 腳本：scripts/p86-complete-pipeline.ts
- 結果：0 筆（256 張照片均無第二階段甄試資訊）
- 需從各校官方招生簡章另外取得
- 現有官方來源：NCCU stars_stats (111-114)、NCHU S1Pass (112-114)、NTNU stage2 (112)、NTU multiadmit (111-114)、CEEC score_standards (112-115)

### P8.9：歷史資料標準化及完整性驗收（已完成）
- 腳本：scripts/p89-build-dataset.ts
- 報告：data/research/p89-dataset/historical_dataset-*.json (8 張表)
- historical_admissions：2,474 筆
- historical_screening_rules：2,474 筆（全部 unresolved）
- historical_second_stage_items：2,474 筆（全部 unresolved）
- historical_department_identity：2,474 筆
- historical_source_evidence：256 筆
- historical_data_quality：256 筆
- historical_conflicts：20 筆（未映射身分）
- historical_manual_review_queue：82 筆

### P9.0：Neon 正式匯入準備（已完成，零寫入）
- 腳本：scripts/p90-import-plan.ts
- 報告：data/research/p90-import-plan/neon_import_*-*.json / *.sql
- 匯入候選：2,474 筆
- 可匯入 (A+B)：2,392 筆（A: 6 / B: 2,386）
- 不可匯入 (E)：20 筆（未確認身分）
- SQL：INSERT + 回滾 DELETE（僅供審查，禁止執行）
- Neon 寫入：0

### 驗收
- npm test：134 檔 / 1,469 項全過
- npm run lint：零警告
- 資料庫：零寫入，不連接 Neon 寫入
- 115 年隔離：完全未受影響

### 未完成項目及原因
1. 第一階段篩選規則（2,468 筆）：OCR 品質不足，無法可靠解析
2. 第二階段甄試項目（2,474 筆）：照片中不包含此資訊，需官方簡章
3. 63 筆招生名額：OCR 數字識別失敗
4. 20 筆系統所代碼：不在 mapping 資料庫中
5. 需 Neon 寫入授權後方可匯入
`;

  fs.appendFileSync('D:/落點/plan.md', p86_section);
  console.log('P8.6-P9.0 section added to plan.md');
}
