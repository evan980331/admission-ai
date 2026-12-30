## P7.6 跨年度規則差異分析器稽核（已完成，2026-10-29；唯讀，research_only）

### 目標
稽核 P7.5 跨年度規則差異分析器的統計可信度、配對邏輯、異常分類與證據品質；修正確認的程式邏輯問題，並產生可追溯的調查報告。不修改正式校系 mapping 或招生資料。

### 發現並修正的程式問題
1. anomalyId 碰撞：原 ID 僅以 `year|school|dept|channel|field|category` 雜湊，不含 diff 值，導致同一校系不同欄位差異共用 ID（3,979 組重複、16,189 筆幽靈紀錄）。修正為在雜湊中納入 diff 與 ruleTriggered，唯一 ID 等於異常筆數（餘下的 3,690 筆重複為多列資料產生的相同異常，屬合理去重）。
2. matching 單位混用：原 `totalHistoryRecords`（列數 9,913）與 `matched/noMatch/identifierConflict`（鍵數，加總 3,010）混為一談。現分離為 `totalHistoryRecords` 與 `totalHistoryKeys`，並以 `matchedKeys/noMatchKeys/identifierConflictKeys` 等鍵級計數，鍵數加總等於 `totalHistoryKeys`。
3. identifier_conflict 誤判：原以 `normName(null)` 視為不同名稱，把歷史系所名稱為 null 的 2,117 筆誤判為代碼重編（高優先級 2,123）。修正為僅以非 null 名稱比較，真實名稱差異僅剩 89 鍵（需人工確認），其餘為名稱缺漏註記（medium）或無 115 對照（insufficient_evidence）。
4. OCR 誤正率：原 5,569 筆 ocr_suspected_error 中，約 3,065 筆為解析器輸出（縮寫「社=11」／半width符號）與 OCR 原文（全名「社會11」／全width＋）的格式差異，非 OCR 誤辨。現將此類重新分類為 insufficient_evidence（低優先級），餘 2,504 筆為待照片回查的真實可疑。

### 稽核結果（修正後，以 72,211 筆異常為準）
- 類別：insufficient_evidence 66,495、ocr_suspected_error 2,504、cross_year_rule_change 663、identity_mapping_issue 2,123（其中高優先級 89）、missing_or_invalid_value 375、internal_consistency_issue 51、source_mismatch 0、field_mapping_error 0。
- 優先級：high 102（89 識別碼衝突＋13 內部一致性）、medium 5,614、low 66,495。
- 校系配對：歷史總列數 9,913、唯一識別鍵 3,010，其中確定配對鍵 2,117、無 115 對照鍵 804、真實識別碼衝突鍵 89。
- cross_year_rule_change 663 筆皆為 114 對 115 年的合理年度規則變動，非錯誤。

### 報告產出
- `data/research/p76/p76-comprehensive-report-<runId>.md`／`.json`：綜合稽核報告。
- `data/research/p76/p76-identity-conflict-summary-<runId>.md`／`.json`：識別碼衝突原因調查報告。
- 腳本：`scripts/p76-comprehensive-report.ts`、`scripts/p76-identity-conflict-summary.ts`；測試已補入 `tests/p75-cross-year-rule-diff.test.ts`（共 21 項）。

### 限制
- 111–113 third_party 來源結構化欄位幾乎全空，跨年度規則比較僅能在 114↔115 重疊欄位進行，其餘標示 insufficient_evidence，不判為錯誤。
- 114 年具備檢定／倍率，但無名額、超額篩選、同分參酌、二階項目，無法與 115 逐項比較。
- 正式校系 mapping 未變更；所有發現僅為稽核線索，需人工複核後方可採用。
- 仍不具備訓練可靠錄取機率模型的條件（無考生條件×結果配對標籤）。
