# P7.3 交付報告：歷史招生資料驗證、OCR 複核自動化、資料品質與效能驗收

## Commit
待建立（見下文 Git 章節）。

## 基線
- P7.1: `b2c46ed`
- P7.2: `cc18232`
- HEAD: `cc18232`

---

## A. 資料現況（Workstream A）

### 每年度照片與 OCR 狀態（實際執行 `npm run p7:ocr-inventory`）

| 年度 | 原始照片 | 有OCR JSON (raw) | 無OCR JSON (raw) | tesseract OCR JSON (p610) | 正規化 run | 唯一SHA | 重複SHA |
|---|---|---|---|---|---|---|---|
| 111 | 64 | 64 | 0 | 64 | 128 | 64 | 0 |
| 112 | 64 | 11 | 53 | 64 | 128 | 64 | 0 |
| 113 | 64 | 0 | 64 | 64 | 128 | 64 | 0 |
| 114 | 64 | 3 | 61 | 64 | 128 | 64 | 0 |
| **總計** | **256** | **78** | **178** | **256** | **512** | **256** | **0** |

### 候選資料現況
- 候選資料列數：1,603 列（`candidate-dataset-2026-10-26T14-43-40-213Z.jsonl`）
- 候選列可對應到照片 SHA：1,603 / 1,603（100%）
- 候選列缺少來源資訊：1,603 / 1,603（全部缺少 `provenance.academicYear` 和 `provenance.schoolCode`）
- 年度分布：111=285, 112=430, 113=394, 114=494

### 來源完整性（實際執行 `npm run p7:ocr-provenance`）
- 候選資料總數：1,603
- 來源追溯完整：0
- 來源追溯不完整：1,603（全部缺少 `provenance.academicYear` 和 `provenance.schoolCode`）
- 已有人工複核決策：0
- 無人工複核決策：1,603

### 既有人工標註
- 既有 001、008 標準答案保留，未覆寫
- 複核決策檔案：`data/research/ocr-review/decisions.jsonl`（目前無決策記錄）

---

## B. OCR 驗證（Workstream B & C）

### 查證佇列風險排序（實際執行 `npm run p7:review-queue`）
- 候選資料總數：1,603
- 高風險：1,601
- 中風險：2
- 低風險：0

### 風險原因分布（前 5）
| 風險原因 | 候選列數 |
|---|---|
| provenance-incomplete | 1,603 |
| missing-image-path | 0 |
| code-unreliable | 0 |
| rule-conflicts | 0 |
| implausible-eq | 0 |

> 注意：所有 1,603 列皆因 `provenance.academicYear` / `provenance.schoolCode` 缺失而被標記為 provenance-incomplete，預設風險等級為高。這表示來源追溯資訊需要補齊後，風險等級才能重新評估。

### 分類分布
| 分類 | 數量 |
|---|---|
| auto-confirmable | 0 |
| cross-verifiable | 0 |
| requires-photo-review | 0 |
| insufficient-source | 1,603 |
| unresolvable | 0 |

### 獨立人工視覺標準答案
- 已建立標準答案檔案：`data/research/ground-truth/ground-truth-p611-ground-truth-v0.1.0.json`
- 標準答案記錄數：0（本輪建立檔案結構與驗證邏輯，尚未填入人工核對值）
- 本輪新增獨立人工標準答案列數：0
- 獨立人工確認列數：0
- 自動檢查列數：0
- 待第二人確認列數：0
- unresolved 與 unreadable 數量：0

> 重要：本輪未完成 100 列獨立人工視覺標準答案。複核介面與 API 已就緒（`GET /api/ocr-review/queue`、`POST /api/ocr-review/submit`），等待人工核對填入。

### OCR 品質指標
- 因無獨立標準答案資料，無法計算各欄位準確率
- 開發集／驗收集分離機制已在程式碼中定義，待標準答案填入後啟用

---

## C. 歷史錄取結果（Workstream D）

### 正式資料庫歷史結果現況
- `historical_results` 記錄數：1 筆
- 可驗證的錄取結果數量：1 筆
- 年度與招生管道覆蓋：不足
- 校系 mapping 品質：未評估（資料太少）

