# 115/116 完整性驗收報告（P0 線3，2026-12-30）

- 範圍：以 repo `origin/main 2c8fce8` 資料與 P0 既有報告為證，驗收 115/116 母體完整性。
- **未連 DB**：DB 數字為凍結基線（任務給定）與 repo 報告值，未即時查詢驗證；凡標「未驗證」者，
  須於 DB 執行包步驟（`reports/DB-EXECUTION-PACKAGE.md` Q1–Q8）定奪後才算結案。
- 來源縮寫：[對帳]=`reports/116-reconciliation.md`；[檢查點]=`reports/P0-CHECKPOINT.md`；
  [執行包]=`reports/DB-EXECUTION-PACKAGE.md`；[對照表]=`reports/dept-name-map-coverage.md/.json`；
  [README]=repo `README.md`（git show）；[STATUS]=repo `PROJECT_STATUS.md`（git show）。

## 結論先行

| 年度 | 母體 | 已入庫/完整 | 驗收結論 |
|---|---|---|---|
| 115 | 2,206（64 校）[對帳][對照表] | 2,206；READY 2,133 + PARTIAL 73（001 校）[README] | **CONDITIONAL PASS**：母體完整、逐校 gate 63/64 PASS；001 校 drift 未裁決前不得宣稱全量 READY |
| 116 | 官方索引 2,240 [對帳] | 2,162（96.52%）[對帳] | **PARTIAL**：差異 122 全數分類（78 未採集 + 44 個 404），但 78 待補採集、APCS 子表為 0，不得宣稱完整 |

## 1. 115 逐項驗收

| # | 項目 | 數字與證據 | 結論 |
|---|---|---|---|
| 1.1 | 母體 | 64 校 PDF inventory = 2,206；磁碟 2,206 htm + 2,206 meta；DB 凍結基線 2,206 [對帳]。dept-name-map 115 系碼 2,206、64 校、與 gate-115 identityKey 集合相等（差集皆 0）[對照表] | PASS（三方一致） |
| 1.2 | 測試列 | baseline 時 2,207 = 2,206 官方 + 1 TEST-CS；TEST 列現不在基線計數或已移除，**未驗證** [對帳]；README 稱 P13 標 QUARANTINE 1 列 [README] | 待 DB 確認 TEST 列狀態 |
| 1.3 | 逐校 gate | 63/64 校 PASS；001 校 FAIL（db-raw-drift）[對帳][檢查點] | PASS（63 校）/ FAIL（001） |
| 1.4 | 品質狀態 | READY 2,133、PARTIAL 73（001 全校）、QUARANTINE 1（TEST）[README][STATUS]；2,133+73=2,206 ✓ | 與母體吻合 |
| 1.5 | 001012 drift | DB `second_stage_items` 55 列 vs 官方 HTML 重解析 3 列（重複匯入）；p13 處置為 001 全校 73 列 PARTIAL（null_reason=secondStageRowCountDrift），未刪列 [對帳] | 未完整：待裁決採官方 3 列（建議）並清除 drift 後，001 才可恢復 READY 判定；重建為 additive（ON CONFLICT DO NOTHING），不會自動修正 drift [執行包 F5] |
| 1.6 | 子表計數差 | gate childTotals vs DB baseline：rules 5,963 vs 5,965（−2）、stage2 4,228 vs 4,231（−3）、review 2,205 vs 2,206（−1，落在 101 校 27 列中 1 列無 review/schedule，系碼未知）、special 13,230 vs 13,236（−6）、tech groups 65=65、apcs 387=387 [對帳] | 未解：gate 總數來源（DB canonical 或重解析）repo 未明示；stage2 重建預期三讀法 4,228 / 4,176（扣 52 drift）/ 4,231，載入驗證時對帳 |
| 1.7 | 術科權重 | 008432（40%+20%）、009432（10%+90%）二階權重不完整，gate 未報錯 [對帳][README] | 未完整：待與來源逐格人工核對；不得放寬規則 |
| 1.8 | 子表可重建性 | 原始資料不在 git（`data/raw` 被 gitignore，只在桌面 `D:\落點`）；P0 交付產生器 `scripts/gen-child-rebuild-sql.py` + 10 表 template + derived/quality SQL [檢查點][對帳] | BLOCKED-桌面：真實 VALUES 須桌面跑產生器；本環境不可產出 |

## 2. 116 逐項驗收

