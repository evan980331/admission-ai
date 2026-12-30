## P7.7 歷史校系身分複核、來源證據驗證與人工審查工作台（已完成，2026-10-29；唯讀，research_only）

### 目標
將 P7.6 發現的異常轉化為可持續使用、具來源證據、可追蹤狀態的人工複核流程。不修改正式招生資料、正式校系 mapping 或歷史招生規則；所有複核結論僅為待核准修正建議。

### 複核工作流實作（重用既有架構）
- 核心模組：`src/data/historical/p77-review-store.ts`（file-backed，append-only，無 DB，無 Neon）
- 建置腳本：`scripts/p76-build-review-queue.ts`（從 P7.5 異常 JSON 建立複核佇列）
- CLI 腳本：`scripts/p77-review.ts`（list / get / submit / stats）
- 決定檔：`data/research/p77/review-decisions.json`
- 佇列檔：`data/research/p77/p77-review-queue.json`
- 報告：`data/research/p77/p77-review-queue-report.md`

### 複核狀態（7 種）
`pending` → `in_review` → `confirmed_issue` / `confirmed_valid` / `needs_more_evidence` / `unresolvable`；`any → superseded`。
動作：`start_review`、`confirm_issue`、`confirm_valid`、`needs_evidence`、`mark_superseded`。
每筆複核保留：reviewId、問題類型、年度／學校／科系／管道、原始與候選識別碼、欄位、原始值／候選值、來源檔案／URL／SHA-256、觸發規則、推理、支持／反證、狀態、審查結論、審查者、建立／更新時間、處置建議、是否需第二次審查、歷史紀錄。

### 第一批：89 筆校系身分衝突（identity_conflict，高優先級）
- 來源：P7.6 identifier_conflict（修正後僅 89 筆為真實非 null 名稱差異；2,034 筆為歷史名稱 null 的誤判已移除）
- 每筆包含：歷史系所代碼、115 年候選系所代碼、名稱差異、原始來源、SHA-256、人工確認狀態
- 結果：89 筆皆為待人工確認的代碼重編／更名候選，不得自動加入正式 mapping

### 第二批：13 筆年度內部一致性問題（internal_consistency，高優先級）
- 來源：P7.6 internal_consistency_issue（priority=high）
- 每筆包含：觸發規則、涉及欄位、原始值、115 年對照值、來源檔案、可否透過程式確認

### 第三批：2,504 筆 OCR 疑似錯誤（ocr_suspected_error）
- 來源：P7.6 經過正規化差異剔除後剩餘的真實可疑（約 3,065 筆縮寫／全半width格式差異已重分類為 insufficient_evidence）
- 每筆包含：OCR 原文、結構化值、來源照片 SHA、照片可用率、需回查原始照片

### 第四批：663 筆跨年度規則差異（cross_year_rule_change）
- 來源：P7.6 cross_year_rule_change（全部為 114 對 115 年的合理年度規則變動）
- 每筆保留為待審查差異，不得自動判錯、不得以 115 年值覆寫歷史值

### 統計結果（以 72,211 筆原始異常、68,521 筆唯一 anomalyId 為準）
| 項目 | 數量 |
|------|------|
| 原始異常筆數 | 72,211 |
| 去重後唯一異常 | 68,521 |
| 需要人工複核 | 5,300 |
| 高優先級 | 102（89 識別碼衝突＋13 內部一致性） |
| 中優先級 | 5,607 |
| 低優先級 | 62,812 |
| 來源不足（insufficient_evidence）| 62,812 |

### 限制
- 111–113 third_party 來源結構化欄位幾乎全空，跨年度規則比較僅能在 114↔115 重疊欄位進行
- 複核結論不得直接等同於正式資料修改；confirmed_issue 僅產生待核准修正建議
- 不連接 Neon，不執行資料庫寫入
- 仍不具備訓練可靠錄取機率模型的條件（無考生條件×結果配對標籤）

### 測試
- `tests/p77-review-store.test.ts`：29 項測試（去重、來源分離、多候選、缺名稱語義、OCR 格式差異、跨年度規則不判錯、狀態轉移、歷史保留、處置分離、統計一致性、可重現性、缺失資訊標示）
- 全量測試：131 檔／1,439 項全過；typecheck 0 error；lint 零警告；build 通過