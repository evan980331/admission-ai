# 階段4 OCR review queue 規則裁決（2026-12-31）

- 輸入：`ocr-out/post/structured.jsonl` 9,622 列，review queue 4,407 列
  （`ocr-out/post/review-queue.jsonl`，與 structured 中 `review_flag=true`
  逐列一致）。
- 程式：`scripts/review-adjudicate.py`（裁決）、
  `scripts/review-adjudicate-validate.py`（抽樣/模擬驗證）、
  `scripts/gen-stage4-sql.py`（回寫 SQL 草案產生器）。
- 產物：`ocr-out/post/stage4-adjudication.jsonl`（逐列裁決+逐欄規則/信心/
  candidate）、`ocr-out/post/stage4-adjudication.csv`（列級摘要）、
  `reports/stage4-stats.json`、`reports/stage4-validation.json`、
  `sql/stage4-review-writeback.sql`（草案，未執行）。
- 原則：程式優先；判不了保留 pending 不猜值；115 系名回填禁用（系統性
  誤植警告，`reports/name-backfill-check.md`），本階段未用任何系名回填；
  未寫 DB、未 commit/push。pending 欄位可附 candidate 建議值，永不自動套用。

## 1. Review 原因分布（4,407 列，原因可重疊）

| 原因碼 | 次數 | 說明 |
|---|---:|---|
| grammar | 4,975 欄 | 見下表 |
| sieve_sequence_gap | 1,518 | other 模板錯位為主；general/hope/youth 139 |
| block_other_template_differs | 1,476 | other 全數（設計如此） |
| quota_invalid | 478 | other 394 / apcs 53 / general 31 |
| mul_implausible | 421 欄 | other 201 / apcs 112 / general 108 |
| block_apcs_columns_differ | 220 | apcs 全數（設計如此） |
| gender_invalid | 180 | general 85 / other 55 / apcs 38 / youth 2 |
| dept_code_prefix_mismatch | 139 | 系統性數字誤讀（0→6、9→5 等） |
| dept_code_inferred | 135 | 序列推論碼 |
| dept_code_missing | 82 | 含 114_018 整檔 code 欄失效 28 列 |
| duplicate_key | 22 | 11 組 general 重複鍵 |
| quota_implausible | 5 | 1606/1006/1206×2/685 |
| block_unknown | 6 | 113/114_028 各 3 列，no_table |

grammar 欄位（依 block）：other sieve_2 1,059 為最大宗（音樂模板錯位）；
general 內 chk_chinese 621、sieve_1 779、chk_social 256、chk_english 209、
sieve_2 200、chk_math_a 158。chk grammar 全數為單字「標」（首字漏讀，
general/hope/youth 共 1,411 欄、1,296 列）。

block 分布（review 列）：general 2,684 / other 1,476 / apcs 220 /
hope 12 / youth_savings 9 / unknown 6。
逐年 review：111=1,122、112=1,089、113=1,088、114=1,108。

## 2. 裁決結果總覽

| 決策 | 列 | 佔 review |
|---|---:|---:|
| accept（規則確認原值） | 202 | 4.6% |
| corrected_accept（修正後接受） | 265 | 6.0% |
| reject_header（表頭列誤抓） | 3 | 0.1% |
| pending（general/hope/youth 未決） | 2,236 | 50.7% |
| pending_template（other/apcs/unknown 專用模板） | 1,701 | 38.6% |

- 含欄位修正的列共 353 列（含 pending 列的部分修正，raw 保留）；
  修正欄位：dept_code 154、sieve_1 112、sieve_3 25、sieve_4 23、
  mul_chinese 26（含 raw 21）、sieve_2 18 等。
- 逐年 accept+corrected：111=83、112=116、113=110、114=158（合計 467）
  （reject_header：112=2、113=1）。
