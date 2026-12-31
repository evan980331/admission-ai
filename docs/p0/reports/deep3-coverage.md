# 全表每格確認覆蓋率總表（deep3 整合，2026-12-31）

方法三級：**ai_visual**＝AI 實際目視原圖裁切／讀官方原文逐格、逐列或逐
hash 定值；**program_rule**＝程式規則／regex／多數決／kNN／公式定值
（AI 設計規則＋抽樣驗證，**不得稱 AI 逐格確認**）；**unverified**＝
誠實保留／null／待裁決，不猜值。各線目視格數多有重疊（同一格可被
hash 層、列裁切、抽樣重複目視），下表以「母體分割」口徑給最終數字，
並明載重疊與不可證之處；**不宣稱各線目視格數加總為 distinct 總數**。

## 1. sieve_standard_ocr（9,622 列）總格數口徑

**259,821 格**來源定義：repairC 抽取（`scripts/repairC-extract.py`，
256 張 PNG、9,621 列有幾何、1 列無 laneB 幾何）逐格 ink-bbox 裁切
總數（`reports/repairC.md`、`residual-lane3-sieve.md`）。其中
**5,669 格無 DB 標籤、不入 predictions**（bot_chk/bot_mul 側欄合併格／
不存在子欄 5,666、quota 2、code 1，屬 rejected 表頭列一帶），其餘
**254,152 格為有標籤格**，是下述三級分割的母體。dept_name_ocr、
dept_name_ref、mul_*_raw、confidences 等衍生／文字欄不在此格母體內
（dept_name_ref 9,201 列為 program_rule lookup、115 對照非歷史名；
dept_name_ocr 維持禁用）。

### 1.1 字形／讀值維度（254,152 有標籤格）

起點分割（residual-lane3 全表覆蓋表，每格只計最高層級，合計閉合）：

| 層 | 格 |
|---|---:|
| ai_visual（repairC 定版 10,925＋lane3 目視 2,886） | 13,811 |
| shape dash（程式規則） | 161,862 |
| 程式確認（多數決／數字分類／kNN／canon） | 65,284 |
| 模板 kNN（lane3 sieve kNN-agree） | 4,230 |
| 未驗證剩餘（sieve 5,612＋code 3,244＋instrument 78＋碎片 31） | 8,965 |
| **合計** | **254,152** |

後續各線升級（皆 ai_visual，程式僅裁切／分組／量化）：

- **deep-lane1**：目視 9,691 格（sieve 5,732／code 3,292／
  instrument 78／碎片列 109／程式層抽樣 480），原未驗證池 8,965
  全覆蓋（超集），修正 241 格。未驗證層 → 0。
- **deep2 hash-A**：逐 pool-hash 目視 5,317 hash／61,976 格
  （hash_majority 47,368＋knn 9,847＋canon 637＋sieve_knn_agree
  4,124），修正 33 格，判不了 0。
- **deep2 hash-B**：digit 5,969 hash／7,627 格目視（推翻 pred
  2 hash／3 格，現值已正確免修）；shape dash 46 pool-hash／
  162,192 格 exemplar 字形全 `--`（與起點 shape 161,862 差 330 格
  為 lane3 已 AI 定版之 shape 格，兩口徑不重複計）。
- **deep3 kNN 差歸因**：sieve 未驗證母體 11,170 格集合代數逐格
  歸因（lane3 1,314＋deep-lane1 5,732＋hash-A 4,124，互斥閉合），
  證明 hash-A 與 lane3 口徑差 106 格為定義差（14+106=120），
  **未覆蓋 0 格**，program_rule 殘留在此母體內為 0。

程式定值池合計 65,284+4,230＝69,514 格；hash-A+B 目視涵蓋
61,976+7,627＝69,603 格，比池多 89 格（抽樣 240 格等重疊與口徑差），
故不以減法宣稱 distinct 殘留，改以逐母體歸因結論為準：各程式層
（hash_majority／knn／canon／digit／shape／模板 kNN）均已逐 hash
目視，**字形維度 program_rule 殘留＝0（歸因口徑）**。

**字形維度最終（254,152 格）**：

| 級 | 格 | 說明 |
|---|---:|---|
| ai_visual | 254,142 | 254,152 扣下述語意待裁決 10 格；含 hash 層傳播（同 pool-hash 字形相同，逐 hash 判讀覆蓋組內格） |
| program_rule | 0 | 歸因口徑（見上）；hash 傳播定字形不定欄位歸屬，歸屬見 §1.2 |
| unverified（語意） | 10 | 「25 vs 2.5」型：deep2 候選列 8 格＋deep3 非候選補出 2 格（id4004、6437 mul_chinese），字形皆印「25」無小數點、DB 現值 2.5，語意值判不了維持現值待裁決；全表同型窄字形共 17 格（另 7 格在 111/114 或 hash_majority 層，同屬待裁決母體，字形已目視） |

另：**表頭 junk 2 列**（id4166、4919，deep2 標記、deep3 整列裁切
複核為表頭＋次列混合）review_status 已 `rejected`（全表 rejected
3 列），其格值無意義、消費端須過濾 review_status；刪除與否待裁決，
不計入上表 ai_visual 背書範圍。無標籤 5,669 格同屬此類，不宣稱已驗。

### 1.2 欄位歸屬（串列／錯欄）維度

hash 目視定字形、**不定歸屬**；歸屬僅列裁切目視可判。已完成：

