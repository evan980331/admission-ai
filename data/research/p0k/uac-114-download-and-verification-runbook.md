# P0-K：人工下載步驟與唯讀驗收規格（research_only，2026-10-18）

> 本檔為**尚未執行**的操作規格。下載與檢查均**未執行**。
> 政策前提：`uac.edu.tw/robots.txt` 未授予任何用途權利（僅 content-signals 前言，
> 無任何 directive、無 signal 值）→ **人工下載、逐檔、不批次、不自動**。

## A. 人工下載步驟（操作者執行，一次一檔）

前置：使用者**明文核准**下載清單（`uac-114-file-inventory.md` §6）後才進行。

1. 建立目錄（若尚未存在）：`data/raw/official/114/distribution/`
   - 一律置於 `data/raw/official/<year>/<pipeline>/`，與既有
     `114/apply-sieve`、`115/application` 並列，不混放。
2. 以**操作者自己的瀏覽器**開啟官方頁（不得使用腳本、代理、headless 批量）：
   - `https://www.uac.edu.tw/downloads.htm`（114 區塊為對應項次）
   - `https://www2.uac.edu.tw/uac114_note/`（count.xlsx）
   - `https://www.uac.edu.tw/`（114_dept_upd.pdf）
3. 逐檔「另存」，檔名沿用官方檔名（`114_04.pdf`、`114_05.pdf`、`114_12.pdf`、
   `count.xlsx`、`114_dept_upd.pdf`），**不得改寫內容**。
4. 每檔立即產生同名 metadata：`data/raw/official/114/distribution/<file>.meta.json`
   ```json
   {
     "source_name": "uac-114-distribution",
     "source_type": "official",
     "document_title": "114學年度大學分發入學各系組最低錄取分數及錄取人數一覽表",
     "source_url": "https://www.uac.edu.tw/114data/114_04.pdf",
     "link_source_page": "https://www.uac.edu.tw/downloads.htm",
     "academic_year": "114",
     "pipeline": "distribution",
     "retrieval_method": "manual_browser_download",
     "retrieved_at": "<UTC ISO8601，操作者實際下載時刻>",
     "sha256": "<對實際檔案計算>",
     "byte_size": 0,
     "content_type": "application/pdf",
     "human_verified": false,
     "verified_by": null,
     "verified_at": null,
     "notes": ""
   }
   ```
   **禁止**填入未實際計算之 SHA 或虛構時間（缺值寫 `null` 並於 `notes` 記錄原因）。
5. 開啟每檔確認**文件標題與 114 學年度相符**；不相符即停止並回報，不得自行修正。
6. 下載完成後停止，等待唯讀檢查階段授權（本規格 B）。

## B. 唯讀驗收規格（檢查器設計；fail-closed；**不寫 Neon**）

工具建議：`scripts/p0k-verify-uac114.ts`（唯讀、離線、僅讀 `data/raw/...` 與 metadata，
**不含任何 DB 連線字串**）。測試：`tests/p0k-uac114-verifier.test.ts`
（以合成 fixture 覆蓋每條規則，fixture 一律 `research_only` 標記）。

### V1 檔案存在與大小
- 目標檔 5 份全數存在；`byte_size > 0`；大小與 metadata 相符（差異 0）。
- 任一缺檔 → FAIL，列缺失清單。

### V2 格式
- `.pdf` → 副檔名與 magic bytes `%PDF-` 一致。
- `.xlsx` → ZIP magic `PK\x03\x04`，且內含 `xl/workbook.xml`。
- 不允許「副檔名為 pdf 實為 HTML 錯誤頁」→ 必須比對 magic bytes。

### V3 SHA-256
- 對實際檔案重算 SHA-256，與 metadata 一致。
- 不一致 → FAIL（視為來源檔已變更或下載損毀），**不得**以覆寫 metadata 掩蓋。

### V4 來源 metadata 完整性
必填：`source_name`、`source_type='official'`、`document_title`、`source_url`、
`academic_year='114'`、`retrieval_method`、`retrieved_at`、`sha256`、`byte_size`。
任一缺漏 → FAIL。`source_url` 必須落在 `uac.edu.tw` / `www2.uac.edu.tw` 白名單。

### V5 頁數／工作表
- PDF：記錄頁數（供人工抽樣定位），並與同型年度對照（114_04 預期 ≳ 數十頁；
  僅記錄實際值，不設推測門檻）。
