# 修復階段 B：116 identity 重建準備（2026-12-31）

唯讀驗證 + 產 SQL；**已執行（2026-12-31）**：identity116 系名修正
1,112、補 provenance 1,050、INSERT 78，bridge exact 1,957／base 124／
none 159，quality READY 2,097／PARTIAL 143，見 `repairB-exec.log`。
以下為執行前驗證與設計紀錄（GATE 以採集檔證據等級執行，官方即時
抽樣仍未做）。
產物：`sql/repairB.sql`（gated、預設 ROLLBACK）、`sql/repairB-dryrun.sql`（SELECT only，已實跑）、
`scripts/gen-repairB-sql.py`（可重產，索引檔 sha256 `cb8ee4d633b009c7…`）。
備份 branch `p0-pre-repair-20261231` 依任務說明已建（本線未獨立驗證其存在，執行前須確認）。

## 1. 官方 116 索引再驗：對帳複核 PASS，官方即時驗證 BLOCKED（證據等級明標）

- repo 索引採集檔 2,240 列全量對帳**重跑與 lane1 完全一致**：系名不符 1,112/2,240、
  名額不符 3（2,237 相符）、READY 中系名不符 1,080、應降級（系名∪名額）1,081/2,100、
  系名名額皆符 READY 1,019。detail78 系名/名額 78/78 相符（循環驗證，不計證據）。
- 官方公開頁抽樣驗證：**未做**。2026-12-31 嘗試抓 `cac.edu.tw/robots.txt` 失敗
  （network error，無 HTTP 狀態），依 fail-closed 先例（laneC 同）不硬抓 CAC，
  亦未以其他途徑繞過。證據等級 = **人工採集檔 + 名額 99.9% 交叉 + 指紋歸屬（lane1）**，
  非即時官方確認。`repairB.sql` 因此設 GATE：官方抽樣通過、或使用者裁決接受此證據等級，
  才可執行；identity_confidence 寫 85 並註明 live re-verify pending，不冒充已驗證。
- 115 系名正確性仍未以 115 官方索引獨立對帳（lane1 限制不變）；identity115 2,206 列
  與 departments.name 全等（本線實測），僅證明內部一致。

## 2. identity 重建 SQL（`sql/repairB.sql`，23 statements，pglast PASS，未執行）

設計裁決（需 parent/使用者確認，替代方案見下）：

- **departments.name 不覆寫**。實測 departments 2,284 列、academic_year 全 NULL、
  name 與 identity115 全等（2,206）——它是 115 主檔名；覆寫為 116 名將毀 115 逐年顯示
  （app 現以 `d.name` 顯示所有年度）。逐年真相放 `department_year_identity`，
  並加 `COMMENT ON COLUMN` 警示 + `v_department_name_by_year` view 供 app 改版。
  代價：app 未改 join 前，116 列表仍顯示錯系名——**B 執行須與 app 改版同批**，否則只是 DB 內修正。
- 跨年同系配對不靠 department_id（現為代碼槽位，51.4% 配錯系），改建
  `department_identity_bridge_115_116`：exact 系名同校唯一才自動配（dry-run：1,957），
  base_only 124 / none 159 標記待人工裁決、exact_ambiguous 0。不自動配 = 不猜。
- 替代方案（未採用，待裁決）：departments 拆逐年列（改 UNIQUE 為含 academic_year、
  116 admissions 改指新列）——模型最乾淨但 app 影響最大（departments 清單翻倍），
  不宜在本階段未裁決先行。

SQL 內容與 dry-run 預期筆數（`repairB-dryrun.sql` 實跑值）：

| 步驟 | 預期 |
|---|---|
| guards（idx=2,240、db116=2,240、idx 代碼皆有 departments 列） | 通過才續 |
| before 保存三表（identity 115/116、departments、admissions116 quality）`CREATE IF NOT EXISTS` | 首次建、重跑不覆寫 |
| identity116 系名修正 | UPDATE 1,112 |
| identity116 已相符補 provenance/confidence | UPDATE 1,050 |
| identity116 補 detail78 缺列（現 2,162 → 2,240） | INSERT 78 |
| departments 單年列標 academic_year（only115 / only116；雙年 2,162 維持 NULL） | 44 / 78 |
| view `v_department_name_by_year` + bridge 表 | bridge 2,240（exact 1,957/base 124/none 159） |
| quality 重判（§4） | 見下 |
| txn 內對帳 SELECT（identity 名符 2,240、quality 分布、bridge 分布、名額不符仍 3） | — |