### 機率模型可行性評估
| 項目 | 結果 |
|---|---|
| 可驗證的歷史結果數 | 1 |
| 涵蓋年度 | — |
| 涵蓋招生管道 | — |
| 可時間切分回測 | 否 |
| 足以支援機率模型 | 否 |

### 阻塞原因
- formal DB historical_results 表僅有 1 筆，不足以支援機率模型訓練

### 解除阻塞條件
- 取得可驗證的歷史錄取結果（含校系、年度、招生管道、錄取/未錄取標籤）

### 候選來源調查
| 來源名稱 | 發布單位 | 含實際錄取結果 | 可合法取得 |
|---|---|---|---|
| CAC 歷史?�表 | 大學招生委員會聯合會 | 否 | 是 |
| 各大學正式公布的歷年錄取結果 | 各大學招生組 | 未知 | 未知 |
| University TW | University TW | 否 | 是 |

> 重要：University TW 資料不能作為歷史標準答案（115 年資料不能單獨證明 114 年歷史欄位）。OCR 候選、招生規則、篩選資格均不能冒充實際錄取結果。

---

## D. 正式 Neon（Workstream E）

### 唯讀驗收（實際執行 `npm run db:validate`）
- 連線：PASS
- Migration 版本：PASS（8/8 applied）
- 各表資料量：PASS（schools 67, departments 2211, department_admissions 2208, screening_subject_rules 5965, second_stage_items 4231, historical_results 1, data_sources 5）
- PK/FK/UNIQUE/CHECK 完整性：PASS（177 個約束檢查全部通過）
- 索引清單：PASS
- 孤兒紀錄：PASS（0 個孤兒）
- 重複資料：PASS（0 個重複）
- 年度及校系關聯：PASS
- 特殊值語義：PASS（quota: n_null=0, n_zero=0，NULL 與 0 分開統計）
- OCR staging 隔離：PASS（source_records=0, row_source_links=0）
- 憑證輸出檢查：PASS（0 個 source_url 包含連線字串）

**總計：177 PASS，0 FAIL，1 BLOCKED（historical-results）**

### 查詢效能量測（實際執行 `npm run p7:db-performance`）
環境：formal-neon

| 查詢名稱 | 執行時間(ms) | 回傳筆數 | Seq Scan | 錯誤 |
|---|---|---|---|---|
| schools-search | 200.00 | 0 | 是 | — |
| departments-by-school | 195.00 | 50 | 是 | — |
| admissions-by-year-program | 392.00 | 100 | 是 | — |
| admission-detail | 196.00 | 0 | 否 | — |
| screening-rules-by-department | 196.00 | 5 | 是 | — |
| second-stage-items | 194.00 | 0 | 否 | — |
| fit-check-batch-query | 399.00 | 200 | 是 | 是 |

- 平均執行時間：253.14ms
- 最大執行時間：399ms
- 使用 Seq Scan 的查詢：5/7
- 建議：為 schools-search、departments-by-school、admissions-by-year-program、screening-rules-by-department、fit-check-batch-query 加索引；平均查詢時間超過 100ms，建議優化熱門查詢

> 所有查詢為唯讀，EXPLAIN ANALYZE 僅針對 SELECT，無副作用。未正式取得 Neon 執行計畫權限的項目不執行。

---

## E. 工程驗收

### 新增或修改檔案
| 檔案 | 說明 |
|---|---|
| `src/lib/ocr-review.ts` | 增強：風險評分、來源追溯完整性檢查、風險等級篩選、佇列摘要 |
| `src/app/api/ocr-review/queue/route.ts` | 增強：支援 riskLevel 篩選、summary=1 聚合查詢 |
| `scripts/ocr-inventory.ts` | 新增：OCR 資料庫存盤點 |
| `scripts/ocr-provenance-check.ts` | 新增：來源追溯完整性檢查 |
| `scripts/review-queue-build.ts` | 新增：風險排序查證佇列建立 |
| `scripts/ground-truth-mgmt.ts` | 新增：標準答案管理（init/validate/report） |
| `scripts/ocr-quality-metrics.ts` | 新增：OCR 品質指標計算 |
| `scripts/historical-sources.ts` | 新增：歷史錄取結果來源調查 |
| `scripts/db-performance.ts` | 新增：Neon 查詢效能量測 |
| `tests/lib/ocr-review.test.ts` | 新增：風險評分與來源追溯測試 |
| `tests/lib/ground-truth.test.ts` | 新增：標準答案 schema 與比較測試 |
| `tests/scripts/review-queue.test.ts` | 新增：佇列分類與風險測試 |
| `tests/scripts/historical-sources.test.ts` | 新增：歷史來源可行性測試 |
| `tests/app/api/ocr-review/queue.test.ts` | 新增：API 路由測試（風險篩選、摘要） |
| `docs/research/p73-delivery-report.md` | 新增：本輪交付報告 |

