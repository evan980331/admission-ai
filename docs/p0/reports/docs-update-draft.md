# 文件/AGENTS 更新草案（P0 線3，2026-12-30）

- 對照基準：repo `origin/main 2c8fce8` 之 `AGENTS.md`、`README.md`、`PROJECT_STATUS.md`（git show 唯讀）。
- 本檔僅為草案，**未直接改 repo**。建議文字中 `【待確認】` 處須 DB 執行/OCR 全量完成後填實數，
  不得先行宣稱完成。P0 狀態依據 `reports/P0-CHECKPOINT.md`、`acceptance-115-116.md`、
  `ocr-sample-verify.md`（複驗當下 44/256 張、持續增加）。

## 1. AGENTS.md 過時處與建議

| 位置 | 現行文字（摘要） | 問題 | 建議 |
|---|---|---|---|
| 「現階段任務（P4.1，2026-10 起）」整節 | 範圍 10 校 496 筆 dry-run；P4.1 gate FAIL（008432/009432 未提取）；禁止 `--import` | 與現況矛盾：115 已 64 校 2,206 入庫、gate 63/64 PASS、116 已入庫 2,162（README 自身已更新，AGENTS 未跟上）；agent 依 AGENTS 會誤判全庫仍在 496 階段 | 整節替換為下方「現階段任務（P0 資料整理，2026-12-30 起）」 |
| 常用指令 | 僅 dev/build/lint/test、db:migrate/seed、validate、admission:queue、p4:normalize | 缺 P0 工具與唯讀驗證入口 | 補 OCR/對帳腳本說明（入 repo 後填路徑） |

建議新文字（替換「現階段任務」節，長期產品原則/資料庫/工程準則不動）：

```markdown
## 現階段任務（P0 資料整理與驗收，2026-12-30 起）

- 現況：115 學年度 64 校 2,206 筆已入庫，逐校 gate 63/64 PASS；
  001 校 73 列 PARTIAL（001012 二階 55 列 vs 官方 3 列 drift，未裁決、未刪列）。
  116 官方索引 2,240 筆，入庫 2,162；差異 122 = 78 未採集 + 44 個 404（不在索引，
  維持 QUARANTINE，不得推論取消招生、不得直接入庫）。
  116 `apcs_requirements` 為 0：candidate `apcs` 區塊為甄試時程，屬 parser 缺陷，
  修復前禁止以時程資料填充。
- 111–114 篩選標準表 OCR：新管線（二值化→格線模板→分欄 strip→逐欄 profile）
  650 格人工真值正確率 97.7%；全量 256 張重跑中【待確認：完成張數】，
  入正式表前須 block 分類（一般/希望組/APCS/音樂美術體育）、snap 與 review queue，
  校名以 dept_code 回填、OCR 名僅交叉驗證。此表為篩選標準，非錄取結果，
  不得填入 historical applicants/admitted。
- 禁止：未經裁決刪除 drift 列、批次刪非 64 校 schools 列、把 PARTIAL/QUARANTINE
  列入預設查詢結果、宣稱 115/116「完整入庫」或 OCR「完成」而未附驗收數字。
- DB 寫入一律依執行包順序（備份 branch → 唯讀對帳 Q1–Q8 → 分段執行），
  template/selftest SQL 不得直接貼上正式 DB。
- 規劃中、現階段禁做：落點 UI、機率模型、AI 聊天、embedding（同前）。
```

## 2. README.md 過時處與建議

README 已含 P13 進度（2,206/63-64/116 差異/APCS 缺陷），整體較新；過時處如下：

| 位置 | 現行文字 | 問題 | 建議新文字 |
|---|---|---|---|
| 功能模組表「學校／系組 inventory（10 校、496 筆…）」 | 10 校 496 | 與同檔 P3「64 校 2,206 LOADED」矛盾，496 為首批 detail 範圍 | 「inventory（64 校、2,206 筆；首批 detail 10 校 496 筆、010 不存在）」 |
| 功能模組表 detail 解析「術科 table.tech 二階提取已知缺口」 | 稱未提取 | 現況為已提取但權重不完整（008432 40%+20%、009432 10%+90%，見已知缺口節） | 「已實作（術科系二階權重不完整：008432/009432 待逐格核對）」 |
| 已知缺口「111–114 OCR 256/256 張已完成（P13.D）」 | 稱已完成 | 舊 OCR 切格幾何錯誤+未二值化，cell 多空值/conf 0，資料不可用；P0 已重做管線、全量重跑中。保留原句會誤導為歷史資料可用 | 替換為下方 OCR 段落 |
| 技術架構「測試 vitest（366 項）」 | 366 | 與 PROJECT_STATUS「1067 tests / 86 files」矛盾；兩者必有一過時【待確認：以 CI/實跑為準】 | 統一為實跑數字並標日期，如「vitest（【待確認】項，2026-12-30 實跑）」 |
| 目前實際進度 | 止於 P13.C | 缺 P0（對帳閉合、子表產生器、OCR 重做、DB 整理 SQL、執行包）與驗收結論 | 新增 P0 條目（下方） |
| 開發限制「任何 P4.1 gate FAIL 下的正式 import」 | P4.1 語境 | gate 現況為 63/64，限制應改為 drift/隔離列語境 | 「001 drift 未裁決前的刪列、44 個 404 碼入庫、APCS 時程資料填充」 |