- pending_template 不是「判不了」而是欄位語意不同：音樂/美術/體育
  （1,475 列）與 APCS（220 列）以一般 25 欄模板解析的 chk/mul/sieve
  不可沿用，須專用欄位映射；unknown 6 列同理。本階段僅對其 dept_code
  做前綴錨定修正（見 R01），其餘不裁決。

## 3. 規則清單與逐規則裁決欄數

信心為規則層級估計（依據 §4 驗證），非逐欄機率。

| 規則 | 內容 | 接受/修正欄 | pending 欄 | 信心 |
|---|---|---:|---:|---:|
| R00_header_row | 名稱含「系名般/校系名」+quota/gender 皆空 → 表頭誤抓剔除 | 3 reject | 0 | 0.95 |
| R01_prefix_seq_fit | 前綴改校碼、序號合序列（前後錨點之間） | 127 correct | 8 | 0.98 |
| R01b_prefix_seq_candidate | 前綴+序號皆誤讀、鄰居差 20 唯一槽位 | 4 correct | 0 | 0.90 |
| R02_inferred_seq_unique | 推論碼為鄰居差 20 唯一槽位（保留 inferred 旗標） | 133 accept | 1 | 0.95 |
| R03_missing_seq_fill | 缺碼 run 兩端錨點槽位數=列數逐列填；首列 012 | 13 correct | 67 | 0.92 |
| R04_duplicate_seq_misfit | 重複鍵中序位不合者改唯一槽位、合者接受 | 10 correct + 10 accept | 2 | 0.92 |
| R10_sieve_combo_grammar | 擴展組合文法（數A自/數B社/≥4 token、score≤15n）接受；國數* 型退 pending | 52 accept | 131 | 0.85 |
| R11_sieve_trunc_unique | 學A/學B → 數學A/數學B 唯一補全（score 合科目數） | 26 correct | 17 | 0.90 |
| R12_sieve_trunc_ambiguous | 文+…（國文/英文截斷歧義） | 0 | 211 | — |
| R13_sieve_leading_gridline | 前導 1/- 為格線假影（word x0≤20、寬≤10）剝除 | 83 correct | 12 | 0.90 |
| R14_sieve_dash_artifact | grammar 不合且 ink≤60 → `--`（dash 誤讀） | 70 correct | 0 | 0.93 |
| R15_mul_dash_snap | mul `.-` 且 ink≤40 → `--` | 22 correct | 2 | 0.95 |
| R16_mul_range_extend | 15<mul≤30、ink_w 合兩位數、conf≥40 → 接受原值 | 64 accept | 36 | 0.90 |
| R17_mul_decimal_restore | 125/165 → 12.5/16.5（小數點遺失） | 8 correct | 0 | 0.90 |
| R18_quota_unread | quota 未讀（單位數 ink、數字不可辨） | 0 | 29 | — |
| R18b_quota_implausible | quota>300（1206 型） | 0 | 5 | — |
| R19_gender_unread | gender 未讀（ink 不可分、整檔失效為主） | 0 | 85 | — |
| R20_chk_level_unread | chk「標」首字漏讀 | 0 | 1,411 | — |
| R21_sieve_unread | sieve 科目/分數部分未讀 | 0 | 494 | — |
| R22_sieve_gap | 修正後重算序列；仍有 gap → pending | 34 accept | 105 | 0.90 |

關鍵判斷依據：

- **系碼序列錨定**：general/hope/youth 依 row_y0 排序，dept_code 序號
  步進分布 10=7,125、20=239、30=25（合法跳號）、0=14（性別對）。
  前綴不符 139 列多為系統性誤讀（001→601、101→161、108→168、
  099→095/059、100→160/166），序號本身合序列者 127 列直接修正；
  序號亦誤讀者（161622→101022 型）以鄰居差 20 唯一槽位修正 4 列；
  其餘 8 列（如 113_018 末列 183062）保留 pending 附 candidate。
