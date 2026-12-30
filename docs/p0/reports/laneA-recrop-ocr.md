# 線A 裁切重 OCR（2026-12-31）

- 輸入：stage4 pending 2,236 列、2,593 欄（含 sieve_sequence 衍生欄 105）；
  `ocr-out/post/structured.jsonl`、`stage4-adjudication.jsonl`、原圖 `png/`。
- 程式：`scripts/laneA-extract.py`（逐格裁切）、`scripts/laneA-ocr.mjs`
  （tesseract.js）、`scripts/laneA-control.py`（對照組）、
  `scripts/laneA-analyze.py`（裁決）、`scripts/gen-laneA-sql.py`（SQL 草案）。
- 產物：`ocr-out/post/laneA-results.jsonl`（逐列逐欄舊值/新值/方法/信心/
  decision）、`sql/laneA-writeback.sql`（草案，未執行）、
  `reports/laneA-control.json`、`reports/laneA-stats.json`、
  中間檔 `ocr-out/laneA-tmp/{manifest,ocr-results,ocr-psm11,ocr-bin4h}.jsonl`
  （裁切圖已清除，可由 extract 重建）、幾何快取
  `ocr-out/post/laneA-geometry.json`。
- 原則：程式優先、不猜值、不用跨年/115 值填補；對照組正確率 <98% 的
  方法不自動套用（只產 candidate）。未寫 DB、未 commit/push。

## 1. 方法

逐格裁切：以 `preprocess.analyze` 的 v_lines + row_y0/row_y1 定位儲存格，
格線欄/列塗白。7 種前處理/profile 變體（tesseract.js，whitelist 同原
pipeline；chk/gender/code/quota/mul psm7、sieve psm6，另加 psm11）：

| 變體 | 前處理 |
|---|---|
| bin4 | 二值化 <128、4x LANCZOS |
| gray4 | 原灰階、4x |
| bin4d | 二值化、4x + MinFilter(3) 膨脹 |
| tight4d / tight6d | ink bbox 緊裁、4x/6x + 膨脹 |
| bin4d_psm11 | bin4d + psm11 |
| bin4h | 二值化 + 去格線（邊緣欄/列 ink 佔比 >0.6 塗白）、4x + 膨脹 |

關鍵發現：**格線殘留**是 chk「標」首字漏讀主因之一——pending chk 中
841/1,411 格 ink 左緣 x0=3（格線 bar，欄 ink 佔比 0.76，原 preprocess
只塗白 vline±1，未涵蓋 dx 偏移的格線），且 pending chk 多為粗體字形
（accept 值分布：底標 876、均標 254、後標 187、前標 55、頂標 15；
底標粗體在 strip OCR 系統性漏首字）。去格線後模板比對 LOO 由
599/600（margin≥1 時 595/595）提升至 600/600。

輔助分類器：閉集欄位 1NN 模板比對（原型 = 對照組格；chk/quota 用
ink-bbox 正規化特徵、gender/mul 用 canvas 特徵；特徵皆取自去格線
binary）。sieve 值 canonical 化（數A→數學A、英→英文、緊縮組合展開，
如 國英數A自27 → (國文+英文+數學A+自然)27）後比對/寫入。

## 2. 對照組（clean 列同欄位，seed 42 分層抽樣，n=2,206 格）

單變體正確率（節錄；全表見 `reports/laneA-control.json`）：

| 對照組 | n | bin4 | gray4 | bin4d | tight4d | tight6d | psm11 | bin4h |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| chk（含 --） | 720 | .958 | .867 | .921 | .921 | .810 | .918 | .935 |
| code | 200 | .835 | .740 | .965 | .965 | .835 | .960 | .965 |
| gender | 224 | .004 | .067 | .045 | .045 | .018 | .000 | .040 |
| mul（含 dash） | 260 | .950 | .454 | .954 | .954 | .942 | .431 | .946 |
| quota | 242 | .876 | .331 | .934 | .934 | .868 | .533 | .934 |
| sieve 組合 | 300 | .747 | .753 | .823 | .813 | .740 | .907 | .850 |
| sieve 單科 | 200 | .905 | .535 | .910 | .910 | .875 | .900 | .930 |
| sieve dash | 60 | 1.0 | .500 | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 |

注意：gender 逐格 OCR 幾乎讀不出（psm7 單字寬格失效，2/224），
改以模板為主；sieve 組合 psm11 單變體最佳（.907）。
對照組真值取 structured clean 值，clean 本身可能含少量未標記錯誤，
正確率為相對量測。

採用門檻與對照組正確率（皆 ≥98% 才 accept）：

| 欄位 | accept 門檻 | 對照組 |
|---|---|---|
| chk | ≥2 變體讀同一合法等級且無衝突合法票；或模板 margin≥1 且 OCR 無衝突 | 560/560；模板 LOO 600/600 |
| gender | 模板 margin≥0.5 且 OCR 不衝突；或 OCR ≥4 合法票一致且模板 pred 相同 | 模板 LOO 223/223（margin≥0.5） |
| dept_code | 唯一 6 碼票前綴=校碼 + 序列錨點夾擠 + 無重複 | 唯一票 196/197（99.5%），再加序列門檻 |
| quota | OCR ≥2 一致且模板同意；或模板 margin≥5 且 OCR 數字票不衝突 | 181/183（98.9%）；117/118（99.2%） |
| mul | OCR ≥2 一致且模板同意；或兩位數整數 OCR ≥4 一致且等於舊值；或小數 OCR ≥5 一致 | 220/224（98.2%）；兩位數 15/15（n 小） |
| sieve 組合 | OCR ≥6/7 一致 + 嚴格文法 + score≤15n + 舊值分數不衝突 | 228/231（98.7%） |
| sieve 單科 | OCR 7/7 一致 + 同上 | 83/84（98.8%） |
| sieve dash | OCR ≥5/7 一致 `--` | 60/60 |
| sieve_sequence | 套用 accept 修正後 gap 消失（額外格修正須同 sieve 門檻） | 衍生判定 |