建議新增/替換文字：

```markdown
- P0（2026-12-30）：115/116 完整性驗收——115 母體 2,206 三方一致
  （inventory/磁碟/DB），CONDITIONAL PASS（001 校 drift 待裁決）；
  116 口徑閉合（索引 2,240、入庫 2,162、差異 122 全數分類），PARTIAL
  （78 待補採集、APCS parser 缺陷待修）。子表重建產生器、DB 整理 SQL
  （索引/約束/views/OCR v2 schema）與執行包已產出，DB 執行【待確認：進度】。
- 111–114：舊 OCR 資料不可用（切格幾何錯誤、未二值化）；新管線
  650 格人工真值正確率 97.7%（數字欄 98.7%），256 張全量重跑
  【待確認：完成張數/入庫狀態】。篩選標準表非錄取結果表，
  historical applicants/admitted 不在此來源。
```

## 3. PROJECT_STATUS.md 過時處與建議

| 位置 | 現行文字 | 問題 | 建議 |
|---|---|---|---|
| 檔首「最後整理日期：2026-10-23」 | 10-23 | 內容含 P13.0（2026-11-29），日期未更新 | 改為實際整理日，並註明 P0 驗收日期 |
| §3 目錄表 inventory「10 校、496 筆」 | 496 | 同 README 問題 | 「64 校、2,206 筆（首批 10 校 496）」 |
| §4 P3「10 校 496/496 LOADED」與 P13.0 並存 | 未標 496 為首批 | 讀者易誤判母體 | P3 標「首批 detail 範圍」，母體以 P13.0 的 2,206 為準 |
| §5「Git 工作樹大量未提交變更…近期提交 fix(research)…」 | 未提交 | origin/main 已至 2c8fce8（research data/scripts/migrations 入庫） | 刪除或改為「以 origin/main 2c8fce8 為基準【待確認：桌面工作樹狀態】」 |
| §6 待做「P4.1 gate 修復/正式 import」 | P4.1 語境 | 同 AGENTS 問題；術科現況為權重不完整非未提取 | 改為 P0 後續清單（001 drift 裁決、116 補採 78、APCS parser 修復、008432/009432 核對、OCR 全量入庫） |
| §6「111–113 零取圖/實圖取得」與 §7.7 | 零取圖 | P0 已取得 273 張 PNG（去重 256 唯一，64 校×4 年）並重跑 OCR | 更新為「256 張唯一圖已取得，新管線重跑中【待確認】；舊 OCR 不可用」 |
| §7.1「P4.1 術科缺口…未被 parser 提取」 | 未提取 | 與 README 已知缺口（權重不完整）矛盾 | 統一為權重不完整說法 |
| §8 驗證「1067 passed / 86 files」 | 1067 | 與 README 366 矛盾 | 實跑後統一並標日期 |
| §10 紅線「禁止 --import（P4.1 gate FAIL 期間）」 | P4.1 | 同上 | 改為 drift/404/APCS 語境（同 AGENTS 建議） |
| 全檔 | 無 P0 | 缺驗收結論與 DB 執行狀態 | 新增「P0 資料整理（2026-12-30）」節，引用 acceptance-115-116 結論 |

## 4. 數字一致性檢查表（更新時逐項核對）

| 數字 | 應統一為 | 來源 |
|---|---|---|
| 115 母體/校數 | 2,206 / 64 校 | acceptance §1.1 |
| 115 gate/品質 | 63/64 PASS；READY 2,133、PARTIAL 73、QUARANTINE 1 | acceptance §1.3–1.4 |
| 116 索引/入庫/差異 | 2,240 / 2,162 / 122（78+44） | acceptance §2.1–2.3 |
| 116 APCS | 0（parser 缺陷）；115 apcs 387 | acceptance §2.6 |
| OCR | 256 張唯一圖；真值正確率 97.7%（650 格）；全量完成張數【待確認】 | ocr-method-validation、ocr-sample-verify |
| 測試數 | 【待確認：實跑】（README 366 vs STATUS 1067 矛盾） | 實跑後填 |
| migrations | 001–021、40 表 + schema_migrations = 41 | schema-map.md |

## 5. 套用順序建議

1. 先實跑 test/typecheck/lint 取得測試數，消除 366 vs 1067 矛盾。
2. AGENTS 現階段任務節整節替換（影響 agent 行為，優先）。
3. README 模組表兩處 + OCR 段落 + P0 進度條目。
4. PROJECT_STATUS 日期、§5/§6/§7 過時段落與 P0 節。
5. DB 執行與 OCR 全量完成後，回填所有【待確認】並標日期，不得預填。
