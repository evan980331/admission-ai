# 111-114 OCR 方法重做與驗證報告

日期：2026-12-30。工作目錄 `~/workspace/admission-ai-p0-work/`，未連 DB，未改 repo。

## 1. 版面確認

PNG 是「大學申請入學招生 各校系篩選標準一覽表」（一階篩選標準表），**不是**錄取結果表。
欄位共 25 欄：

| 群組 | 欄位 |
|---|---|
| 基本 | 校系代碼、性別要求、校系名稱、招生名額 |
| 檢定標準 ×7 | 國文、英文、數學A、數學B、社會、自然、英聽（值：頂/前/均/後/底標、`--`、英聽 A/B/C） |
| 篩選倍率 ×7 | 國文、英文、數學A、數學B、社會、自然、學測科目組合（值：整數或 x.5、`--`） |
| 通過倍率篩選最低級分 ×6 | 篩選順序一～六（值如 `社會13`、`(國文+英文)27`、`國英數B社53`、`--`） |
| 同級分超額篩選 | `*` 或 `--` |

注意：
- `historical_results` 的 applicants/screened/admitted/waitlisted **不在此表**；只有 quota 與此表重疊。此表產出的是「篩選標準」資料，不能直接填 historical_results。
- 同一 dept_code 可重複（001082 男/女各一列，性別區分）；唯一鍵須含 gender。
- 表內有多個區塊（一般校系、希望組、青年儲蓄帳戶、APCS 等）。114_001 共 76 列、111_001 共 74 列，遠多於 historical 的 51/48 系——差額即非一般區塊。區塊類別目前未擷取，入庫前須補 block header 偵測，否則會把希望組等混入一般校系。
- APCS 區塊欄位定義不同（APCS觀念題/實作題），以一般模板解析該列欄位會錯位，須獨立處理或標記排除。
- 篩選順序欄文字可折行，列高 22px 或 43px（雙倍高）。

## 2. 舊資料為何不可用（抽查）

- repo `data/research/ground-truth/ground-truth-p611-ground-truth-v0.1.0.json`：`records: []`，無真值。
- `data/research/p610/cell-ocr-runs/cell-ocr-111_001-.../cell-ocr-111_001.json`：cell 座標如 `[13,173,22,190]`，與 2020×3041 影像尺度不符（疑似在縮小圖上切格），且多數 cell 空值/confidence 0——與 DB ocr_cell_results 全 0/pending 的症狀一致，根源是切格幾何錯誤，不是 tesseract 本身。
- `data/research/p85-dataset/historical_admissions-*.json`：111_001 001012 quota=23（圖上 21，23 是 114 的值）、001192 quota=182（圖上 25），不可作真值。
- `data/research/gemini-ocr/111_001.gemini.json`：001042 哲學系誤作「經營學系」、001082 戲劇學系誤作「翻譯學系」且代碼拆成 001081/001082，不可作真值。
- 因此驗證真值改為人工目視轉錄 111_001 與 114_001 前 13 列（001012–001122，含男/女重複列），共 26 列 × 25 欄 = 650 格，存 `scripts/ground-truth-001.json`。

## 3. 方法（最終版）

程式：`scripts/preprocess.py` + `scripts/ocr-pipeline.mjs` + `scripts/normalize-validate.py`
（tesseract.js 5.1.1，`npm install tesseract.js@5`；traineddata 用 tessdata_best 的 chi_tra 13MB / eng 15MB，放在 `tessdata/`——repo 根目錄 chi_tra 2.37MB 是 fast 版、origin/main 無 `data/research/tessdata/`，故下載 best 版）。

