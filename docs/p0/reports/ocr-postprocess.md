# OCR 區塊偵測與入庫後處理報告

日期：2026-12-30。工作目錄 `~/workspace/admission-ai-p0-work/`。未連 DB，未干擾全量 OCR（`ocr-out/full/` 未讀寫），驗證用 run6 兩張（111_001、114_001）+ 112_002 幾何/標題抽查。

## 1. 區塊標題列特徵（實測）

區塊不是表內標題列，而是**表外**的子表標題：

- 每張子表上方白帶有一行粗體左對齊標題：`【一般校系】`、`【檢定、倍率篩選APCS校系】`（111 年為 `【APCS校系】`）、`【音樂校系】`、`【美術校系】`、`【體育校系】`（後三者見 112_002）。
- 幾何：標題字高 ~22px（資料列文字 ~15px）、x0≈20、標題底距表頭上框 ~5px；`【一般校系】` ink 寬 121px、APCS 標題寬 ~290px（114）/128px（111）。重複頁首重複同一 `【一般校系】` 標題（白帶高 34px），不是新區塊。
- 表頭是全圖最淺底色（相對灰階；絕對值逐年不同：111 表頭 222/資料 192,204，114 表頭 221/資料 191,203，112_002 表頭 201/資料 171,183），故偵測用相對最淺層，不用固定灰階。
- 一般表頭高 (21,40)（111）/(23,44)（112–114）；特殊表表頭較高或多一列：APCS (23,63)/(21,62)、美術 (23,22,23)、體育 (23,22,44)，因欄位定義不同（APCS 觀念題/實作題、音樂多「主修樂器」欄、美術素描/彩繪等），以一般 25 欄模板解析必錯位。
- 註1–3 在子表之間白帶、標題之上；取「表頭上方最後一個 ink cluster」即標題，裁切 `[title_bbox±邊距]` 可隔離（固定 45px 窗會吃到上一表資料列，已修正）。
- **希望組在台大沒有獨立子表**：8 列在 `【一般校系】` 表內，類別只在校系名稱（`希望組甲組(文社法)` 等，OCR 誤讀 希避組/希誤組/希計組/希芝組/希革組）。故需列級 name override：`^希.組|希望組`→hope、`青年儲蓄|儲蓄帳戶`→youth_savings、`APCS`→apcs。hope/youth 出現在 general 表是正常機制、不算衝突；APCS 名稱出現在 general、或 hope 名稱出現在 APCS/other 表才標 `block_conflict`。
- 全 256 張唯一 PNG 幾何掃描（唯讀）：表頭型態以 (23,44)=387、(23,63)=166、(21,40)=127、(23,22,23)=72、(23,22,44)=43 為主，另有少量 (67,)/(68,)/(86,) 等單列高表頭——這些在後處理會落 `other`（geometry）並進 review，不猜類別。

分類政策（不猜）：標題 OCR 關鍵字→general/hope/youth_savings/apcs；讀到括號標題但無關鍵字（音樂/美術/體育校系）→other；標題讀不到且表頭形狀特殊→other（僅證明非一般）；標題讀不到且一般表頭→unknown。標題 OCR 誤讀容錯：`A和PCS`/`ACS校系`→apcs、`一[般股搬班]`→general。

## 2. 程式

| 檔案 | 用途 |
|---|---|
| `scripts/block_detect.py`（CLI 包裝 `scripts/block-detect.py`） | 子表分割（格線+相對底色）、標題 bbox、分類、列歸屬與 name override；`detect(ocr_json, png)` / CLI 輸出 JSON |
| `scripts/block-title-ocr.mjs` | tesseract.js chi_tra+eng、psm 7，批次 OCR 標題裁切（一次 node 呼叫處理全部檔案的標題） |
| `scripts/ocr-postprocess.py` | 輸入 OCR JSON 目錄（可吃 `ocr-out/full`），輸出 structured.jsonl/csv、review-queue.jsonl、quality-report.json/md |
| `scripts/gen-ocr-sql.py` | structured.jsonl → `00_schema.sql` + 分批 INSERT（預設 500 列/批），`ON CONFLICT DO NOTHING` |

後處理要點：