- **倍率值域**：>15 門檻為後處理任意設定。general 內 mul 16/16.5/17/
  18/20/30 且 ink_w=14–16（兩位數印刷寬度）、conf 63–97 者為真實印刷值
  （027042 mul_english=20 四年一致）；ink_w=27–38、conf=0 者為欄位滲漏
  假影，保留 pending。125/165 ink_w=25–26 合 `12.5/16.5` 寬度。
- **dash 語意**：sieve `--` ink 中位數 10、p90=29、p99=50；合法單科
  sieve ink p01=160。grammar 不合且 ink≤60 者（`11`、`國`、`0` 型）
  為 dash 誤讀，改 `--`；mul `.-` ink=28 同理。真未讀者 ink>100，
  保留 pending，`--`（不適用）與 null（未辨識）不混淆。
- **quota/gender 不猜**：quota 未讀者 ink_w=7–8 為單位數，數字本身
  不可辨；gender ink 中位數 無=87/男=92/女=60/未讀=100 不可分，且
  集中於整檔失效（113_002 47 列、111_032 27 列），屬 pipeline 版式
  問題，非後處理可修。

## 4. 抽樣驗證與被拒絕的規則

驗證程式 `scripts/review-adjudicate-validate.py`，結果
`reports/stage4-validation.json`。

| 驗證 | n | 結果 | 處置 |
|---|---:|---|---|
| 人工真值（111_001/114_001 前 13 列）觸及裁決欄 | 1 | 0 錯誤（n 太小，僅供參考） | — |
| 規則抽樣目視（seed 42，每規則隨機 6 欄） | ~72 | 全數合理（系碼序列、格線剝除、dash、倍率寬度） | 保留 |
| chk 跨年填補（相鄰年同系碼） | 34,443 | 錯誤率 14.1% | **拒絕**，僅作 candidate |
| chk 跨年填補（前後年一致） | 17,317 | 錯誤率 5.3% | **拒絕**，僅作 candidate |
| mul 跨年填補（前後年一致） | 16,777 | 錯誤率 7.1% | **拒絕** |
| sieve 跨年填補（前後年一致） | 13,501 | 錯誤率 3.7% | **拒絕**，僅作 candidate |
| 文+截斷跨欄補全模擬（clean 組合截斷） | 898（可判 228） | 錯誤率 10.1% | **拒絕**（R12 pending） |
| 國數* 組合接受（混合模型估計） | 183 | 國數B 型與截斷分布吻合（估計錯誤 22–100%） | **退回 pending**（R10 僅接受數A自等型） |
| sieve dash ink 分離 | dash 34,309 / 合法 8,617 | p99=50 vs p01=160，門檻 60 無重疊帶 | 保留 R14 |

R10 細節：擴展組合 183 欄中 score>15n 者 27 欄證明截斷存在。
以 clean 國英數A自刪「英」模擬，截斷後 score>45 佔 49.2%；
國數A自觀測超限 9/50，混合估計截斷約 18 欄、接受後錯誤約 22%；
國數B 超限比 27% 與純截斷模擬 27.6% 吻合。故國數* 型全數 pending
（131 欄，candidate 附「insert 英 或接受原值」）；數A自/數B社/數A社
超限 0/38（截斷模擬超限率 0.63）與 ≥4 token 組合（截斷需 5 科組合，
不存在）接受 52 欄。

## 5. 剩餘 pending（2,236 列）原因

unresolved 欄次（可重疊）：grammar:chk_chinese 623、sieve_1 649、
chk_social 256、chk_english 212、sieve_2 168、chk_math_a 158、
sieve_sequence_gap 105、gender_invalid 85、chk_science 84、
chk_math_b 78、dept_code_missing 67、sieve_3 43、quota_invalid 29、
mul_implausible 36 欄、dept_code_prefix_mismatch 8、quota_implausible 5、
duplicate_key 2、dept_code_inferred 1。

單一原因 pending 列以 chk_chinese「標」515 列、sieve_1 502 列為主。
後續處理建議（依成本效益）：

