# Deep2 OCR 程式層逐 hash AI 目視確認（下半 B 線）

日期：2026-12-31。範圍：digit 類＋shape dash 字形＋shape 欄位歸屬串列候選列（112/113 general）。
方法：AI 逐 hash 目視原圖 ink-bbox 裁切、逐候選列目視原圖列裁切給 verdict；程式僅做分組、裁切、標籤、候選掃描與量化，不代判。逐批 verdict 見 `deep2-ocr-hash-B-evidence/ai-visual-verdicts.jsonl`（58 批），hash→格對照見同目錄各 manifest，候選列與入選理由見 `shape-candidates.json`。

## 結論

- digit：5,969 hash／7,627 格全數目視。推翻程式 pred 2 hash／3 格（字形「3」、pred「1」），但現值已是 3（前線列目視修正），**需修正 0 格**。
- shape dash：46 pool-hash（14 種字形）／162,192 格，exemplar 全格裁切目視字形皆 `--`，**字形推翻 0**。其中 7 個 exemplar 為 056 偏移裁切的邊緣 dash 碎片／跨欄雙 dash，字形仍為 dash，欄位歸屬由候選列裁切判定（見下）。
- shape 欄位歸屬：112/113 general 3,980 列程式掃描出候選 156 列，逐列目視 chk／英聽／mul／組合（2,184 格，其中現值 `--` 1,399 格）＋quota／sieve_1。**未發現新的串列錯誤**；056 十列現值與原圖一致（前線 33 格修正成立）。例外僅：8 格「25」字形 vs 現值 2.5 保留標記、2 列表頭 junk 列標記（下述）。
- 本線**無 DB 寫入**：目視結果與現值相符者不需修正；不符的 8 格屬判不了保留（不猜），故不產修正 SQL、不執行 `neon_exec.py --batch`，無新 audit 表。

## 量化

| 類別 | hash 目視 | 涵蓋格 | 推翻 pred | 現值需修正 |
|---|---:|---:|---:|---:|
| digit code | 4,112 | 5,172 | 0 | 0 |
| digit quota | 1,452 | 1,896 | 0 | 0 |
| digit mul/bot_mul | 405 | 559 | 2 hash／3 格 | 0（現值已正確） |
| digit 合計 | 5,969 | 7,627 | 2／3 | 0 |
| shape dash（字形） | 46 pool-hash | 162,192 | 0 | 0 |
| shape 歸屬候選列 | 156 列 | 2,184（chk/英聽/mul/組合） | 串列 0 列 | 0 |

digit hash 組大小：1 格 4,343 組、2 格 1,625 組、34 格 1 組（bot_mul「10」）。同 hash＝同 ink bitmap，exemplar verdict 傳播至組內格；此傳播只定字形，不定欄位歸屬。

## digit 推翻明細（pred 錯、現值對）

| hash | pred | 目視 | 格 |
|---|---|---|---|
| `c38ad16eeb167b12` | 1 | 3 | id4306、6742 mul_combo，現值 3 |
| `faa4bf5ca21c5018` | 1 | 3 | id6741 mul_combo，現值 3 |

056 偏移裁切使 digit_comp（maxd=15）誤判；字形本身為完整「3」。其餘 5,967 hash 目視與 pred／現值一致，含 code 4,112 hash 逐位核對、quota 1–159、mul 小數值（2.5–16.5 等）與 15/20/24/25/30。

## shape dash 字形

46 pool-hash exemplar 全格裁切（非僅 bbox）目視皆雙短橫 `--`，含寬字形 w=37/38/53（056 跨欄雙 dash，idx43–45）與邊緣碎片（idx0/1/2/5，056）。idx5 group（mul `6c4f87d4a0d1d335`，10 格）含 4 格現值 9（id4308/4309/6744/6745 mul_social，前線列目視修正）與 6 格 `--`：hash 傳播不適用於該 4 格，歸屬已由候選列裁切複核為 9，正確。

## 候選列掃描與目視

掃描範圍 112/113 general 3,980 列。入選特徵（任一命中，程式僅選列）：
geometry scale≠1.0 檔案、chk/mul/英聽格 unverified、knn 定值、chk 字形寬異常（w<18 或 w>34 且非 dash）、mul 碎片 bitmap（w≤5）、shape dash 寬字形（w≥20）、chk/mul 區 ink 觸格邊 ≥12px。

結果：候選 156 列（112 年 95、113 年 61）；已知 056 串列十列（4305–4309、6741–6745）全數入選（正對照通過）。逐列目視原圖 quota→sieve_1 區裁切，對照現值 chk 六科／英聽／mul 六科／組合／quota／sieve_1：

- 146 列全符，無串列；含 056 十列，現值（含 chk 後標、mul 9/9/9、組合 3、英聽 B）與原圖一致。
- 8 格保留標記（下節），所屬列其餘格全符。
- 2 列表頭 junk（下節）。

非候選 3,824 列僅表示程式掃描無上述異常，**不是** AI 目視確認；111/114 年與 other/apcs/hope/youth 列不在本線歸屬檢查範圍。不得據此宣稱全表欄位歸屬已驗。

## 保留標記（判不了，不猜、不改）

「25」字形 vs 現值 2.5，共 8 格：id3811 mul_math_b、id3826/6267 mul_combo（036282）、id3827/6268 mul_combo（036292）、id4003/6438 mul_chinese（044092）、id6885 mul_social。字形放大目視為「25」、無小數點（w=14–15；真 2.5 字形 w=19–20 且小數點可見），但與 lane3 既有保留裁決（mul「25」字形、DB 2.5、維持不改）相同，語意值（25 或印刷省略小數點的 2.5）無法由原圖單獨判定，維持現值並標記，待官方資料或使用者裁決。

表頭 junk 列 2 列：id4166（112）、id4919（113），原圖為表頭（招生名額／國文／英文…），DB 內 chk/mul 值無意義。保留標記；刪除與否屬資料清理裁決，不在本線執行。

## 方法限制

- Sheets 以 pred 值分組、同值相鄰並顯示標籤（沿 deep-lane1 格式），利於抓離群字形，但有標籤錨定風險；code 逐位、quota/mul 逐值核對，離群者（mul「1」組字形 3、「25」組）均被抓出並放大複核。
- hash exemplar 定字形；組內另一格若欄位歸屬錯誤（如 056 型串列），hash 目視無法發現——此風險由候選列裁切覆蓋 112/113 general 異常列，非候選列與其他年度／類別仍為殘餘風險。
- 候選掃描特徵以 056 型幾何串列為設計目標，正對照（已知十列）全入選；其他型態的歸屬錯誤若不觸發任一特徵，不在本線覆蓋內。

## 產出與重現

- `reports/deep2-ocr-hash-B-evidence/ai-visual-verdicts.jsonl`：58 批 verdict（shape 1、digit-mul 3、digit-quota 8、digit-code 26、候選列 20）。
- 同目錄 manifest：`digit-code-manifest.json`、`digit-quota-manifest.json`、`digit-mul-manifest.json`、`shape-dash-manifest.json`、`candidate-manifest.json`、`shape-candidates.json`、`sheet-stats.json`。
- 程式（僅輔助）：`scripts/deep2-ocr-hash-B-lib.py`、`scripts/deep2-ocr-hash-B-sheets.py`、`scripts/deep2-ocr-hash-B-candidates.py`、`scripts/deep2-ocr-hash-B-rowsheets.py`。Sheets 圖檔在 `/tmp/deep2b/`，可由上述程式重產。
- DB：本線僅唯讀 SELECT 匯出（9,622 列），無寫入、無 SQL 執行。