1. **二值化**：文字像素值 0、列底色 191–226、背景 255，閾值 <128 完美分離。灰階原圖直接 OCR 是舊失敗主因之一。
2. **格線偵測**：水平線以列暗像素比例 >0.45 偵測；垂直欄界用 25 欄固定模板（x=9,89,165,538,615,…,2006）做 scale/dx 擬合。全 256 張唯一圖 scale 均為 1.0、dx 0–3（111 年 dx≈2–3，112–114 dx≈0）；寬度 2008/2488/2828 差異只是右側白邊，表格本體同尺度。
3. **去格線 + 分欄 strip**：抹除格線後逐欄切 strip，3 倍放大、筆畫膨脹 1px（MinFilter 3）、加白邊。
4. **逐欄 OCR profile**（psm 6，4 個 worker：eng×2、chi_tra×2）：
   - code/quota：eng，whitelist 數字
   - gender：chi_tra，whitelist 無男女
   - name：chi_tra（chi_tra+eng 會把整列誤讀成拉丁字母，如 HENER）
   - 檢定 ×6：chi_tra，whitelist 前標均頂底後-；英聽：eng，whitelist ABC-
   - 倍率 ×7：eng，whitelist 0123456789.-
   - 篩選順序 ×6：chi_tra，whitelist 國文英文數學社會自然英聽自社AB+()數字-（chi_tra+eng 會把「自然」讀成 B/BA）
   - 同級分：eng，whitelist *-
5. **列組裝**：以 code 欄 6 位數字 word 的 y 中心錨定資料列，其餘欄 word 依 y 落入列區間歸屬（保留 tesseract 原始字序，自行依 cx 排序會打亂中文順序）。
6. **列回收**：code OCR 失敗的列，以「區間高 18–50px 且 code/name/quota 格 ink 量達門檻且非表頭」回收；dept_code 缺失時若前後列代碼差恰 20，推論中間值並標 `dept_code_inferred`。
7. **正規化 snap**（`normalize-validate.py`，保留 raw 值與 confidence 另存）：
   - 檢定：頂/前/均/後/底 → 補「標」；空值/`-` → `--`
   - 倍率：小數點遺失還原 `25→2.5`、`35→3.5`、`55→5.5`（兩位數且 >15 且尾數 5）
   - 篩選：`自9→自然9`、`國7→國文7`、`國英國→國英數`、缺右括號補 `)`
   - 校名：尾字 銷/償 → 系、`學人系→學系`
   - 同級分：OCR 值優先，否則以 ink 形狀判定（星號約方形 blob、`--` 寬而扁），ink 量本身跨年度不可比（114 的 `*` ink=24、111 的 `--` ink=50）

## 4. 驗證結果（26 列人工真值，650 格）

| 方法 | 整體正確率 | 數字欄（code+quota+倍率） |
|---|---|---|
| 全頁原圖 chi_tra+eng psm6（114_001，155s，meanConf 58） | 不可用（欄位錯亂） | — |
| 分欄 strip、未膨脹（run2） | 77.5% (504/650) | 82.1% |
| + 筆畫膨脹（run3） | 89.2% (580/650) | 94.9% |
| + 列回收 + ink 形狀判定（run4） | 92.3% (600/650) | 94.9% |
| + sieve 改 chi_tra 單語、英聽改 eng（run5） | 93.4% (607/650) | 94.9% |
| + snap 規則 + 代碼序列推論（run6，最終） | **97.7% (635/650)** | **98.7% (231/234)** |

最終版逐欄（run6，114_001 32.6s/76列、111_001 35.0s/74列）：

| 欄位 | 正確率 |
|---|---|
| code | 100% (26/26，含 1 列序列推論) |
| gender | 100% (26/26) |
| quota | 100% (26/26) |
| 檢定 ×7 | 98.9% (180/182) |
| 倍率 ×7 | 98.4% (179/182) |
| 篩選順序 ×6 | 98.1% (153/156) |
| 同級分 | 96.2% (25/26) |
| 校系名稱 | 76.9% (20/26) |

泛化抽查（無真值，目視核對）：114_008（中原，42列，21.3s）前 8 列 code/name/quota 全對、sieve 僅缺字（自9→snap 後自然9）；111_002（67列，47.4s）前列正確；114_112（康寧，2列，5.3s）2 列全對。

## 5. 失敗模式（剩餘 15 格錯誤）

