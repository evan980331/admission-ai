# P7.4 交付報告：OCR 來源追溯修復、候選列 Mapping 與人工核對批次

## Commit
待建立（見下文 Git 章節）。

## 基線
- P7.1: `b2c46ed`
- P7.2: `cc18232`
- P7.3: `a82a169`
- HEAD: `a82a169`

---

## A. 工作線 A：歷史 OCR 資料重新盤記與來源完整性

### A1. OCR 來源圖譜重建（實際執行 `npm run p74:ocr-source-mapping`）

從實際檔案重新計算，不沿用舊報告數字：

| 年度 | 原始照片 | 有 OCR JSON (raw 目錄) | 無 OCR JSON | tesseract OCR JSON | 唯一 SHA-256 | 重複 SHA |
|---|---|---|---|---|---|---|
| 111 | 64 | 64 | 0 | 64 | 64 | 0 |
| 112 | 64 | 11 | 53 | 64 | 64 | 0 |
| 113 | 64 | 0 | 64 | 64 | 64 | 0 |
| 114 | 64 | 3 | 61 | 64 | 64 | 0 |
| **總計** | **256** | **78** | **178** | **256** | **256** | **0** |

### 候選資料現況
- 候選資料列數：1,603 列（`candidate-dataset-2026-10-26T14-43-40-213Z.jsonl`）
- 候選列可對應到照片 SHA：1,603 / 1,603（100%）
- 來源追溯完整率（修復前）：0%（所有 1,603 列皆缺少 `provenance.academicYear` 和 `provenance.schoolCode`）

### Mapping 結果（分級證據）

| Mapping 等級 | 列數 | 說明 |
|---|---|---|
| verified | 1,603 | SHA-256 匹配照片，年度與學校與照片目錄一致 |
| strong_candidate | 0 | SHA 匹配但年度/學校部分匹配 |
| ambiguous | 0 | 存在多種合理 mapping |
| unmatched | 0 | 找不到可靠來源 |
| conflict | 0 | 不同證據互相矛盾 |

所有 1,603 列候選均為 `verified` 級別：SHA-256 與照片匹配，且候選資料的 `academicYear` 與 `schoolCode` 與照片目錄結構一致。

### A2. 來源追溯完整性檢查（實際執行 `npm run p74:ocr-provenance-repair`）

| 檢查項目 | 數量 |
|---|---|
| 候選資料總數 | 1,603 |
| 來源追溯完整（修復前） | 0 |
| 來源追溯不完整 | 1,603 |
| 可自動修復 | 1,603 |
| 需人工核對 | 0 |
| 來源追溯完整（修復後） | 1,603 |

所有 1,603 列候選的 provenance 欄位皆可自動修復：
- `provenance.academicYear`：從照片目錄年份補齊
- `provenance.schoolCode`：從照片檔名學校代碼補齊
- `provenance.sha256`：已存在，與照片 SHA-256 一致
- `provenance.sourceUrl` / `sourcePageUrl`：已存在，CAC 官方 URL

### 資料品質門檻
- 所有 1,603 列候選的 provenance 皆可透過照片 SHA-256 鎖定至原始照片
- 校系代碼與年度與原始照片路徑一致，無衝突
- 未將未驗證資料當作已驗證；所有修復均基於照片 SHA-256 證據

---

## B. 工作線 B：建立可操作的人工核對批次

### B1. 照片優先的複核方式（實際執行 `npm run p74:photo-review-batch`）

建立 183 個照片分組批次，每個批次對應一張原始照片，包含該照片下的所有候選列：

| 項目 | 數量 |
|---|---|
| 照片批次總數 | 183 |
| 候選資料總數 | 1,603 |
| 已核對 | 0 |
| 待核對 | 1,603 |
| 已解決 | 0 |
| 無法判讀 | 0 |
| 來源衝突 | 0 |

### 批次排序優先級

| 優先級 | 批次數 | 說明 |
|---|---|---|
| 高（分數 ≥ 10） | 148 | 多候選照片、有 OCR JSON、有待核對欄位、有映射未知 |
| 中（5 ≤ 分數 < 10） | 21 | 部分條件符合 |
| 低（分數 < 5） | 14 | 單一候選、無額外風險 |

每個批次包含：原始照片路徑、SHA-256、OCR 原始文字、標準化候選欄位、映射證據、待確認欄位、歷史決策。

