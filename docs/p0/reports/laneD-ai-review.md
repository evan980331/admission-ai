# 線D AI 直接 review 剩餘 candidate/pending（2026-12-31）

- 輸入：`ocr-out/post/laneA-results.jsonl` candidate 523 欄 + pending 146 欄
  （其中 sieve_sequence 衍生 94 列）、`laneB-results.jsonl` pending 246 列、
  原圖 `png/`、幾何 `laneA-geometry.json` / `laneB-work/groups.json`。
- 程式：`scripts/laneD-prepare.py`（items 組裝 + bitmap 模板庫 + contact sheet）、
  `scripts/laneD-finalize.py`（合併判定 + 一致性檢查）、
  `scripts/gen-laneD-sql.py`（SQL 草案）。
- 產物：`ocr-out/post/laneD-results.jsonl`（882 欄 + R22 94 列）、
  `sql/laneD-writeback.sql`（草案，未執行）、目視判定存檔
  `ocr-out/post/laneD-visual-verdicts.json`、`laneD-r22-sequences.json`。
- 原則：不猜值、不用跨年填補；low 信心不套用（本次無 low）；
  未寫 DB、未 commit/push。

## 1. 方法（程式先行 → AI 目視）

1. **P1/P2 exact-bitmap 模板庫**：以已知值格（structured clean general 列
   117,744 格、laneB accept 列）建 ink-bbox binary bitmap md5 庫
   （去格線 bar + ink 形狀 sanity filter，排除多表檔案幾何偏移的污染標籤）。
   未決格 bitmap 與庫完全相同＝印刷字形相同：
   - P1：多數值佔比 ≥90% 且 n≥3、candidate 為空或相同 → 採多數值（48 欄）。
   - P2：多數值＝candidate → 確認 candidate（71 欄）。
   - 與 candidate 衝突或 n 小者不自動套用，轉目視。
2. **AI 目視 contact sheet**：剩餘 746 欄依 bitmap hash 去重為 618 個代表格
   （同 hash 格繼承判定，128 欄），PIL 裁切原圖拼 15 張 sheet（每張 44 格、
   標編號/欄位/candidate 或 hint），逐格判定：candidate 相符確認、
   不符以目視值更正、pending 直接謄錄。
3. **R22 sieve_sequence 94 列**：整列 sieve_1–6 strip 目視謄錄（5 張 sheet），
   區分漏讀（補值）與實印 gap（`--` 後有值，確認保留）。
4. **一致性檢查**：sieve 嚴格文法 + score≤15n、dept_code 前綴=校碼、
   quota/mul 值域、R22 與 laneA accept/laneD 值衝突、B 列欄位完整性，
   全數通過（0 失敗）。
5. **抽查自驗**：隨機（seed 20261231）抽 31 格（5%）去標籤盲重看，
   與原判定 **31/31 一致**。

## 2. 結果

處理 882 欄（A 575 = candidate 523 + pending 52；B 307，含整列目視補 17 欄）
＋ R22 94 列，**全數 accept，pending 0**。信心：high 866、medium 16、low 0。
medium 為幾何偏移裁切左緣截斷者（112/113_056 chk 均標 11 欄、sieve 4 欄、
B mul_combo 1 欄），字形+模板/投票證據一致，仍套用並標記。

| 來源 | 欄 | 程式 P1/P2 | AI 目視 | accept |
|---|---:|---:|---:|---:|
| A sieve | 526 | 110 | 416 | 526 |
| A chk | 24 | 0 | 24 | 24 |
| A quota | 10 | 1 | 9 | 10 |
| A dept_code | 7 | 0 | 7 | 7 |
| A mul | 7 | 3 | 4 | 7 |
| A gender | 1 | 0 | 1 | 1 |
| B sieve | 207 | 2 | 205 | 207 |
| B tech/apcs chk+mul | 38 | 0 | 38 | 38 |
| B mul（general） | 20 | 3 | 17 | 20 |
| B dept_code | 17 | 0 | 17 | 17 |
| B chk | 8 | 0 | 8 | 8 |
| B quota | 6 | 0 | 6 | 6 |
| B gender | 1 | 0 | 1 | 1 |

合計程式 119（A 114、B 5）、目視 763。