- **校名混淆字**（6 格）：哲→昔、質→發/買、歷→醫、物→飛。校名不應以 OCR 為準——dept_code 正確時以官方 inventory/跨年對照表回填校名，OCR 校名僅作交叉驗證。
- **雙倍高列**（111_001 001032，歷史學系）：倍率 3,3,3 讀成 5,--,5，sieve 折行 `(國文+英文+社會)43` 只讀到 `會)43`，同級分 `--` 誤判 `*`。此列貢獻 5 格錯誤。緩解：雙倍高列單獨標記進 review queue，或對該列做 cell 級重 OCR。
- **檢定缺字**（2 格）：均標整格漏讀（111 的 chk_math_a 欄）。
- **sieve 缺字**（1 格）：國英數B社54 → 國英B社54（缺「數」）。
- **sieve 數字混淆**（1 格）：社會10 → 社會16（0→6）。
- 未在真值範圍但已觀察：APCS 區塊欄位錯位、區塊類別未擷取、小校 fit_score 低（114_112 為 0.10）但結果仍正確。

建議入庫門檻：confidence <60 或 snap 後仍不合文法（檢定∉{頂,前,均,後,底標,--,A,B,C}、倍率非數字/`--`、sieve 不合 `^\(?[科目token]+\)?\d+$`）的格子進 review queue，不直接入正式表。111 年整體 confidence 明顯低於 114（sieve_1 meanConf 27.5 vs 72.5），但正確率接近——confidence 只能當相對排序，不能跨年度用同一絕對門檻。

## 6. 全量耗時估計

- PNG 已抓齊 273 張，去重後 256 張唯一（64校×4年；重跑檔 byte-identical，`--dedupe` 處理）。
- 單張耗時約與圖高成正比（≈9–11 ms/px 高，4 worker）：001 校（3011px）約 33s、008（1800px）21s、112（928px）5s。
- 256 張圖高總和 484,742px，預估全量 **約 73–89 分鐘**（單機 4 核；已飽和，加 process 無益）。

重跑全量：
```bash
cd ~/workspace/admission-ai-p0-work
node scripts/ocr-pipeline.mjs --dedupe --out ocr-out/full png/*.png
```
輸出每張 `<year>_<school>.json`（含每欄 raw value、min word confidence、words、ink 量/形狀、geometry fit）與 `.tsv`，及 `summary.json`。

## 7. 入庫 schema 建議

不要沿用 ocr_cell_results 的 cell 級 pending 模式；以「列 × 欄位」為單位、raw 與 normalized 並存：

```sql
CREATE TABLE sieve_standard_ocr (
  academic_year   smallint NOT NULL,
  school_code     char(3)  NOT NULL,
  dept_code       char(6),              -- null = 未能辨識，禁止補 0/猜測（推論值另標）
  dept_code_inferred boolean NOT NULL DEFAULT false,
  gender          text,                 -- 無/男/女
  block_category  text,                 -- 一般/希望組/APCS...（待補偵測，未補前勿入正式表）
  dept_name_ocr   text,                 -- 僅交叉驗證，正式校名以 inventory 回填
  quota           smallint,
  chk_chinese text, chk_english text, chk_math_a text, chk_math_b text,
  chk_social  text, chk_science text, chk_listening text,   -- 頂標/前標/均標/後標/底標/--/A/B/C
  mul_chinese numeric(4,1), mul_english numeric(4,1), mul_math_a numeric(4,1),
  mul_math_b  numeric(4,1), mul_social  numeric(4,1), mul_science numeric(4,1),
  mul_combo   numeric(4,1),             -- '--' 存 null，另以 raw 區分缺漏與不適用
  sieve_1 text, sieve_2 text, sieve_3 text,
  sieve_4 text, sieve_5 text, sieve_6 text,  -- 原始字串如 '(國文+英文)27'，解析後另表
  tiebreak_star boolean,
  raw_fields      jsonb NOT NULL,       -- 每欄 {value, conf, words, ink} 全量保留
  review_status   text NOT NULL DEFAULT 'pending',  -- pending/accepted/flagged
  source_file     text NOT NULL,
  parser_version  text NOT NULL,        -- 如 'ocr-pipeline-v1 tesseract.js-5.1.1 tessdata_best'
  retrieved_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (academic_year, school_code, dept_code, gender)
);
```

要點：`--`（不適用）與 null（缺漏/未辨識）必須區分，raw_fields 保留證據；年度資料不覆寫；入正式表前先補 block_category 偵測與 APCS 分流，並以 dept_code 對 115 inventory 做存在性驗證。