2,162 detail 列全數挽救、不重抓（detail 屬索引系名之系，lane1 指紋證據）。
冪等：UPDATE 僅 distinct 列、INSERT ON CONFLICT DO NOTHING。
**執行方式警告**：`neon_exec.py --batch` 會剝除 BEGIN/COMMIT/ROLLBACK 並單 txn 提交，
dry-run 絕不可用 --batch 跑本檔；dry-run 用單 session psql（ROLLBACK 生效）或只跑 dryrun 檔。
正式執行：GATE 通過後刪 ROLLBACK 行再 --batch，或 psql 改 COMMIT。
回滾：before 三表逐列回寫 + DROP view/bridge，或還原備份 branch。

## 3. detail 78 + 名額 3：程式補抓不可行，BLOCKED 桌面清單

- repo 未用來源 = 0（laneC 全文盤點結論，本線未推翻）；索引摘要欄已入庫
  （78 列 quota/schedule/fee 全有，本線實測）。detail 明細（檢定/倍率/二階/審查/tech）
  與名額 3 列真值只能來自官方 detail 頁；CAC 程式抓取 fail-closed（§1），
  故**桌面 CDP 人工監督採集**為唯一路徑（laneC §5 步驟 4 指令沿用）。
- detail78 分類（本線 regex 基底名口徑）：同名新代碼 48 / 基底名新組 15 / 全新 15。
  與 lane1 的 48/17/13 差 2 列，屬基底名定義差異（括號組別 vs 無括號組別後綴），
  不影響補抓清單；分類僅供判讀、不得據以合併舊列。
- BLOCKED 清單（78 碼，24 校）：017×19（017552–017732 連號 19 碼）、058×15
  （058312–058452）、018×7（018382–018442）、026×6（026272–026322，含 APCS 026312）、
  004×4（004662/004672/004682/004692）、045×3（045362/045372/045382）、
  100×3（100502/100512/100522）、003522/003532、011582/011592、021312/021322、
  031262/031272、005262、006482、007332、008442、012182（APCS）、015542、022252、
  030312、038242、050892、112032、151242、152132。逐碼全表見 dry-run 前查詢（本報告 §3 查詢輸出）。
- 名額 3 列個別複核（桌面開官方頁核對，不改正式值先行）：
  011352 索引工學院學士班 q23 / DB 資訊工程學系甲組（電子資訊組）q86；
  013012 電機工程學系甲組（電資國際組）索引 q7 / DB q60（系名相符）；
  015012 索引機械與電腦輔助工程學系智慧機械組 q64 / DB 機械與電腦輔助工程學系 q80。
  三列現皆 READY；repairB §7a 先降 PARTIAL+`quota_index_mismatch`，quota 值不動。

## 4. 重建後 quality 重新判定（與 A 銜接）

現況實測（A 尚未套用或已部分套用）：116 READY 2,100 / PARTIAL 140
（detail78 + APCS 61 + secondStageItems 1；APCS 63 列含 detail 內 2 列、全 PARTIAL，
其中系名不符 32 列——identity 修正後系名對、APCS 缺失仍在，維持 PARTIAL）。

repairB §7 規則：名額不符 3 列降 PARTIAL；移除 `identity_mismatch` token，
移除後無其他 token 且名額相符者恢復 READY（A 已降級者恢復、A 未跑者此段 no-op，
但 7a 仍降 3 列，兩種順序結果一致）。dry-run 模擬 post-B 分布：

**READY 2,097 / PARTIAL 143**（detail78 + APCS 61 + other 1 + quota_mismatch 3）。

保留限制：first_stage_weight 116 全 null（2,240/2,240，本線實測）不在本規則內，
READY 2,097 不代表一階權重可用；null_reason 未揭露此缺失，須階段 D / quality v4 處理，
不得以本分布宣稱 116 完整。base_only/none bridge 283 列跨年配對未定，
跨年比較僅 exact_unique 1,957 列恢復有效，其餘維持禁用。

## 待裁決

1. GATE：官方抽樣驗證方式（桌面人工開頁抽樣 vs 接受採集檔證據等級直接執行）。
2. departments 模型：本案 identity-centric（+app 改 join）vs 拆逐年列。
3. bridge base_only 124 / none 159 的人工配對規則（拆組/新設/改名逐類裁決）。
4. 執行時點與 A 的順序（SQL 兩序皆可，結果一致；但 A 的 app 下架假表不在本檔）。