列級：A 未決 637 列全數解決（加 laneA 已 accept 1,599 列，A 共 2,236 列全解）；
B pending 246 列全數解決。剩餘 flagged 883 列（637+246）本草案全轉 accepted。

## 3. 關鍵更正（candidate 被目視推翻 63/523，確認 460）

- sieve candidate 更正 42 欄：多為分數尾數漏讀（3→43、2→25/42、4→44、
  0→30）或 `--` 實為值（英文9/10、國文5/11、(國英社)44 等）、
  英文2→英文9、國文16→國文10 型 0/6、2/9 混淆。
- chk candidate 24 欄：模板 margin 不足者實為 **底標 13、均標 11**
  （candidate 前標/均標；粗體底標首字漏讀，模板誤判前標）。
- quota_implausible 5 欄：目視 **100、100、120、120、65**
  （與 laneA 報告目視型態一致，OCR 尾零讀成 6）。
- quota candidate 另更正 44→41；mul 1.0→16（其餘 16.5/5.5/-- 確認）；
  gender 無→男（111_056042，與同碼女列成對，duplicate_key 由性別區分）；
  dept_code 401062→**040102**（校碼 040、序列 92<102<122 吻合）、
  pending 12162 型→**012162**、012022 確認、001082×2 確認（男/女成對）。
- B sieve 207 欄：換行分數漏讀全數謄錄，如 `(國文+英文)25`、主修85/79.33、
  `(素描+彩繪技法+創意表現)228`、體育百分等級77.36、
  `(APCS觀念題+APCS實作題)7`；114_028022 sieve_2 OCR 國文16 實為國文10。
- B dept_code 17 欄全數謄錄且前綴=校碼（含 prefix_mismatch 3 欄：
  108202、100302、110112，皆 OCR 首碼誤讀）。
- B mul/chk 不一致：OCR `45/35` 實為 4.5/3.5 小數點漏讀；
  APCS chk 實作題 `0` 為實印等級 0；gender template 弱判女實為無。
- **114_002492 整列幾何誤判**：laneB row_y1 偏移致 chk/mul strip 全空、
  quota 誤讀 12（實 13）、tech_chk 彩繪技法誤入後標（實 --）。
  整列目視補 17 欄：chk 後標（英文）其餘 --、mul 全 -- + combo 6、
  tech_mul 素描5/彩繪5.5/創意--/水墨4/美術鑑賞--、sieve_7_11 全 --。
- R22 94 列：18 列 gap 為漏讀已補（如 sieve_1 國英數B社43、sieve_2
  (英文+數學A)26、sieve_3 國文11），76 列確認為**實印 gap**
  （篩選順序一 `--`、二有值等型態，保留原值）；共修正 51 格
  （含緊縮形 canonical 化、國文40→10、國文19→10 等超值域更正）。

## 4. 回寫 SQL 草案

`sql/laneD-writeback.sql`（0.87 MB，未執行）：BEGIN；ALTER 加
`extra_fields/laned_decision/laned_detail/laned_at`（IF NOT EXISTS）；
883 支 UPDATE 以 `(academic_year, school_code, source_file, row_y0)` 定位、
守衛 `review_status='flagged'`（A 側另加逐欄舊值守衛；B 側 general 欄位
laneB 未寫入，故寫入完整映射欄位 + 更新後 extra_fields）；
全列轉 `review_status='accepted'`；`laned_detail` 記錄
`source='ai_review'` 與逐欄 value/confidence/basis/method。
pglast 真文法驗證 PASS：887 statements（UpdateStmt 883、AlterTableStmt 1、
TransactionStmt 2、SelectStmt 1）。
前置條件：laneA + laneB 回寫已套用（partial/pending 列仍 flagged）；
coordinator 應先於測試 branch 試跑並核對驗證 SELECT（預期 883 列 accepted）。

## 5. 狀態

- 完成：882 欄 + R22 94 列全數裁決（程式 119、AI 目視 763 + R22 整列 94）、
  5% 盲抽查 31/31、一致性檢查 0 失敗、results JSONL、SQL 草案 + pglast 驗證。
- pending 0；medium 信心 16 欄已標記於 results。
- 未修改 DB、未 commit/push、未猜值、未跨年填補。