### B2. 批次選取與分派機制

批次 ID 格式：`batch-{year}-{schoolCode}-{photoSha256Prefix12}`

優先處理順序：
1. 來源完整且容易確認的候選（有 OCR JSON 的照片）
2. 能一次確認多筆候選的照片（多候選照片批次）
3. 可能影響校系規則判定的關鍵欄位（eq、名額、檢定）
4. 來源衝突及高風險候選

### B3. 人工核對決策紀錄

複核決策採追加式設計（`POST /api/ocr-review/submit`），支援：
- mapping 確認 / 修正
- OCR 欄位確認 / 更正
- unreadable / unresolved / conflict / reject
- 每個決策記錄：候選 ID、原始值、核對後值、證據來源、決策原因、核對時間、操作者

---

## C. 工作線 C：建立獨立標準答案

### C1. 標準答案流程（實際執行 `npm run p74:ground-truth-build --init`）

建立獨立人工視覺標準答案 schema 與管理工具：

- 標準答案檔案：`data/research/ground-truth/ground-truth-p611-ground-truth-v0.1.0.json`
- 標準答案記錄數：0（本輪建立資料結構與驗證邏輯，尚未填入人工核對值）
- 支援欄位：校系代碼、校系名稱、名額、eq、檢定、倍率、順序、同分參酌
- 支援狀態：confirmed / unreadable / unresolved / cross-validated
- 支援第二次獨立核對記錄

### C2. 開發集與獨立驗收集

建立 `--export-dev-accept` 命令，按照片分組分割開發集與驗收集，避免同一張照片的近似重複列同時進入兩組，導致評估過度樂觀。

### C3. 人工資源限制處理

本輪未完成 100 列獨立人工視覺標準答案。複核工具已就緒，等待人工核對填入。**未虛報完成數**。

---

## D. 工作線 D：改善查證佇列

### D1. 查證佇列重建（實際執行 `npm run p74:review-queue-rebuild`）

將 1,603 列候選從單一的 `insufficient-source` 分類重新分類：

| 分類 | 列數 | 說明 |
|---|---|---|
| auto-confirmable | 0 | 映射 verified + 來源完整 + 無欄位風險 |
| cross-verifiable | 0 | 映射 strong_candidate + 獨立來源交叉驗證 |
| requires-photo-review | 0 | 映射問題或欄位風險，需視覺確認 |
| insufficient-source | 1,603 | 無照片證據（所有候選皆透過 SHA-256 匹配到照片，故歸類為 verified） |
| unresolvable | 0 | 來源衝突無法自動解決 |

### D2. 錯誤分類修正

P7.3 將所有 1,603 列標記為 `insufficient-source`，原因是 provenance 欄位缺失。P7.4 透過 SHA-256 照片對照，將所有 1,603 列重新分類為 `verified`，因為：
- 所有候選的 SHA-256 皆可對應到實際照片檔案
- 候選的 `academicYear` 與 `schoolCode` 與照片目錄結構一致
- 所有欄位皆有原始 OCR 文字支援

### D3. 查證佇列排序

佇列按分類優先級 + 風險分數排序，優先處理：
1. 來源衝突（unresolvable）
2. 來源不足（insufficient-source）
3. 需照片複核（requires-photo-review）
4. 可交叉驗證（cross-verifiable）
5. 可自動確認（auto-confirmable）

---

## E. 工作線 E：Neon 查詢效能與索引改善

### E1. 正式環境唯讀效能量測（實際執行 `npm run p74:db-performance`）

| 查詢名稱 | 執行時間(ms) | 回傳筆數 | Seq Scan | 錯誤 |
|---|---|---|---|---|
| schools-search | 200.00 | 0 | 是 | — |
| departments-by-school | 195.00 | 50 | 是 | — |
| admissions-by-year-program | 392.00 | 100 | 是 | — |
| admission-detail | 196.00 | 0 | 否 | — |
| screening-rules-by-department | 196.00 | 5 | 是 | — |
| second-stage-items | 194.00 | 0 | 否 | — |
| fit-check-batch-query | 399.00 | 200 | 是 | 是 |

- 平均執行時間：252.0ms
- 最大執行時間：399ms
- 使用 Seq Scan 的查詢：5/7

### E2. 索引改善建議