1. chk「標」1,411 欄 + sieve 部分未讀 494 欄 + 文截斷 211 欄：
   後處理不可修，需 chk/sieve 欄裁切重 OCR 或人工看原圖；
   candidate（跨年一致值）已附在裁決檔供人工快速確認，
   但錯誤率 3.7–5.3% 不可自動套用。
2. other 1,475 + apcs 220 列：建專用欄位映射後另行解析，
   不應以 general 語意入正式表。
3. dept_code_missing 67 列：114_018（28 列）、114_040 等整檔 code
   欄失效，建議該檔重跑 pipeline（preprocess 塗白修正版）而非逐列猜碼；
   錨點差 30 的候選已附 candidate。
4. gender_invalid 85 列：113_002/111_032 整檔失效，同上重跑。

## 6. 回寫 SQL 草案與 schema 關係

- `sql/ocr-full/00_schema.sql` 的 `sieve_standard_ocr` 是列級 staging 表，
  `sql/ocr-full/insert-*.sql`（20 批、9,622 列）即其載入檔，
  review 列 `review_status='flagged'`。**本草案回寫此表。**
- `sql/exec/02-ocr-v2-schema.sql` 的 `ocr_runs`/`ocr_cells_v2` 是格級
  schema（執行包步驟 5 建空表），尚無載入程式，與 staging 表無 FK 關係；
  本草案不觸及。兩者整合（staging → cells_v2 或正式表）待 coordinator 裁決。
- `sql/stage4-review-writeback.sql`（2.56 MB）：BEGIN; ALTER 加
  `stage4_decision/stage4_adjudication/stage4_at` 三欄；4,407 支 UPDATE
  以 `(academic_year, school_code, source_file, row_y0)` 定位
  （structured 內唯一，0 重複）且守衛 `review_status='flagged'`；
  accept/corrected_accept → `review_status='accepted'`（467 列）、
  reject_header → `'rejected'`（3 列）、pending/pending_template 維持
  `'flagged'`（3,937 列）；欄位修正（含 pending 列的部分修正）一併套用，
  原始值保留於 `raw_fields`/`review_reasons`。末尾驗證 SELECT 後 COMMIT。
- pglast 真文法驗證 PASS：4,411 statements（UpdateStmt 4,407、
  AlterTableStmt 1、TransactionStmt 2、SelectStmt 1），
  `PYTHONPATH=~/workspace/admission-ai-p0-work/pylibs`。
- 前置條件：ocr-full insert 已載入且 review 列為 flagged；
  coordinator 執行前應先在測試 branch 試跑並核對驗證 SELECT 計數。

## 7. 附帶發現（不在 review queue，未裁決）

- clean 列中 sieve 分數 >60 者 37 欄（如 `(國文+英)2018`、`國文196`），
  文法通過但值域不可能，後處理未標記；建議後處理加 score≤15n 檢查。
- general quota=0 共 12 列（clean 6 列）未被標記，quota 值域下限未檢查。
- mul 小數點 snap（25→2.5）未做 ink_w 寬度檢查，真實倍率 25/35
  若存在會被誤 snap；本階段 R16 證明 20/30 為真實印刷值，
  建議複查 snap 規則。

## 8. 狀態

- 完成：原因分布統計、規則裁決程式與全量 4,407 列裁決、抽樣/模擬驗證
  （含 5 類規則因錯誤率過高拒絕/退回）、裁決 JSONL/CSV、回寫 SQL 草案
  + pglast 驗證。
- 部分：accept+corrected 467 列（10.6%）；pending 2,236 列主因
  chk/sieve 未讀（需重 OCR 或人工），非規則可解。
- BLOCKED：other/apcs 專用模板映射（1,701 列）；整檔失效檔重跑
  （114_018 code、113_002 gender 等）；DB 回寫執行（coordinator）。
- 未修改 DB、未 commit/push。
