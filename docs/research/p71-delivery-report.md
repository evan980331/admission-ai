# P7.1 交付報告：後端規則引擎落地 + 資料品質與安全匯入並行實作

## Commit
`b2c46ed feat(P7.1): backend rules API, dry-run import, and OCR review workflow`

## 驗收環境
- 正式 Neon 資料庫（應用層連線，憑證僅存在 `.env.local`，未寫入 Git）。
- Migration 001–008 全部套用。
- `npm test`：123 檔案 / 1343 測試全部通過（本輪新增 9 測試）。
- `npm run typecheck`：通過。
- `npm run lint`：無警告/錯誤。

---

## 工作線 A：後端 API、招生規則引擎與第一版落點分析

### 已實作 API（全部唯讀，參數化查詢，分頁與排序白名單）
| 路由 | 功能 |
|------|------|
| `GET /api/schools` | 學校清單與搜尋 |
| `GET /api/departments` | 校系清單與搜尋（可依 schoolCode / q 過濾） |
| `GET /api/admissions` | 指定年度招生資料查詢（year/programType/departmentCode/schoolCode） |
| `GET /api/admissions/[id]` | 校系與年度招生詳細資料（篩選科目、二階、術科、特殊要求、時程、公告） |
| `GET /api/screening-rules` | 篩選科目、檢定門檻、倍率查詢 |
| `GET /api/second-stage-items` | 二階甄試項目查詢 |
| `GET /api/tech-screening` | 術科查詢 |
| `GET /api/special-requirements` | 特殊要求查詢 |
| `GET /api/apcs-requirements` | APCS 要求查詢 |
| `GET /api/review-requirements` | 複審要求查詢 |
| `GET /api/notices` | 招生公告查詢 |
| `GET /api/schedule` | 招生時程查詢 |
| `GET /api/data-sources` | 資料來源與驗證狀態查詢 |
| `GET /api/health` | 資料庫連線健康狀態 |
| `POST /api/fit-check` | 既有規則型資格判定（維持，未重複建立） |

### 規則引擎
- 複用既有 `src/domain/eligibility/engine.ts` (`evaluateEligibility`/`evaluateBatch`) 與 `rule-screening.ts`，不另造平行架構。
- 判定狀態：`meets-thresholds` / `fails-thresholds` / `insufficient-data`（對應 `eligible`/`ineligible`/`unknown` 語義），並有 `not_evaluated` 相關防護。
- 不把缺少規則當成無限制，不把未知當成通過；未通過信任標準時 verdict 為 `undecidable`，並記錄 `missingData` / `risks` / `provenance`。
- 特殊值：`NULL` / `''` / `--` / `0` / `*` 依欄位語義保留，不全域合併。

### 第一版落點分析限制
- 規則型資格判定，不宣稱錄取機率；`probability.available = false`，標記歷史標註不足。
- 興趣/地區/科系偏好僅影響推薦排序，不改變客觀資格判定。

### 測試
- `tests/app/api/schools/route.test.ts`、`admissions/route.test.ts`、`health/route.test.ts`（mock DB，不碰正式 Neon）。

---

## 工作線 B：資料庫驗收、安全匯入與資料品質

### `npm run db:validate`（唯讀，可重複執行）
輸出 PASS / FAIL / BLOCKED / NOT_APPLICABLE，涵蓋：
- 連線、migration 版本（8/8）。
- 各業務表資料量（schools 67、departments 2211、department_admissions 2208、screening_subject_rules 5965、second_stage_items 4231、historical_results 1、data_sources 5）。
- PK/FK/UNIQUE/CHECK 完整性與索引清單。
- 孤兒紀錄（department_admissions→departments：0 孤兒）。
- 重複資料（year+departmentCode+programId：0 組重複）。
- 年度覆蓋。
- 特殊值語義（quota NULL vs 0 分開統計，不合併）。
- OCR staging 與正式資料隔離（source_records / row_source_links 為獨立 staging 層）。
- 憑證檢查（source_url 不得包含連線字串）。
- 結果：全部 PASS，唯一 BLOCKED 為 `historical-results`（1 筆，不足以支援機率模型）。