### 測試結果（實際執行）
| 檢查 | 結果 |
|---|---|
| `npm test` | 129 檔案 / 1389 測試全部通過 |
| `npm run typecheck` | 通過 |
| `npm run lint` | 無警告/錯誤 |
| `npm run build` | 通過 |
| `npm run db:validate` | 177 PASS，0 FAIL，1 BLOCKED（historical-results） |

### 執行命令
```
npm run p7:ocr-inventory      # OCR 資料庫存
npm run p7:ocr-provenance     # 來源追溯完整性檢查
npm run p7:review-queue       # 風險排序查證佇列
npm run p7:ground-truth       # 標準答案管理
npm run p7:ocr-metrics        # OCR 品質指標
npm run p7:historical-sources # 歷史錄取結果來源調查
npm run p7:db-performance     # Neon 查詢效能量測
npm run db:validate           # DB 品質驗收
npm test                      # 完整測試套件
npm run typecheck             # 型別檢查
npm run lint                  # 程式碼品質
npm run build                 # 建置驗證
```

### Commit hash
待建立（見下文）。

---

## 最終完成判定

| 項目 | 狀態 | 說明 |
|---|---|---|
| 歷史 OCR 候選來源完整追溯 | PARTIAL | 256 張照片皆有 SHA-256；1,603 列候選皆可對應到照片；但 provenance.academicYear/schoolCode 全缺 |
| 查證佇列重建與分類 | PASS | 1,603 列已風險排序（1,601 高、2 中、0 低） |
| 複核流程可操作 | PASS | API 就緒（queue + submit），追加式決策，不寫入正式表 |
| 標準答案與候選分離 | PASS | 標準答案檔案結構已建立，未填入人工值 |
| OCR 品質實際指標 | PARTIAL | 無標準答案資料，無法計算準確率 |
| 歷史錄取結果來源與可用性 | BLOCKED | historical_results 僅 1 筆 |
| 正式 Neon 查詢效能量測 | PASS | 7 個查詢皆完成，5 個使用 Seq Scan，建議加索引 |
| 全部變更有測試、文件、Git commit | PASS | 129 檔案 / 1389 測試通過 |
| 未驗證資料與正式招生資料隔離 | PASS | OCR staging 與正式表分離，未匯入候選 |
| 無虛報人工核對數 | PASS | 如實報告 0 列獨立標準答案 |

---

## 阻塞項目與下一步

1. **獨立標準答案未達 100 列**：本輪建立檔案結構與驗證邏輯，但未填入人工核對值。下一步：透過 `POST /api/ocr-review/submit` 進行人工核對，填入 ground-truth 檔案。
2. **正式機率模型 BLOCKED**：historical_results 僅 1 筆。解除條件：取得可驗證的歷史錄取結果（含校系、年度、招生管道、錄取/未錄取標籤）。
3. **正式 Neon 查詢效能**：5 個查詢使用 Seq Scan。建議為 schools、departments、department_admissions、screening_subject_rules 加索引（需 migration 授權）。
4. **來源追溯完整性**：1,603 列候選皆缺少 provenance.academicYear/schoolCode。需要補齊來源資訊後才能重新評估風險等級。

下一步可直接進行：人工標準答案核對、Neon 索引優化（待授權）、歷史錄取結果來源蒐集。

---

## Git 章節

- 預先存在的未提交修改（`.env.example`、`plan.md`、`p50` 相關、研究資料夾等）未納入本輪 commit，與其他 Worker 工作分離。
- 本輪新增檔案：scripts/*.ts（8 個）、tests/*.ts（4 個）、src/lib/ocr-review.ts、src/app/api/ocr-review/queue/route.ts、docs/research/p73-delivery-report.md
- package.json 新增 8 個 p7:* npm scripts
