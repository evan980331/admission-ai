# 歷史模型資料契約（P4.4-D，提案 only；本階段零 schema 變更、零匯入）

## 1. 超篩數據的語意定位（不得混用）

- CAC 歷史超篩報表（`sieve_standard`）記載的是**一階篩選規則的歷史結果**：
  每校系每年各科檢定等級、篩選倍率、超額篩選順位、最低通過門檻。
  它回答「當年一階用什麼標準篩人」，**不等於最終錄取結果**
  （無個人錄取與否、無備取遞補、無二階成績）。
- `historical_results` 現有欄位（`001_initial_schema.sql:89-105`）是**結局計數層**：
  `quota / applicants / screened / second_stage / admitted / waitlisted`（人數），
  加 `minimum_score / average_score`（TEXT，語意未在 repo 內定義，疑為總級分，
  不得擅自解釋為單科門檻）。
- 結論：超篩門檻（規則層）與結局計數（結果層）是兩種資料，現有 schema 只容納後者。
  P5-Q/P5-R 的 quota／eq 候選屬於規則層佐證，**不可直接寫入 `historical_results`**。

## 2. 一筆「可用於模型訓練」的歷史結果必要欄位

| 欄位 | 來源層 | 現況 |
|---|---|---|
| `year`（100–200） | 報表 | 有（114） |
| `department_id`（→ departments，校系關聯；組別以 department_code 區分） | inventory | 有（code 唯一，orphan 0 已驗） |
| `program_id`（→ admission_programs，管道） | 固定 application | 有 |
| 規則層：per-subject 檢定／倍率／超篩順位／門檻 | 超篩報表 OCR＋GT | **無家可歸**（需新表，見 §4） |
| 結局層：screened／admitted 等計數 | 官方放榜／分發標準 | 無（`historical_results` 僅 1 列 TEST） |
| `source_id`（→ data_sources：URL／retrieved_at／版本） | provenance | 機制有，歷史列無 |
| 驗證狀態＋版本（frozen GT run ID、影像 SHA） | P5-R | 008 具備，其餘無 |

唯一鍵：`(year, department_id, program_id)`（沿用兩表現有約束，不另立）。

## 3. 三層分離（寫入資格）

1. **原始 OCR 候選**（`p5q compare.json` 等）：永不直接訓練；`sourceUnverified=true`。
2. **人工確認資料**（review store confirmed／corrected＋reason、frozen GT）：
   可引用、不可逕入訓練集（仍缺來源驗證＋結局層）。
3. **模型訓練可用**：同時滿足——來源可追溯（影像 SHA＋URL＋retrieved）、
   GT 凍結、六態保留、版本化、結局層具備（或明確宣告僅訓練一階門檻子模型）。
   現況：**零筆達標**。

## 4. Schema／migration 計畫（未執行）

- 新增 `historical_screening_rules`（提案名）：
  `(year, department_id, program_id)` 唯一；per-subject rows
  （subject／requirement／multiplier／threshold／order／原始字串＋六態保留）；
  FK 同 `historical_results`；`source_id` 必填（NOT NULL，與現表 SET NULL 不同，
  歷史訓練列不接受無來源）。
- `historical_results.minimum_score／average_score` 用途凍結：在語意文件定義前，
  新寫入必須附 `note` 說明何種分數，否則拒絕（以測試鎖定，migration 不改舊列）。
- 冪等＋版本：沿用 `data_import_runs` bookkeeping；重跑同輸入同版本零寫入。
- 執行條件：008 全表 GT＋來源驗證完成後，另案提出 migration PR（本階段不建表）。

## 5. 特徵支援矩陣（對 `PredictionFeatures`）

| 特徵 | 需要 | 現況 | 可用？ |
|---|---|---|---|
| scoreGap | 當年成績＋歷史門檻 | 門檻無驗證列 | ❌ |
| historicalPercentile | 歷史分布 | 無 | ❌ |
| quotaChange | 跨年名額 | 僅 115 單年 | ❌（需 ≥2 年驗證列） |
| competitionChange | 報考／篩選人數 | 無 | ❌ |
| screeningRatio | 倍率 | 115 有（正式查詢可用），歷史無 | 當年可用／歷史❌ |
| screeningThreshold | 歷史門檻 | 無驗證列 | ❌ |
| currentYearHeat | 行為訊號 | 未定義 | ❌ |

回測門檻：`MIN_BACKTEST_TEST_CASES = 30`（`backtest.ts:102`）；
現標註結果 0（`historical_results` 僅 TEST 1 列）→ 回測拒跑維持。
**不宣稱模型可訓練。**
