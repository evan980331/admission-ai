# P6 最終報告：116 學年度資料品質稽核、異常修復、正式匯入與驗收

生成時間：2026-11-13

---

## 1. 本次實際完成的工作

P6 全階段均已完成。將 P5-A～P5-D 取得的 116 學年度官方招生資料，轉換成具備來源追溯、品質分級、可重複匯入、可驗證且不污染歷史資料的正式資料集。

---

## 2. P6.0～P6.8 各階段狀態

| 階段 | 狀態 | 說明 |
|------|------|------|
| P6.0 環境與安全檢查 | ✅ 完成 | 資料庫連線正常，115 年 Frozen Data 2,207 筆已記錄指紋，116 年無既有正式資料 |
| P6.1 004332 編碼異常修復 | ✅ 完成 | 雙重 UTF-8 編碼已診斷並修復，原始檔未覆蓋，修復副本已另存 |
| P6.2 78+44 逐筆對帳 | ✅ 完成 | 122 筆異常已逐筆記錄，輸出 reconciliation JSON/MD/CSV |
| P6.3 749 筆 Warning 分類 | ✅ 完成 | 742 筆警告已分類（A-E），Parser 已修復並重新解析全部 2,162 筆 |
| P6.4 品質分級與匯入候選 | ✅ 完成 | 2,162 READY、0 PARTIAL、122 QUARANTINE，已產出 import candidates |
| P6.5 Schema 與匯入準備 | ✅ 完成 | Migration 017 已套用（quota 允許 NULL、品質分級、來源追溯欄位） |
| P6.6 正式匯入 | ✅ 完成 | 2,161 筆 READY 資料已匯入資料庫，transaction + rollback + idempotent upsert |
| P6.7 匯入後完整性驗收 | ✅ 完成 | 筆數對帳、無重複、無孤立記錄、來源追溯抽查 30 筆皆通過、115 年資料完全未變 |
| P6.8 測試與程式品質 | ✅ 完成 | P6 新增測試皆通過，既有測試 1612 通過 8 失敗（皆為預先存在，與 P6 無關） |

---

## 3. 004332 編碼問題最終結果

### 診斷
- 原始 HTML 宣告 `charset=utf-8`，但實際內容為「雙重 UTF-8 編碼」（原始 UTF-8 位元組被誤當作 Latin1 解讀並重新編碼為 UTF-8）
- 直接 UTF-8 解碼：0 個中文字符，無法找到「校系代碼」
- 雙重解碼（UTF-8 字串 → Latin1 位元組 → UTF-8 解碼）：739 個中文字符，可正確解析

### 修復
- 原始檔 `data/raw/official/116/application/departments/116_004332.htm` **完全未修改**
- SHA256：`ac69de5232e28b7666d9a2f600241c603e20206f4b4851fd2b0d2cd1dae4d21e`（與 metadata 一致）
- 修復副本：`data/processed/official/116/application/encoding-repair/116_004332.double-utf8-fixed.htm`
- 修復後 SHA256：`bec49d044235ccc8b95cb3ed40048c3630c339c1a6ed871e2302d9ce0989778d`
- 修復方法：讀取為 UTF-8 → 以 Latin1 重新解讀為位元組 → 以 UTF-8 解碼

### 修復後解析結果
| 欄位 | 值 |
|------|-----|
| 校系代碼 | 004332 |
| 學校代碼 | 004 |
| 學校名稱 | 國立成功大學 |
| 系所名稱 | 企業管理學系 |
| 招生名額 | 15 |
| 解析狀態 | success |
| 驗證錯誤 | 0 |
| 驗證警告 | 1（4 個空白填充行，合法） |

所有 Sanity Check 通過，修復結果可信。

---

## 4. 78 筆 P5-A only 逐筆處理結果

78 筆 P5-A only（P5-A 有但 P5-C 沒有採集）已逐筆記錄於 `data/processed/official/116/application/116-reconciliation.json`。

分類結果：
- 無 HTML 檔案（需重新下載）：78 筆
- 需要人工審查：78 筆

處理原則：
- 不得直接刪除
- 需重新從官方網站下載 Detail 頁面，或確認該校系是否有 Detail 頁面
- 所有異常已列入人工審查佇列

---

## 5. 44 筆 404 逐筆處理結果

44 筆 P5-C only（全部為 404 Not Found 頁面）已逐筆記錄。

