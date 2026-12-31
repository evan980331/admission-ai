# deep2 OCR hash-A：程式層逐 hash AI 目視確認（上半）

日期：2026-12-31。對象：`sieve_standard_ocr`（9,622 列）程式定值層中 hash_majority＋kNN＋canon，扣已定版分歧/未驗證 hash。

## 結論

- AI 目視 **5,317 pool-hash／61,976 格**（37 張 sheet，逐 hash 原圖裁切放大判讀；程式僅抓取/裁切/分組/渲染/量化/入庫，未以多數決/kNN/canon/抽樣代替判讀）。此 61,976 格由 program_rule 升級為 **ai_visual**（hash 層：同 pool-hash 字形相同，逐 hash 判讀覆蓋其全部格）。
- 推翻 **11 hash／30 格**；另多標籤組 2 hash 少數標籤 **3 格**與目視讀值不符。合計修正 **33 格**，已套用（dry-run 先行、guard+before、單 transaction、audit 表 `sieve_standard_ocr_deep2_hashA_audit` 33 列保留）。
- 判不了 **0 hash／0 格**（碎片格字形均可辨，見下）。

## 口徑（含與任務書數字差異）

任務書「hash_majority 約 2,334 hash/47,701 格＋kNN 260 hash/4,230 格＋canon 273 hash」混了兩個 kNN 母體，須明載：

1. repairC predictions 中 knn 為 260 pool-hash／9,848 格（gender 9,618/98 hash、chk 187/127、chk_listening 43/35）。
2. 4,230 格是 residual-lane3 sieve 模板 kNN-agree 層（在 predictions 中屬 unverified sieve）。

本線兩者都做。已定版扣除：predictions 中 method 以 hash_majority/knn/canon 開頭者，扣除 (pool,hash) 在 lane3 pool_disag＋unv_other verdict 集（423 pool-hash）者。sieve kNN-agree 精確集合不可完全重建（deep-lane1 報告明言），以集合差定義：sieve unverified 11,170 − deep-lane1 sieve-manifest 已目視 5,732 − lane3 AI 集（sieve_disag/disag2/domain hash、group_manifest 格、accept_ids 列、lane3 corrections 格）＝4,124 格／2,476 hash（與 4,230 差 106 格；含 deep-lane1 抽樣 sample-sieve-prog 240 格仍在此集內，本線以 hash 層再目視）。tier 名 `sieve_knn_agree`。

| tier | hash | 格 |
|---|---:|---:|
| hash_majority | 2,317 | 47,368 |
| knn（predictions） | 259 | 9,847 |
| canon | 265 | 637 |
| sieve_knn_agree（lane3 模板 kNN 層重建） | 2,476 | 4,124 |
| **合計** | **5,317** | **61,976** |

差額來源：hash_majority 2,334→2,317、47,701→47,368（已定版扣除）；knn 260→259、9,848→9,847（已定版扣除 1 hash/1 格）；canon 273→265、779→637（instrument pool_disag 已定版 8 hash/142 格）；sieve kNN-agree 4,230→4,124（重建定義差 106 格）。

| pool | hash | 格 |
|---|---:|---:|
| chk | 528 | 15,550 |
| mul | 330 | 11,707 |
| bot_chk | 65 | 640 |
| bot_mul | 101 | 1,581 |
| quota | 864 | 7,331 |
| code | 167 | 1,156 |
| gender | 98 | 9,618 |
| chk_listening | 51 | 169 |
| tiebreak | 9 | 6,472 |
| instrument | 265 | 637 |
| sieve | 2,839 | 7,115 |

## 方法