未達門檻者：sieve 組合 agree5（97.2%）、單科 agree6（97.7%）、
quota/mul 多數票（96–97%）等一律 candidate，不自動套用。
mul 科目子集門檻經對照組否決（clean 組合真值僅 59/300 符合），未採用。

## 3. 結果（2,593 欄）

| decision | 欄 | 佔比 |
|---|---:|---:|
| accept | 1,924 | 74.2% |
| candidate | 523 | 20.2% |
| pending | 146 | 5.6% |

逐規則（accept/candidate/pending）：

| 規則 | 總欄 | accept | candidate | pending |
|---|---:|---:|---:|---:|
| R20 chk「標」 | 1,411 | 1,387 | 24 | 0 |
| R21 sieve 部分未讀 | 494 | 191 | 278 | 25 |
| R12 sieve 文截斷 | 211 | 53 | 133 | 25 |
| R10 sieve 組合文法 | 131 | 82 | 49 | 0 |
| R22 sieve_sequence_gap | 105 | 11 | 0 | 94 |
| R19 gender | 85 | 84 | 1 | 0 |
| R03 dept_code_missing | 48 | 45 | 2 | 1 |
| R16 mul_implausible | 36 | 30 | 6 | 0 |
| R18 quota 未讀 | 29 | 24 | 5 | 0 |
| R11 sieve 學A/B 截斷 | 17 | 11 | 6 | 0 |
| R13 sieve 前導格線 | 12 | 2 | 9 | 1 |
| R01/R04 dept_code 前綴/重複 | 7 | 3 | 4 | 0 |
| R18b quota_implausible | 5 | 0 | 5 | 0 |
| R15 mul dash | 2 | 1 | 1 | 0 |

列級：2,236 pending 列中 1,599 列全欄 accept（SQL 中轉 accepted）、
123 列部分 accept、514 列無 accept。
accept 方法分布：chk valid-vote 922、chk 模板 465、sieve ensemble 387、
gender 模板 56 + OCR 一致 28、quota 模板 margin 22、mul 兩位數 22 等。

整檔失效檔（逐格裁切即修正版 preprocess，不需整檔重跑 strip pipeline；
strip 失效主因是長條圖 line segmentation 與格線殘留）：
114_018 code 25/25 accept、113_002 gender 47/47、111_032 gender
27/27、114_040 code 3/3。

## 4. 剩餘 candidate/pending 說明

- sieve candidate 466 欄（R21 278 + R12 133 + R10 49 + R11 6）：
  多為 OCR 5/7 一致但未達 ≥98% 門檻，candidate 值多數應正確，
  供人工快速確認；pending 50 欄為投票分歧/文法不合。
- sieve_sequence pending 94 列：多因同列 sieve 欄僅 candidate，
  gap 未能以 accept 值消除；candidate 欄確認後可重算。
- quota_implausible 5 欄 candidate：OCR 票 160/126/65 與模板
  100/120/55 衝突（尾零/格線讀成 6），目視原圖為 100/120/120/65
  型態，但程式證據衝突，不自動套用。
- dept_code candidate 4 欄：OCR 一致確認印刷碼，但序列重複
  （001082×2、056042×2，疑性別對/重複列），列身分待裁決；
  pending 1 欄（112_012，票 12162 型，六碼不可辨）。
- mul candidate 6 欄：5.5 vs 模板 3.5 衝突、16.5 小數點票分歧等。
- chk candidate 24 欄：單一合法票或模板 margin 不足。

## 5. 回寫 SQL 草案

`sql/laneA-writeback.sql`（1.47 MB，未執行）：BEGIN; ALTER 加
`lanea_decision/lanea_detail/lanea_at`；1,722 支 UPDATE 以
`(academic_year, school_code, source_file, row_y0)` 定位、守衛
`review_status='flagged'` + 逐欄舊值守衛（gender 舊值 `unknown`、
dept_code/quota 舊值 NULL 等依 DB 表示）；只寫 accept 欄
（mul 同步 `mul_*_raw`，`--` 寫 NULL+raw='--'；dept_code 同步
`dept_code_inferred=false`）；全欄 accept 的 1,599 列轉
`review_status='accepted'`，部分 accept 123 列維持 flagged；
candidate/pending 不寫。末尾驗證 SELECT 後 COMMIT。
pglast 真文法驗證 PASS：1,728 statements（UpdateStmt 1,722、
AlterTableStmt 1、TransactionStmt 2、SelectStmt 1）。
前置條件：stage4 回寫已套用（pending 列仍 flagged）或 ocr-full
載入後 review 列為 flagged；coordinator 應先於測試 branch 試跑。

## 6. 狀態

- 完成：對照組量測（7 變體 + 模板 LOO + 門檻正確率）、2,593 欄
  裁切重 OCR 裁決、整檔失效檔逐格修復、結果 JSONL、SQL 草案
  + pglast 驗證。
- 部分：accept 1,924 欄（74.2%）；candidate 523 欄待人工確認
  （以 sieve 為主）；pending 146 欄。
- 未修改 DB、未 commit/push、未用跨年/115 值、未猜值。