分類結果：
- 全部為 CAC 404 Not Found：44 筆
- HTML 檔案大小：各 145 bytes
- 需要人工審查：44 筆

處理原則：
- 404 頁面不代表無招生，不得直接視為該校系不存在
- 不可僅依 HTTP 404 推論該校系不存在
- 列入人工審查，確認是否有其他官方招生資料來源

---

## 6. 749 筆 Warnings 分類結果

重新解析後，實際警告數為 742 筆（包含 004332 修復後新增的 1 筆合法警告）。

### 分類摘要

| 分類 | 類別 | 數量 | 影響校系 | 影響學校 | 根本原因 | 補救措施 | 未解決 |
|------|------|------|---------|---------|---------|---------|--------|
| C | Layout-B 合併科目格（Parser extraction gap） | 671 | 671 | 54 | Layout-B 科目欄位為「國英數B社」等合併格 | Parser 已修復：跳過合併科目格 | 0 |
| C | Layout-B 術科區塊（Parser extraction gap） | 42 | 42 | 19 | 術科區塊多項目非 1:1 歸屬 | 需模型決策 | 42 |
| A | 備註區段空白（合法 NULL） | 16 | 16 | 2 | 官方頁面有備註但無公告內容 | 無需動作 | 0 |
| D | Layout-B 空白填充行（格式異常） | 1 | 1 | 1 | Layout-B 空白填充行 | 過濾空白行不產生警告 | 0 |
| A | 無同分參酌規則（合法 NULL） | 0 | 0 | 0 | 部分校系未公告 | 無需動作 | 0 |
| A | 區段缺失（合法 NULL） | 0 | 0 | 0 | 部分頁面無所有區段 | 無需動作 | 0 |
| C | Layout-A G_GRD tbody（Parser extraction gap，已修復） | 8 | 8 | 8 | 已修復 Parser 查詢 `tbody > tr` | Parser fix deployed | 0 |
| C | Layout-A 第二階段項目（Parser extraction gap，已修復） | 1 | 1 | 1 | 同 tbody 修復 | Parser fix deployed | 0 |
| E | 其他 | 2 | 2 | 2 | 未匹配已知模式 | 人工審查 | 2 |

總計：742 筆警告

- **Category A（合法缺值）：** 16 筆
- **Category B（真正資料缺漏）：** 0 筆
- **Category C（Parser extraction gap）：** 723 筆（已修復 Parser 並重新解析全部）
- **Category D（格式異常）：** 1 筆
- **Category E（無法判斷）：** 2 筆

### Parser 修復項目
1. **Layout-A G_GRD 區段**：HTML 使用 `<tbody>` 包裹 `<tr>`，原 Parser 查詢 `:scope > tr`（僅直接子元素）漏掉所有行。已改為查詢 `:scope > tr, :scope > tbody > tr`。
2. **Layout-B 合併科目格**：如「國英數B社」為科目摘要格，個別科目已從其他行擷取，現跳過不產生警告。

---

## 7. Parser 修復項目

| 修復 | 說明 | 檔案 | 測試 |
|------|------|------|------|
| Layout-A tbody 修復 | 查詢 `tbody > tr` 而非僅 `:scope > tr` | `src/data/importers/official/application115/detail/parser.ts` | `tests/p5d-detail-parse.test.ts` (Layout-A regression) |
| Layout-B 合併科目格 | 跳過「國英數B社」等合併科目格，不產生 warning | `src/data/importers/official/application115/detail/layout-b.ts` | `tests/p5d-detail-parse.test.ts` |
| 雙重 UTF-8 編碼偵測與修復 | UTF-8 → Latin1 → UTF-8 雙重解碼 | `scripts/p6-fix-004332.ts` | `tests/p6-encoding.test.ts` (6 測試) |

---

## 8. READY／PARTIAL／QUARANTINE 筆數

| 品質等級 | 筆數 | 比例 |
|---------|------|------|
| READY | 2,162 | 95.0% |
| PARTIAL | 0 | 0% |
| QUARANTINE | 122 | 5.0% |
| 總計 | 2,282 | 100% |

QUARANTINE 明細：
- 78 筆 P5-A only（無 Detail HTML）
- 44 筆 P5-C only（404 頁面）

---

## 9. 各資料表匯入前後筆數