- XLSX：列出工作表名稱與各表列數（`count.xlsx` 之工作表結構＝本輪 unknown，
  解析後**先回報**再決定後續，不預設欄位）。
- 記錄結果寫入 `data/research/p0k/uac-114-file-report.json`（研究資料，非 DB）。

### V6 欄位核對（人工抽樣）
- 每份 PDF 抽 **10 列**（首 3、末 3、隨機 4），逐欄對照文件原頁截圖。
- 欄位清單以「同型年度（112/113/115）公開索引所示」為**預期**：
  系組代碼／校名／系組名／採計及加權／錄取人數(含外加)／普通生錄取分數／
  同分參酌／原住民・退伍軍人・僑生・蒙藏生・派外子女 錄取分數。
- 任一欄位與實際不符 → 停止並回報，**不得自行修正**。

### V7 筆數與缺漏
- `count.xlsx` 系組數 vs `114_04.pdf` 系組列數 vs `114_05.pdf` 系組列數：
  差異 > 2% → FAIL 並回報差額（允許口徑差異存在，但必須**明示**而非抹平）。
- 缺漏率統計分開輸出：`not_admitted`（`-----`）／空白／未知／真實 0。

### V8 `-----`／空白／0 嚴格分離
| 來源寫法 | 內部狀態 | 允許值 |
|---|---|---|
| `-----`（5 個以上連字號） | `missing_reason='no_admission'` | `observed_value = NULL` |
| 空白儲存格 | `observation_status='missing_unknown'` | `NULL` |
| `0` | 真實 0 | `0` |
- 檢查器斷言：**`0` 與 `NULL` 永不合併**；任何把 `-----` 轉為 `0` 的路徑 → FAIL。
- 另需斷言：規則面欄位（最低登記標準、檢定標準、倍率）**不得**出現在結果表。

### V9 重複與跨年鍵
- 鍵：`(academic_year, dept_group_code_raw)` 唯一；重複 → FAIL（列出全部重複鍵）。
- 跨年（引入 113 檔案後）：`dept_group_code_raw` 未在跨年對照表出現者 → FAIL；
  `mapping_basis='manual'` 未附 `reviewed_by`／`reviewed_at` → FAIL。

### V10 TEST 種子隔離
- 斷言來源目錄內不存在 `source_type='research_only'` 之 metadata。
- 斷言解析產物中 `historical_results` 既有 TEST 列（`114／TEST-TPU／TEST-CS`）
  未被讀取、覆寫或合併；TEST 一律以 `research_only` 標記隔離。
- 若解析結果出現任何 `research_only` 或 TEST 識別字串 → FAIL。

### V11 DB 隔離（硬性）
- 檢查器**不得** import 任何 DB client、不得出現環境變數讀取、不得執行 SQL。
- 以靜態檢查斷言：腳本內無 `DATABASE_URL`／`postgres`／`INSERT`／`UPDATE`／`DELETE` 字樣。
- 輸出僅為研究資料檔（`data/research/p0k/*.json`），不經 `data_import_runs`。

## C. 通過後的下一步（**須另行授權**）

1. 唯讀解析 → 產出 `data/processed/uac/114/*.json`（標準化，不入庫）。
2. 獨立檢查器（V1–V11）全數 PASS → 提出匯入草案 SQL（**仍不寫入 Neon**）。
3. 匯入需另案授權並建立 `source_documents` / `program_identifier_mappings` /
   `admission_outcome_observations`（設計見
   `data/research/p5j/model-targets-and-data-architecture.md` C 節）。

## D. 停止條件（任一成立即停止並回報，不得自行推定）

1. 下載被拒／403／需驗證碼 → 停止，不繞過。
2. 檔案標題與 114 年度不符 → 停止。
3. SHA 重算不一致 → 停止，不覆寫 metadata。
4. 欄位與預期不符（V6） → 停止，不自行修正數值。
5. `-----` 被誤判為 0 的需求出現 → 停止，回報缺漏語意問題。
6. `114_12.pdf` 經查為年度層級（非系組層級）→ 停止回報「分母不可得」，
   不得以代理指標冒充錄取率。
7. 出現需要修改正式程式或 migration 才能完成的下一步 → 停止，另開任務。
8. 任何要求自動化／批次下載的指示 → 與 robots 政策衝突，停止並回報。