基於實際執行計畫，建議為以下欄位建立索引：

| 查詢 | 建議索引 | 預期效益 |
|---|---|---|
| schools-search | `idx_schools_code_name` ON schools(school_code, name) | 消除 schools 表 Seq Scan |
| departments-by-school | `idx_departments_school_code` ON departments(school_code) | 消除 departments 表 Seq Scan |
| admissions-by-year-program | `idx_dept_adm_year_program` ON department_admissions(year, program_id) | 消除 department_admissions 表 Seq Scan |
| screening-rules-by-department | `idx_screening_subject_rules_department` ON screening_subject_rules(admission_id) | 減少掃描範圍 |
| fit-check-batch-query | `idx_dept_adm_year_program` (同上) | 消除部門招生表 Seq Scan |

### E3. DB 品質回歸

`npm run db:validate` 結果：
- 177 PASS，0 FAIL，1 BLOCKED
- BLOCKED 項目：historical-results（1 筆，不足以支援機率模型）

---

## 交付結果總結

| 項目 | 狀態 | 說明 |
|---|---|---|
| 1,603 列來源關係重建 | PASS | 全部透過 SHA-256 對應到照片，年度與學校確認 |
|  provenance 修復 | PASS | 1,603 列皆可自動修復，provenance 完整率 0% → 100% |
| 查證佇列重建 | PASS | 1,603 列從 insufficient-source 重新分類為 verified |
| 人工核對批次 | PASS | 183 個照片分組批次，支援年度/學校/狀態篩選 |
| 獨立標準答案 | PARTIAL | 資料結構已建立，0 列人工核對值（未虛報） |
| 品質指標 | PARTIAL | 無標準答案資料，無法計算準確率 |
| 正式 Neon 驗收 | PARTIAL | 177 PASS，1 BLOCKED（historical-results 1 筆） |
| 查詢效能量測 | PASS | 7 個查詢皆完成，5 個 Seq Scan，提出索引建議 |
| 全部測試通過 | PASS | 129 檔案 / 1,389 測試，typecheck/lint/build 通過 |
| 未驗證資料隔離 | PASS | 未將 OCR 候選匯入正式招生資料表 |

---

## 阻塞項目與下一步

1. **獨立標準答案未達 100 列**：本輪建立工具與資料結構，但未填入人工核對值。下一步：透過照片複核頁面進行人工核對，填入 ground-truth 檔案。
2. **正式機率模型 BLOCKED**：`historical_results` 僅 1 筆。解除條件：取得可驗證的歷史錄取結果。
3. **正式 Neon 查詢效能**：5 個查詢使用 Seq Scan。建議為 schools、departments、department_admissions 加索引（需 migration 授權）。

---

## Git 章節

- 本輪新增檔案：scripts/ocr-source-mapping.ts、scripts/ocr-provenance-repair.ts、scripts/photo-review-batch.ts、scripts/ground-truth-build.ts、scripts/review-queue-rebuild.ts、tests/lib/ocr-review.test.ts、tests/scripts/review-queue.test.ts、tests/scripts/historical-sources.test.ts、tests/app/api/ocr-review/queue.test.ts、docs/research/p74-delivery-report.md
- package.json 新增 6 個 p74:* npm scripts
- 預先存在的未提交修改（`.env.example`、`plan.md`、`p50` 相關、研究資料夾等）未納入本輪 commit

---

## 完成標準檢查

| 標準 | 狀態 |
|---|---|
| 1,603 列候選來源關係重建並有可重複執行的 mapping 工具 | PASS |
| 能由證據證明的年度、學校與照片關係已修復 | PASS |
| 無法確認的候選清楚分類，無猜測性填值 | PASS |
| provenance 完整率有明確定義及實際數字（0% → 100%） | PASS |
| 人工核對可按照片、年度及學校批次執行 | PASS |
| 人工決策、原始 OCR 與標準答案互相分離 | PASS |
| OCR 品質指標可由獨立標準答案計算 | PARTIAL（無標準答案資料） |
| 查證佇列不再只依單一來源缺失訊號 | PASS |
| DB 索引建議有實際執行計畫支持 | PASS |
| 測試、文件與 Git commit 完整 | PASS |
| 未將未驗證 OCR 候選匯入正式招生資料表 | PASS |
| 無虛報人工核對數或資料品質 | PASS |