- 正規化重用 `normalize-validate.py` snap 規則，raw 全量保留在 `raw_fields`；校名 OCR 僅交叉驗證，正式校名須以 dept_code 回填（正確率 76.9%）。
- 輸出欄位：year, school_code, dept_code(+inferred/raw), gender, block_category/title/evidence, dept_name_ocr, quota, 檢定×7, 倍率×7（數值，`--`→null 且 `mul_*_raw` 保留區分缺漏/不適用）, 篩選順序×6, tiebreak/tiebreak_star, 每欄 `conf_*`（pipeline 的 min word conf）, review_flag/reasons, soft_reasons, source_file, row_y0/y1。
- Review 分兩級。**Hard（review_flag=true）**：dept_code 缺失/格式錯/校碼前綴不符/序列推論、gender/quota 無效、欄位文法不合（檢定∉{頂,前,均,後,底標,--}、英聽∉{A,B,C,--}、倍率非數字、`sieve` 不合科目 token 文法）、block unknown/other/apcs、block_conflict、sieve 順序跳號、general/hope 內重複鍵。**Soft（僅標記不入 queue）**：雙倍高列、低信心（mean word conf<40；min conf 在 sieve 有 ~40% 為 0，不可用）、code OCR 失敗回收列。
- SQL schema 補完報告 §7：加 block_title/evidence、mul_*_raw、confidences、review/soft reasons；gender/block_category NOT NULL（`unknown` sentinel）使唯一鍵成立，dept_code 仍可 null（禁止猜）；唯一鍵含 `row_y0`（音樂等 other 區塊同系同性別可合法重複、APCS 與 general 可同代碼），此為 staging 表，正式表須自訂更嚴格鍵。SQL 未連 DB 驗證（環境無 pglast/psql），語法依構造產生，入庫前應先在測試 DB 試跑 `00_schema.sql` + 第一批。

使用方式（全量跑完後）：

```bash
cd ~/workspace/admission-ai-p0-work
python3 scripts/ocr-postprocess.py ocr-out/full --png-dir png --out-dir ocr-out/post
python3 scripts/gen-ocr-sql.py ocr-out/post/structured.jsonl --out-dir sql/ocr-full
```

## 3. run6 驗證數字

標題偵測：111_001 與 114_001 各 5 張子表（4×`【一般校系】`含重複頁首 + 1×APCS），標題 OCR 全數正確分類（conf 62–91；114 APCS 標題誤讀 `A和PCS` 靠容錯規則救回，111 首表 `【一般校人系』】` 靠關鍵字救回）。112_002 抽查 7 張子表：general×3、APCS（誤讀 `ACS校系` 救回）、音樂/美術/體育→other，全對。

| 年 | 列數 | general | hope | apcs | unknown/other | dept 缺失 | 推論 | 前綴不符 | 文法不合欄位 | review queue | soft 標記 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 111 | 74 | 65 | 8 | 1 | 0 | 0 | 0 | 0 | 25 | 23 | 67 |
| 114 | 76 | 67 | 8 | 1 | 0 | 0 | 3 | 1 | 7 | 8 | 42 |

- general 唯一 dept_code：111 年 64、114 年 66（001082 男/女各一列）。與 historical 51 系的差額，區塊拆分只解釋 9 列（hope 8 + apcs 1），其餘差額應為 historical 本身不完整，不能反推 OCR 多抓。
- 114 前綴不符 1 列：希望組丁組 `061712`（應為 001712 的 OCR 誤讀），已標記未自動修正。推論 3 列（001072、001202、001502）標記待驗。
- 文法不合以 sieve_1 為主（111:16、114:2），多為折行截斷（`會)43`、`自然)40`、`學A+自然)51`）；已放寬文法接受缺左括號與 `數A/數B/國英/社自` 縮寫，避免誤報。
- APCS 列欄位錯位實證：114_001 APCS 列 quota OCR 為 null、檢定欄讀到 `標`；111_001 APCS 列 gender/quota 皆 null——皆已進 review，APCS 列不應以一般欄位語意入正式表。
- `--no-title-ocr` fallback 驗證：general 全落 unknown（不猜）、hope/apcs 靠 name override 仍正確，review queue 增至 142/150——標題 OCR 是必要的。
- 產出：`ocr-out/post-run6/`（structured.jsonl/csv、review-queue.jsonl 31 列、quality-report.json/md）、`sql/ocr-run6/`（schema + 2 批 INSERT，batch=100 示範）。

## 4. 未驗證 / 風險

- youth_savings：run6 與 112_002 均無實例，規則（標題/名稱關鍵字）未經真實樣本驗證；全量跑完後應查 quality-report 的 block 分布與 per-file 標題清單，確認是否有 `【青年儲蓄帳戶組】` 獨立子表或名稱型態不同。
- 標題 OCR 全量成本：每校 ~3–7 個標題裁切、批次單 worker，256 校估計數分鐘量級（run6 兩校含分割共 ~8 秒）；未實測全量。
- 少量特殊表頭型態（(67,)/(86,) 等）未抽查其標題，預期落 other+review；若其中含 general 變體，會被保守排除而非誤入。
- dept_code 推論/前綴不符僅標記不修正；正式入庫前須以官方 inventory 做存在性驗證並回填校名。