- **112/113 general 3,980 列全數列裁切目視**（quota→sieve_1
  16 格／列＝63,680 格）：deep2 候選 156 列（2,496 格）＋
  **deep3 非候選 3,824 列（61,184 格；chk/英聽/mul/組合
  14 格口徑 53,536 格）**，未發現串列／欄位錯位；deep3 另發現
  sieve_1 值錯誤 **6 格已修正入庫**（audit
  `sieve_standard_ocr_deep3_noncandidate_audit`），格式變體
  136 格記錄未修（語意相同，計數為逐筆登錄數非全表總數）。
- 056 二十列＋id7420 碎片列（deep-lane1 列裁切 109 格）、
  repairC／lane3 驗收抽樣列（138／64 列）屬 ai_visual 歸屬抽查。

**未做歸屬目視**：111/114 年與 other/apcs/hope/youth 類別列，
及 sieve_2–6、tiebreak、dept_name、gender 等欄位之歸屬，仍為
program_rule（geometry 切欄）＋字形 ai_visual，殘餘串列風險存在，
不得宣稱全表欄位歸屬已驗。標籤錨定殘餘風險（sheet 顯示 DB 現值）
各線報告已揭露。

## 2. 其他表三級分類

| 表／範圍 | ai_visual | program_rule | unverified |
|---|---|---|---|
| department_admissions 4,644（115 READY 2,206；116 READY 2,158／PARTIAL 82；111–114 NULL 198） | detail 7 列官方原文 manual-parse（中山醫 6＋海大 1，維持 PARTIAL 待 sha） | quality 狀態 4,446 列規則判定（v4 core，preserved fail-closed）；identity 116 系名複製 1,112 列；derived 一階權重 2,154 列公式（非官方） | detail_not_captured **71 列**（64 全缺＋靜宜 7 僅校級日期，deep3 再搜官方新增 0，桌面 CDP）；sourceHtmlSha256/evidenceChain 7 列；quota3 detail 污染簇 3 列；secondStage 1 列；116 一階權重官方值全缺；111–114 198 列僅中興單校 |
| review_requirements 44,301 | uncoded **73 列** deep3 AI 逐列讀全文判讀：可編碼 A–T **0 列**（全文為面試評分／指定項目說明，編碼屬猜值）；9 列疑似文字錯位待官方核對 | coded **44,228 列** regex 解析 source_text（與 parser 同文法、抽樣 30 DA mismatch 0；deep2 去重 overlay 抑制 4,298 DA 重複計項） | 73 列真審查項目清單未入庫（待桌面官方分則重採）；required/min/max/description/restriction 全 null；116 說明段未採 |
| bridge 115→116 2,240 | adjudicated_pair 81＋split_child 79 逐筆裁決；merge/regroup 群組判定 | exact_unique 1,957 同名唯一規則；multi 表 63 邊／22 群組總量 | **insufficient_evidence 9**（deep3 再搜 MOE ODS／各校公告定案 0，待桌面 ODS）；merge 18／regroup 12 逐列比較禁用；new 84 無前身 |
| detail（116 分則明細） | 7 列完整補採（同上） | 索引摘要重建 78 列之 quota／分類層 | **71 列** detail_not_captured（23 校，deep2/deep3 兩輪官方再搜新增皆 0）；7 列待 CAC 原頁 sha |
| quota（116） | —（官方索引對帳＋總量閉合 50,606 為程式／彙總驗證） | 2,240 列索引值入庫、總和閉合 | **quota3**（011352:23／013012:7／015012:64）quota 值與官方索引一致，但 detail（檢定／倍率／二階／審查）真值未知，維持 PARTIAL `detail_suspect_manual_local`，deep3 官方再搜確認 0 |

APCS：116 官方一覽表轉錄 126 列（63 系，program_rule 轉錄）；
115 apcs_requirements 387 列假表已 COMMENT 禁用（unverified，
不得使用）。schools location/type 64 列 program_rule 入庫。

## 3. deep3 新增彙總與 DB 修改

- 非候選 3,824 列／61,184 格目視，修正 sieve_1 **6 格**（唯一
  DB 寫入，含 audit 表 6 列）；25/2.5 補出 2 格，合計 **10 格**
  待裁決；格式變體 136 格記錄。
- kNN 106 格差＝定義差，**未覆蓋 0**；uncoded 73 可編碼 **0**；
  表頭 junk 2 列維持 rejected 待裁決。該線 DB 寫入 0。
- detail71／bridge9／quota3 官方替代來源再搜新增 **0**，DB 寫入 0。
- **deep3 DB 修改合計：sieve 6 格＋audit 6 列，別無其他。**

## 4. 對帳（唯讀 SELECT，2026-12-31，`sql/deep3/deep3-coverage-reconcile.sql`）

| 項 | 預期 | 實測 |
|---|---|---|
| 115 READY | 2,206 | 2,206 ✓ |
| 116 READY／PARTIAL | 2,158／82 | 2,158／82 ✓ |
| sieve_standard_ocr | 9,622 | 9,622（accepted 4,404／pending 5,215／rejected 3）✓ |
| review_requirements | 44,301 | 44,301（coded 44,228／uncoded 73）✓ |
| bridge insufficient | 9 | 9 ✓ |
| detail_not_captured | 71 | 71 ✓ |
| quota3 | 23/7/64 PARTIAL | 011352:23、013012:7、015012:64，皆 PARTIAL `detail_suspect_manual_local` ✓ |
| deep3 audit／after | 6／6 | audit 6 列、after_match 6 ✓ |

log：`reports/deep3-coverage-reconcile.log`。本整合線 DB 零寫入
（僅 SELECT）。