| # | 項目 | 數字與證據 | 結論 |
|---|---|---|---|
| 2.1 | 母體口徑 | 官方索引 2,240；採集嘗試報告值 2,251／磁碟 htm 2,206（差 45 未在 repo 說明，推論含重複/編碼修復檔，未驗證）；聯集 2,284 = 2,240 + 44 個不在索引的 404 碼 [對帳] | 口徑已解：2,240 為應入庫上限，2,284 不是應入庫數 |
| 2.2 | 入庫 | DB `department_admissions` 116 = 2,162 = 索引 ∩ 成功採集 ∩ 解析入庫 [對帳]；dept-name-map 116 系碼 2,162，且全數為 115 子集（116 補入新碼 0、僅 115 有 44）[對照表] | 2,162/2,240 = 96.52% |
| 2.3 | 差異分類 | 2,284 − 2,162 = 122 = 78 未採集（在索引、無 detail HTML，分布 23 校，017 校 19 筆、058 校 15 筆為大宗）+ 44 個 404（不在索引）；逐筆清單見 [對帳]；manual-review.csv 122 碼與 116 入庫集合交集 0 [對照表]，交叉驗證一致 | PASS（全數分類、無未歸類） |
| 2.4 | 取消/改碼 | repo 內無任何一筆標記 cancelled/recoded，原因碼僅 `not_captured`（78）與 `http_404_not_in_index`（44）[對帳] | 不得推論 44 個 404 為取消招生；維持 QUARANTINE/人工審查，不可直接入庫 |
| 2.5 | 004332 | P6 入庫 2,161（雙重 UTF-8 異常），修復後 baseline 2,162（rules 5,795→5,798、stage2 4,087→4,089）；但 p13-report 稱其「無可用內容、維持未入庫」，兩說法矛盾 [對帳] | 未驗證：須 DB 查 `department_code='004332' AND year=116` 定奪 |
| 2.6 | APCS 缺陷 | candidate `apcs` 區塊實為甄試時程（第一/二階段/費用），非 APCS 條件，屬 parser 缺陷；`apcs_requirements` 116 = 0（115 為 387），不可由 candidate 重建 [對帳][README][檢查點] | 未完整（缺陷確認）：須修 parser 後重採/重解析；在修復前 116 APCS 維持 0 並揭露，禁止以時程資料填充 |
| 2.7 | 其他子表預期 | rules 5,798、stage2 4,089、review 2,162、sequences 11,259+、special 213、tech 60 組/148 項、schedule 2,162 [對帳]；P13.0 已補 review 2,162、tech 60/148、special 213、8 筆降 PARTIAL [README] | 產生器重建待桌面 VALUES；notices 2,162 為 review_items 衍生、非官方備註，語意須揭露 [對帳] |

## 3. 跨年度/結構性未完整項（影響驗收解讀）

| 項目 | 證據 | 處置 |
|---|---|---|
| `departments`=2,172 < 115 的 2,206 | 至少 34 列 115 共用 department；`admission_programs`=2,172 與 UNIQUE(year,program_type) 矛盾 [檢查點][執行包 F1/Q1] | 子表載入前先量測重複 da，否則 join 可能複製子表列；釐清前趨勢 view 分組不可信 |
| `schools`=129 vs 64 校母體 | 多 65 列非種子來源 [執行包基線] | 對帳後逐列裁決，不批次刪（db-organize §3/§4 模板） |
| quality NULL 198 | READY 4,287 / PARTIAL 81 / NULL 198（全庫）[執行包] | NULL 為未評級歷史列，不補值偽造評級 |
| 子表 additive 重建 | ON CONFLICT DO NOTHING 不修正既有 drift/舊列 [執行包 F5] | 載入前盤點子表現況（Q6）並裁決 drift，清除另案（branch 備份 + 逐列清單） |

## 4. 驗收標準達成判定

| 標準 | 判定 | 理由 |
|---|---|---|
| 115 母體無缺漏（2,206/64 校三方一致） | ✅ 達成 | inventory=磁碟=DB 基線=gate identity=dept-name-map [對帳][對照表] |
| 115 逐校 gate 全 PASS | ❌ 未達成 | 63/64；001 校 drift 未裁決，73 列 PARTIAL |
| 116 母體口徑無歧義 | ✅ 達成 | 2,240 索引 / 2,284 聯集 / 2,162 入庫關係已解 [對帳] |
| 116 差異全數分類、逐筆可稽核 | ✅ 達成 | 122 = 78 + 44，逐筆清單 + manual-review 交叉驗證交集 0 |
| 116 完整入庫（2,240） | ❌ 未達成 | 78 未採集待補採（需 CDP 採集）；44 個 404 維持隔離 |
| 116 子表完整（含 APCS） | ❌ 未達成 | APCS parser 缺陷，116 apcs=0；其餘子表待桌面產生器 VALUES |
| 數字可追溯、未驗證項揭露 | ✅ 達成 | 本報告逐項標來源；004332、TEST 列、gate 計數差、2,251 vs 2,206 差 45 皆標未驗證 |

**總判定：115 CONDITIONAL PASS（母體完整、品質待 001 裁決）；116 PARTIAL（口徑與差異已閉合，完整性待補採集與 APCS parser 修復）。**
兩者皆不得對外宣稱「完整入庫」；115 可宣稱母體完整，116 可宣稱差異全數分類。

## 5. 後續處置清單（依優先序）

1. DB 唯讀定奪：004332 是否入庫、TEST 列狀態、重複 da 量測、子表現況盤點（執行包 Q1–Q8）。
2. 001012 drift 裁決（建議採官方 3 列）→ 另案清除 52 列 drift → quality-recompute 重評 001 73 列。
3. 桌面跑 `gen-child-rebuild-sql.py` 產真實 VALUES，載入後對 §1.6/§2.7 預期計數逐表驗收。
4. 116 78 筆補採集（017/058 兩校佔 34 筆，優先）；44 個 404 維持 QUARANTINE，待官方索引更新再議。
5. 修 116 APCS parser（candidate apcs 區塊辨識）+ regression test 後重解析，apcs 116 才可回填。
6. 008432/009432 權重逐格核對；101 校缺 review 的 1 列定位系碼。
