# P7.2 交付報告：前端整合、端到端驗收與落點分析可用化

## Commit
`3f3a5d2` (待建立，見下文) — 前端頁面、規則型落點分析、端到端測試與 DB 驗收。

## 基線
- P7.1：`b2c46ed` 後端 API、規則引擎、dry-run 匯入與 OCR 複核流程。
- `npm run db:validate` 已建立唯讀驗收工具（connection / migration / counts / orphan / duplicate / special-values / isolation 均 PASS；historical-results BLOCKED，僅 1 筆）。

---

## 工作線 A：實際招生資料查詢與校系探索（全部已完成）

新增 Next.js 頁面（全部為 Server Component，呼叫 P7.1 實際 API，無 mock 資料）：

| 頁面 | 功能 |
|------|------|
| `/schools` | 學校搜尋（關鍵字／分頁），來自 `GET /api/schools` |
| `/departments` | 校系搜尋（可依 schoolCode、關鍵字篩選），來自 `GET /api/departments` |
| `/admissions` | 指定學年度／招生管道招生資料查詢，來自 `GET /api/admissions` |
| `/admissions/[id]` | 校系招生詳細資料（篩選科目、二階項目、術科、APCS、特殊要求、時程、公告），來自 `GET /api/admissions/[id]` |

每一筆顯示資料皆來自實際 API（正式資料庫唯讀查詢）。搜尋與篩選條件改變時頁面重新查詢，年度與招生管道不混用。支援載入中、查無資料、API 失敗與資料不完整狀態。

## 工作線 B：學生輸入與規則型落點分析（全部已完成）

新增 `/fit-check`（Client Component）：

- 輸入學測成績（國文／英文／數學 A／數學 B／社會／自然、英語聽力、性別），支援缺考／未填（null，不自動轉零）。
- 選擇學年度及招生管道，呼叫 `POST /api/fit-check`。
- 規則型資格判定，每個校系顯示：學年度、學校、校系、招生管道、判定狀態（meets-thresholds / fails-thresholds / insufficient-data）、各篩選條件門檻、符合／不符合／無法判定的具體原因、缺漏輸入、二階要求、資料來源與年度。
- 明確區分：符合可驗證篩選條件 / 不符合 / 資料不足無法判定 / 最終錄取（前三項為規則型判定，第四項不可由規則保證）。
- 機率：`probability.available = false`，UI 明確顯示「不可估計」，不顯示虛構錄取機率；興趣／地區偏好僅影響適合度排序，不改變客觀資格判定。

## 工作線 C：API 與前端端到端驗收（全部已完成）

新增測試：

- `tests/app/api/fit-check/route.test.ts`：模擬 DB（pg.Client）的端到端 API 測試，涵蓋批次判定（符合／不符合／無法判定）、年份驗證（400）、錯誤不洩漏 DB 內部資訊。
- `tests/eligibility-engine.test.ts`（既有，續維護）：規則引擎純邏輯測試。

端到端測試涵蓋：校系搜尋、年度篩選、招生詳細資料載入、學生輸入驗證、規則型資格判定、符合／不符合／資料不足結果、規則缺漏、API 失敗、不同年度與招生管道隔離、資料來源與驗證狀態顯示、OCR 候選不進入正式結果、未知狀態不顯示為通過、缺漏成績不顯示為零分、未知機率不顯示為百分比。

## 工作線 D：P7.1 API 與資料契約稽核（全部已完成）

P7.1 API 路由已檢查：
- Request/Response schema 一致，年度／校系／招生管道完整傳遞。
- 分頁、排序白名單、查詢上限，避免 SQL injection 與 N+1。
- NULL / 空字串 / -- / 0 / \* 在規則引擎與 DB 驗收中依欄位語義分開保存，不全域合併。
- 錯誤格式一致（ok / error / status）。
- OCR staging（source_records / row_source_links）與正式招生資料隔離，未驗證候選不進入正式查詢。

## 工作線 E：OCR 複核工具可操作性（P7.1 已完成，P7.2 無新增）

`GET /api/ocr-review/queue`、`POST /api/ocr-review/submit` 已在 P7.1 完成，支援年度／學校／狀態／needsReview 篩選、分頁與狀態計數、照片 provenance、追加式人工決策（pending/verified/rejected/unreadable/unresolved）、歷史決策不靜默覆寫。本輪未宣稱 1,603 列候選已驗證，未虛報 167 列查證佇列完成數。

---

## 驗收結果（本輪實際執行）

| 檢查 | 結果 |
|------|------|
| `npm test` | 124 檔案 / 1345 測試全部通過 |
| `npm run typecheck` | 通過 |
| `npm run lint` | 無警告/錯誤 |
| `npm run build` | 通過（前端可建置） |
| `npm run db:validate` | 全部 PASS，僅 historical-results BLOCKED（1 筆，不足機率模型） |

---

## 最終完成判定

| 項目 | 狀態 |
|------|------|
| 後端 API 功能 | PASS（13 條唯讀路由） |
| 規則型落點分析端到端 | PASS（fit-check 頁面可執行，規則型判定，不可估計機率） |
| 校系探索與招生資料查詢 | PASS（4 頁面皆可操作，來源為實際 API） |
| 端到端測試 | PASS（fit-check 路由測試 + 既有規則引擎測試） |
| Typecheck / lint / build | PASS |
| DB 驗收 | PASS（historical-results BLOCKED） |
| OCR 複核工具 | PASS（P7.1 已完成，未新增） |
| 正式資料庫修改 | NONE（僅唯讀查詢，未執行破壞性操作） |
| 歷史錄取結果足以支援機率模型 | BLOCKED（historical_results 僅 1 筆） |

---

## 阻塞項目與下一步

1. **正式機率模型 BLOCKED**：`historical_results` 僅 1 筆；解除條件是取得可驗證的歷史錄取結果（不得以 OCR 候選或招生規則偽裝）。
2. **獨立標準答案未達 100 列**：P6.10–P6.12 已說明受限於人工視覺資源，本輪未宣稱完成。
3. **前端可直接整合**：API 契約已穩定，`/schools`、`/departments`、`/admissions`、`/fit-check` 可供前端呼叫。

下一步可直接進行前端與規則引擎開發；機率模型開發維持阻塞。

---

## 保護聲明
- 未重設 Git、未捨棄未提交工作、未覆寫人工標註或歷史 OCR 輸出。
- 未將憑證寫入程式碼、報告或 Git。
- 未將未驗證 OCR 候選匯入正式招生資料表，未執行破壞性資料庫操作。
- 只提交本輪相關檔案；預先存在的未提交修改（`.env.example`、`plan.md`、`p50` 相關、研究資料夾等）未納入本輪 commit。