- `scripts/deep2-hashA-prepare.py`（程式僅輔助）：唯讀匯出 DB 9,622 列、依 predictions＋lane3/deep-lane1 證據定義目標集、依 geometry 自原圖 PNG 裁切每 hash 代表格、拼 sheet（每格標 DB 現值紅字＋`#idx n=格數 tier` 藍字，依 pool→標籤→n 降序，同值相鄰助 outlier 辨識）。
- AI 逐張目視 37 張 sheet、逐 hash 比對印字與 DB 標籤，verdict 逐張記錄於 evidence `ai-visual-verdicts.jsonl`（hash_range 連續覆蓋 #0–#5316，無缺漏）。
- 判讀規則：記法差異語意一致不計錯（如組合縮寫國英數A自、code 標籤顯示去前導零但印字 6 位與 DB dept_code 一致）；單科漏字計錯（deep-lane1 先例：國9→國文9、英12→英文12）；碎片格字形可辨判讀一致（chk #196/#197/#206 左截碎片「均標」、#428–431 碎片「後標」均可辨），不可辨者保留標記——本次無此情形。
- 目標格 DB 現值 vs repairC 預測不一致 26 格：23 格屬 lane3/deep-lane1 已修正（sieve 國文16/英文16→10 型、chk 均標→後標），剩 3 格即下述多標籤少數格，本次一併修正。

## 推翻與修正（33 格）

推翻 11 hash（sieve-00，DB 單科縮寫漏「文」字，印字為國文N）：

| idx | tier | DB→目視 | 格 |
|---|---|---|---:|
| 2552 | hash_majority | 國2→國文2 | 6 |
| 2553–2555 | sieve_knn_agree | 國2→國文2 | 4 |
| 2556 | hash_majority | 國4→國文4 | 14 |
| 2557 | sieve_knn_agree | 國4→國文4 | 1 |
| 2558–2561 | sieve_knn_agree | 國6→國文6 | 4 |
| 2562 | sieve_knn_agree | 國9→國文9 | 1 |

多標籤組 2 hash（多數標籤與目視一致，少數標籤格修正）：#3087 國文9（6 格）/國9（2 格：id 8601、9379 sieve_2→國文9）；#3135 國英17（4 格）/(國文+英文)17（1 格：id 9522 sieve_1→國英17）。

修正彙總：國4→國文4 共 15 格、國2→國文2 共 10 格、國6→國文6 共 4 格、國9→國文9 共 3 格、(國文+英文)17→國英17 共 1 格。逐格清單（id/field/before/after/idx/tier）見 evidence `corrections.json`。全為 sieve_1/sieve_2 純欄位，無 jsonb、無 dept_code 連動。

## SQL 與驗證

- `sql/deep2/deep2-hashA-dryrun.sql`：唯讀 SELECT 驗 before guard——before_match=33、after_match=0，吻合。
- `sql/deep2/deep2-hashA-corrections.sql`：CREATE audit 表＋逐格 INSERT audit（ON CONFLICT DO NOTHING）＋UPDATE…WHERE id AND 欄位=before；以 `scripts/neon_exec.py --batch` 單 transaction 套用，67 statements，33 UPDATE rowCount 均為 1（log：evidence `apply.log`）。
- `sql/deep2/deep2-hashA-verify.sql`：套用後 audit_rows=33、before_match=0、after_match=33，mismatch 0。

## 證據

`reports/deep2-ocr-hash-A-evidence/`：`ai-visual-verdicts.jsonl`（37 sheet verdict）、`manifest.json`（sheet→idx/pool/hash/tier/label/n/rep）、`groups-summary.json`（5,317 hash 摘要）、`corrections.json`（33 格）、`stats.json`、`apply.log`。Sheet PNG 在 `/tmp/deep2A/sheets/`（37 張，/tmp 可能被系統清除；可由 `scripts/deep2-hashA-prepare.py` 決定性重產，manifest 已複製至 evidence）。

## 殘餘與限制

- 判不了 0；無保留標記格。
- hash 層判讀確認的是字形讀值；幾何串列欄位歸屬（格屬於哪一欄）非 hash 目視可判，不在本線範圍（deep-lane1 限制同）。
- sieve kNN-agree 為集合差重建（4,124 格），與 lane3 原始 4,230 格差 106 格無法逐格歸因；該差額格若未被其他線覆蓋，仍屬 program_rule。
- mul_*_raw/confidences 等衍生欄不同步（既有限制）；本次修正僅 sieve 文字欄，不受影響。