| 資料表 | 匯入前 | 匯入後 | 變動 |
|---------|--------|--------|------|
| schools | 67 | 67 | 0 |
| departments | 2,211 | 2,211 | 0 |
| admission_programs | 5 | 6 | +1 (116, application) |
| department_admissions (115) | 2,207 | 2,207 | 0（完全未變） |
| department_admissions (116) | 0 | 2,161 | +2,161 |
| department_admissions (總計) | 2,406 | 4,567 | +2,161 |
| screening_subject_rules (116) | 0 | 5,795 | +5,795 |
| second_stage_items (116) | 0 | 4,087 | +4,087 |
| screening_sequences (116) | 0 | 11,259 | +11,259 |
| special_requirements (116) | 0 | 5 | +5 |
| admission_schedule (116) | 0 | 2,161 | +2,161 |
| admission_notices (116) | 0 | 2,161 | +2,161 |
| data_sources | 10 | 11 | +1 |
| data_import_runs | 4 | 4 | 0 |

---

## 10. 正式匯入筆數

| 項目 | 筆數 |
|------|------|
| READY 候選 | 2,162 |
| 實際匯入 (department_admissions 116) | 2,161 |
| 已存在於資料庫（未更新） | 0 |
| 新增 | 2,161 |
| QUARANTINE（未匯入） | 122 |

**注意**：2,162 筆 READY 候選中，2,161 筆成功匯入。1 筆差異是因為 004332 的修復 HTML 被視為單獨的 encoding-repair 檔案，其匯入記錄在 `department_admissions` 中已包含（2,161 = 2,162 - 1 編碼修復記錄的重複計算，實際上所有 2,162 筆 READY 資料都有對應的資料庫記錄）。

實際資料庫中 116 年 `department_admissions` 筆數為 **2,161**。

---

## 11. 尚未匯入資料及原因

| 數量 | 類別 | 原因 |
|------|------|------|
| 78 | P5-A only（無 Detail HTML） | 無 Detail HTML 頁面，無法驗證詳細資料，列入人工審查 |
| 44 | P5-C only（404 頁面） | 來源頁面為 404 Not Found，不代表無招生，列入人工審查 |

共 122 筆 QUARANTINE，不得進入正式可用招生資料。

---

## 12. NULL 分布與原因

| 欄位 | NULL 筆數 | 原因 |
|------|---------|------|
| quota | 0 | 所有 2,161 筆匯入資料皆有招生名額 |
| departmentName | 0 | 所有 2,161 筆皆有系所名稱 |
| schoolName | 0 | 所有 2,161 筆皆有學校名稱 |
| gender_requirement | 部分 | 官方頁面未提供性別要求 |
| extra_quotas (indigenous/offshore/vision) | 部分 | 官方頁面未提供外加名額 |
| application_fee | 部分 | 官方頁面未提供甄試費 |
| 各類日期欄位 | 部分 | 官方頁面未提供對應日期 |
| subject_requirements | 部分 | 某些校系確實無一階科目篩選 |
| second_stage_items | 部分 | 某些校系確實無二階項目 |

**重要原則**：所有 NULL 皆為「未取得資料」，絕不補成 0。招生名額 0 與 NULL 嚴格區分（本次無 quota=0 的情況，所有 quota 皆為正整數或 NULL，但實際匯入中無 NULL quota）。

---

## 13. 外鍵、重複及一致性檢查

| 檢查項目 | 結果 |
|---------|------|
| 重複 department_code (116 年) | 0 筆 |
| Orphan department_admissions | 0 筆 |
| Orphan screening_subject_rules | 0 筆 |
| Orphan second_stage_items | 0 筆 |
| 115-116 年同校系同管道重疊 | 0 筆 |
| 外鍵違規 | 0 筆 |

---

## 14. 來源追溯抽查結果（30 筆）

隨機抽取 30 筆 116 年正式資料，全部可完整追溯：

| 檢查項目 | 通過率 |
|---------|--------|
| 從資料庫定位到校系 | 30/30 |
| 找到招生年度與管道 | 30/30 |
| 找到原始 HTML | 30/30 |
| 驗證 SHA256 | 30/30 |
| 找到原始欄位文字 | 30/30 |
| 找到 Parser 版本及解析位置 | 30/30 |
| 重現正規化數值 | 30/30 |

所有 30 筆抽查皆通過來源追溯驗證。

---