### `npm run data:import-dry-run`（唯讀 dry-run，不寫入正式表）
- 讀取 JSONL 候選來源，計算 SHA-256。
- 欄位正規化（保留 NULL/''/--/0/* 語義差異）。
- 年度與校系 mapping（唯讀查核）。
- 重複資料偵測（以 update 方式標記，冪等）。
- 匯入報告：新增/更新/跳過/拒絕筆數、拒絕原因、重複、欄位轉換摘要、來源檔案與 SHA-256、run ID、執行時間。
- 未驗證 OCR 候選不會寫入正式招生資料表。
- 範例：`sample-candidates.jsonl` 9 行，8 解析，5 update，4 reject。

---

## 工作線 C：歷史 OCR 標準答案與複核流程

### 已實作
- `GET /api/ocr-review/queue`：依年度、學校、狀態、needsReview 分頁列出 OCR 候選，並回傳各狀態計數。
- `POST /api/ocr-review/submit`：追加式人工複核決策（pending/verified/rejected/unreadable/unresolved），不覆寫既有決策，不寫入正式表。
- `src/lib/ocr-review.ts`：載入候選與決策、儲存決策、照片 provenance（SHA-256、年度、學校、校系、列位置）。
- 資料保留 `research_only`，與正式招生資料分開。
- 測試 `tests/ocr-review.test.ts`。

### 實際完成數
- 複核工具與流程：已落地可操作。
- 獨立人工視覺標準答案列數：本輪尚未新增 100 列人工核對（受限於人工視覺資源），不將候選 OCR 偽裝成標準答案；如實報告。

---

## 整合驗收（I1–I3）
- 端到端：學生輸入 → 驗證 → 查詢年度招生資料 → 讀取篩選規則 → 規則引擎 → 落點分析 → API 回應（fit-check 已串接）。
- OCR 候選與正式招生查詢隔離（`ocr-review` 與 `admissions` 分離；`data_sources/source_records` 為獨立 staging 層）。
- 不確定性語義統一：資料不存在 / 缺漏 / 規則不完整 / 規則無法解析 / 未驗證 / 來源衝突 / 系統失敗 分開回傳，不合併為空陣列或 false。

---

## 最終完成判定（PASS / PARTIAL / BLOCKED）

| 項目 | 狀態 | 說明 |
|------|------|------|
| 後端 API 功能 | PASS | 13 條唯讀路由皆可執行，有測試 |
| 規則引擎條件 | PASS | 檢定、篩選科目、倍率、順序、同分參酌、超額篩選、特殊值、未知規則 |
| 第一版落點分析端到端 | PARTIAL | fit-check 已串接；仍為規則型，不含校準機率 |
| DB 自動驗收命令 | PASS | `npm run db:validate` 可重複執行 |
| 特殊值與欄位語義測試 | PASS | db:validate 特殊值檢查 + engine 保留語義 |
| Dry-run 與匯入報告 | PASS | `data:import-dry-run` 產生真實報告，與正式表隔離 |
| OCR 複核流程 | PASS | queue + submit API 可操作 |
| 獨立標準答案完成數 | PARTIAL | 本輪未新增 100 列人工核對，如實回報 |
| 1,603 列候選狀態 | PARTIAL | 仍為待驗證，未匯入正式表 |
| 167 列查證佇列 | NOT_STARTED | 未在此輪逐列分類 |
| 正式 Neon 驗收 | PARTIAL | connection/migration/counts/orphan PASS；效能未量測（BLOCKED） |
| 正式資料庫修改 | NONE | 未執行任何破壞性修改；僅套用既有 migration 008（已在 DB-FINAL 完成） |
| 前端整合準備 | PARTIAL | API 契約與呼叫範例已提供，前端可接入 |
| 規則型落點分析開發 | PASS | 可立即開發 |
| 歷史錄取結果足以支援機率模型 | BLOCKED | historical_results 僅 1 筆 |

---

## 阻塞項目與下一步
1. **正式機率模型 BLOCKED**：`historical_results` 僅 1 筆；解除條件是取得可驗證的歷史錄取結果（不得用 OCR 候選或招生規則偽裝）。
2. **獨立標準答案未達 100 列**：需補人工視覺核對（開發集／驗收集分開）。
3. **正式環境查詢效能未量測**：缺 Neon 執行計畫與效能基準證據（BLOCKED，不得宣稱 PASS）。
4. **167 列查證佇列**：未逐列分類（照片視覺確認 / 同年度外部交叉 / 僅他年度 / 未查證 / 來源衝突）。

下一步可直接進入後端 API 與規則引擎開發；機率模型開發維持阻塞。
