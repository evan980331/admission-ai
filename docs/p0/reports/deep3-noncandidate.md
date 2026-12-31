# deep3 非候選 3,824 列欄位歸屬 AI 逐列目視確認

日期：2026-12-31。範圍：112/113 年 `block_category='general'` 共 3,980 列，扣除 deep2 候選 156 列後之非候選 **3,824 列**（112 年 1,900 列、113 年 1,924 列；id 2421–7274 非連續；來源 124 個 PNG）。

## 結論

- AI 逐列目視 **3,824 列全數完成、無缺漏**。每列對照 16 格（quota、chk 六科、chk_listening、mul 六科、mul_combo、sieve_1），合計 **61,184 格**；其中 chk/英聽/mul/組合 14 格/列口徑為 53,536 格。
- **未發現串列/欄位錯位**：chk 六科、英聽、mul 六科、組合、quota 之欄位歸屬與值，3,824 列目視皆與 DB 現值一致（除下述 2 格判不了字形）。
- 發現 **sieve_1 值錯誤 6 格**（6 列），已修正並套用 DB（見下）。
- 保留標記 **2 格**（字形「25」vs 現值 2.5，判不了，不改）。
- sieve_1 格式變體（縮寫 vs 展開式、括號有無）記錄 **136 格**，語意相同，未修正（見下）。

## 方法

1. DB 現值唯讀重匯（9,622 列；與 deep2 舊匯出差 33 格，皆 deep2 hash-A 已套用之 sieve 修正，無一落在本範圍），以此為對照基準。
2. 程式僅裁切/渲染：`scripts/deep3-noncandidate-rowsheets.py` 依年度、校碼、id 排序，每張 sheet 20 列、scale 1.35，裁原圖 quota→sieve_1 區（geometry `v[3]`–`v[19]`），共 192 張（末張 4 列）；每列下方紅色標籤顯示 DB 現值 16 格。Manifest：`reports/deep3-noncandidate-evidence/manifest.json`。
3. 判讀全由 AI 逐列目視原圖列裁切，逐格讀字形與欄位位置對照標籤現值；程式/OCR 未代判。可疑列另產放大裁切（標欄位界線）複核後才下 verdict。
4. 逐批 verdict：`reports/deep3-noncandidate-evidence/ai-visual-verdicts.jsonl`，192 批，每批含 sheet、row_range、id_first/id_last、全部列 id、errors。程式核對：192 張、列數總和 3,824、id 序列與 manifest 完全一致、無重複無缺漏。

## 異常列與修正（6 格，皆 sieve_1）

| id | 年度/dept_code | before（DB 現值） | after（原圖字形） | sheet |
|---|---|---|---|---|
| 4718 | 112/130052 | 國社10 | 國社14 | nc-088 |
| 4899 | 113/001402 | 國英數A自49 | 國英數A自42 | nc-097 |
| 5600 | 113/016222 | (數學A+自然)23 | (數學A+自然)25 | nc-126 |
| 6849 | 113/059442 | 國文4 | 國英4 | nc-172 |
| 7148 | 113/130072 | 國社16 | 國社10 | nc-185 |
| 7152 | 113/130112 | 國社16 | 國社10 | nc-185 |

6 格皆經放大裁切複核（`reports/deep3-noncandidate-evidence/zoom-<id>.png`）。

套用流程（fail-closed）：

- Dry-run（唯讀）：`sql/deep3/deep3-noncandidate-dryrun.sql` → before_match=6、after_match=0（`evidence/dryrun.log`）。
- 修正：`sql/deep3/deep3-noncandidate-corrections.sql`，建 audit 表 `sieve_standard_ocr_deep3_noncandidate_audit`（before/after/method 逐格保留），UPDATE 帶 before guard，經 `scripts/neon_exec.py --batch` 單一 transaction 套用；13 statements，6 INSERT + 6 UPDATE rowCount 皆 1（`evidence/apply.log`）。
- 驗證：`sql/deep3/deep3-noncandidate-verify.sql` → audit_rows=6、before_match=0、after_match=6（`evidence/verify.log`）。

## 保留標記（判不了，不猜、不改）

字形「25」無小數點、DB 現值 2.5，共 2 格，與 deep2 候選列 8 格同型（語意值判不了，待官方資料或使用者裁決）：

- id4004（112/044102）`mul_chinese`：字形 25 vs 現值 2.5（nc-059）。
- id6437（113/044082）`mul_chinese`：字形 25 vs 現值 2.5（nc-156）。

兩格皆緊鄰 deep2 已標記列（4003、6438），但未被 deep2 候選掃描選入；本線目視補出。連同 deep2 8 格，此型共 10 格待裁決。

## 格式變體（記錄，不修正）

sieve_1 字形與現值僅格式差異、語意相同者記錄 136 格（90 筆 verdict entries，部分合併列 id）：縮寫 vs 展開式（如字形「國英數B社43」vs 現值「(國文+英文+數學B+社會)43」）、括號有無（如字形「(國文+英文)24」vs 現值「國文+英文24」）。未統一格式、未改 DB；若後續要做 sieve 文字正規化，此清單在 verdict 檔 `format_variant_semantic_same` 可直接取用。註：此計數為目視時逐筆記錄數，可能有少數同型未逐筆登錄，不應視為全表格式變體總數。

## 方法限制

- 標籤錨定風險：sheet 標籤顯示 DB 現值有助對照，但可能使判讀偏向放行；對策為逐格讀原圖字形、可疑即放大複核（本線 6 格錯誤與 2 格保留皆由此抓出）。仍不能排除極少數形近字（如 6/8、國文/國英類）在 20 列/張密度下被錨定放行的殘餘風險。
- 本線只驗 quota→sieve_1 16 格；sieve_2–6、tiebreak、dept_name、gender 等不在本範圍，其正確性不由此結論背書。
- 欄位歸屬以 laneA geometry 切欄為準；geometry 本身若整頁偏移，列裁切會同步偏移——但裁切圖含原圖格線，目視時字形皆落在格內，未見整頁偏移跡象。
- 「25 vs 2.5」與格式變體屬語意/正規化問題，目視只能確認字形，不能判定官方語意值。
- 結論僅覆蓋非候選 3,824 列；候選 156 列結論見 deep2 報告，兩者合計 112/113 general 3,980 列欄位歸屬（16 格口徑）已全數 AI 目視。

## 產出檔案

- `reports/deep3-noncandidate.md`（本報告）
- `reports/deep3-noncandidate-evidence/ai-visual-verdicts.jsonl`（192 批）
- `reports/deep3-noncandidate-evidence/manifest.json`
- `reports/deep3-noncandidate-evidence/{dryrun,apply,verify}.log`、`zoom-*.png`（6 張）
- `scripts/deep3-noncandidate-rowsheets.py`、`scripts/deep3-append-verdict.py`
- `sql/deep3/deep3-noncandidate-{dryrun,corrections,verify}.sql`
- DB：audit 表 `sieve_standard_ocr_deep3_noncandidate_audit`（6 列）；`sieve_standard_ocr` 修正 6 格。未做 Git commit/push。