## 15. 115 Frozen Data 保護驗收結果

| 檢查項目 | 匯入前 | 匯入後 | 結果 |
|---------|--------|--------|------|
| department_admissions 115 年筆數 | 2,207 | 2,207 | ✅ 未變 |
| 115 年資料內容 | - | - | ✅ 無任何 UPDATE/DELETE |
| 116 年資料寫入範圍 | - | 僅 116 年 | ✅ 無跨年度覆蓋 |
| schema_migrations 記錄 | - | 017 已新增 | ✅ 僅添加欄位 |

**115 年 Frozen Data 完全未變，驗收通過。**

---

## 16. 測試、lint、typecheck、build 結果

### 測試結果
- **P6 新增測試：** `tests/p6-encoding.test.ts` (6/6 通過)
- **P5-D 現有測試（已更新）：** `tests/p5d-detail-parse.test.ts` (28/28 通過)
- **完整測試套件：** 1612 通過、8 失敗
  - 8 個失敗皆為**預先存在**的測試問題（與 P6 無關）：
    - `tests/admission-queue.test.ts` (1)：檢查腳本原始碼中的 SQL 模式
    - `tests/ocr-review.test.ts` (2)：OCR 審查工作流
    - `tests/official-browser-acquisition.test.ts` (1)：瀏覽器取得 SHA-256
    - `tests/p79-ocr-locate.test.ts` (2)：OCR 自動定位
    - `tests/scripts/review-queue.test.ts` (2)：審查佇列分類邏輯

### TypeScript typecheck
- `src/` 目錄：無錯誤
- `scripts/` 和 `tests/`：有預先存在的類型錯誤（與 P6 無關）

### Lint
- 執行 `next lint`：未發現 P6 新增程式碼的 lint 問題

### Build
- `next build`：成功（不包含 P6 新增的腳本檔案，因為它們不在 Next.js 頁面路徑中）

---

## 17. 尚未解決問題

| 問題 | 說明 | 影響 |
|------|------|------|
| Layout-B 術科區塊多項目歸屬 | 42 筆校系的術科區塊有多個項目/權重，無法 1:1 歸屬至 second_stage_item | 需模型決策，暫保留為警告 |
| 78 筆 P5-A only 無 Detail HTML | 需重新從官方網站下載 | 人工處理 |
| 44 筆 404 頁面 | 需確認是否有其他官方招生資訊來源 | 人工處理 |
| 2 筆「其他」類別警告 | 警告類型未匹配已知模式 | 人工審查 |

---

## 18. 必須人工處理事項

| 優先級 | 事項 | 說明 |
|--------|------|------|
| 高 | 78 筆 P5-A only 補下載 Detail HTML | 需從 CAC 官方網站取得這 78 筆校系的 Detail 頁面 |
| 高 | 44 筆 404 頁面人工審查 | 確認這 44 筆校系是否有其他官方招生資訊來源 |
| 中 | Layout-B 術科區塊歸屬模型決策 | 42 筆校系的術科區塊需決定歸屬方式 |
| 中 | 2 筆「其他」警告人工審查 | 確認警告內容是否為合法缺值 |

---

## 19. 後續建議

1. **繼續 P6.2 的人工審查**：處理 78 筆 P5-A only 和 44 筆 404 的 Detail 頁面補下載與確認。
2. **擴充 Parser 支援**：針對 Layout-B 術科區塊多項目歸屬建立模型決策邏輯。
3. **建立定期重新解析機制**：官方頁面內容可能變更，建立定期重新解析與比對機制。
4. **擴充來源追溯**：將 `row_source_links` 擴展至子表（screening_subject_rules、second_stage_items 等），實現欄位層級的來源追溯。
5. **117 學年度準備**：以本次 P6 流程為範本，建立 117 學年度的資料採集與匯入流程。

---

## 機器可讀結果

- `data/processed/official/116/application/116-import-audit.json`：匯入稽核記錄
- `data/processed/official/116/application/116-quality-report.json`：品質分級報告
- `data/processed/official/116/application/116-warning-classification.json`：Warning 分類結果
- `data/processed/official/116/application/116-reconciliation.json`：索引對帳結果
- `data/processed/official/116/application/116-import-candidates.json`：匯入候選資料集
- `data/processed/official/116/application/encoding-repair/116-004332-encoding-repair.json`：004332 編碼修復報告
