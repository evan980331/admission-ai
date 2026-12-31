# 階段 A 止血標記 repairA（2026-12-31）

狀態：**已執行（2026-12-31）**。`sql/repairA.sql` 已由 coordinator 執行
（備份 branch `p0-pre-repair-20261231` 先建），post-verify：116 READY
1,019／PARTIAL 1,221、audit 1,113 列、5 views，見 `repairA-exec.log`；
其後修復 B 重建 identity，quality 現況 READY 2,097／PARTIAL 143。
app overlay 隨 checkpoint snapshot 組裝入庫（未在本機 git commit）。
以下為執行前分析與設計紀錄，數字與執行結果一致。
依據：`ai-audit-verify-20261231.md`、lane1-116、lane3-apcs。

## ⚠ 與原計劃 A1 的差異（執行前必讀，需 coordinator 確認）

原計劃「116 APCS READY 27 降 PARTIAL+null_reason；PARTIAL 24 非 APCS 解除誤標」
以 **DB 系名**分類；但 DB 系名正是 identity 錯位項。本階段以官方 116 索引
（repo 人工採集檔 2,240 列）全量交叉對帳，結果完全反轉：

| 集合 | DB 系名判讀 | 索引系名（代碼所指真系）判讀 |
|---|---|---|
| READY 27（DB 名含 APCS） | 誤標 READY，應加 apcs 標記 | 27/27 identity_mismatch；索引名 **0/27 含 APCS** → 加 apcs 標記 = 製造新假標記 |
| PARTIAL 24（DB 名非 APCS/資安，帶 apcs token） | 誤標，應解除 | 24/24 identity_mismatch；索引名 **24/24 為 APCS/資安組** → token 對真系正確，解除 = 漏標/假 READY |
| apcs token 全體 63 | 混入 24 非 APCS | = 索引 APCS 50 + 索引資安 13，索引兩者皆無 **0**；索引 APCS 50 全 PARTIAL+token，READY 漏標 **0** |

即 apcs 標記是按**代碼**正確落點的，錯的只有代碼→系名對照（與 lane1 機制一致）。
`repairA.sql` 因此修正為：**27 與 24 皆由 `identity_mismatch` 降級/補標，
apcs token 原封不動**。狀態面與原計劃相同（27 降 PARTIAL、24 不升 READY），
但不寫入錯誤原因。若 coordinator 堅持字面執行原計劃，勿用本檔，須另行裁決
（字面版後果：27 列真系非 APCS 被標 apcs 缺漏、24 列真系 APCS/資安被解除標記）。

同理，`hasApcsRequirement` 不可依 DB 系名重算（116 系名 APCS 56 列與索引
APCS 50 列幾乎不重疊）；改依 token/宿主 presence，見下。

## 1. apcs_requirements 禁用

- DB：`COMMENT ON TABLE/COLUMN` 明示 DISABLED（387 列誤灌表頭、APCS 關鍵字
  命中 0、multiplier/note 全 null）；**不刪列**，保留稽核，階段 B/D 以官方
  簡章重建。
- 旗標 view `v_apcs_requirement_flag`：116 以 apcs token 為準（63 列，索引
  驗證精確）；115 以宿主 presence 為準（內容假、宿主集合真，63 系）；
  系名含 APCS 為跨年保底（過度標記只判 undecidable、不假放行）。
  `apcs_detail_status='unavailable_disabled_fake_table'`，門檻 null 不補假值。
- App overlay `longterm/repairA-app-overlay/`（自本機 repo clone 複製修補，
  組裝前須與 remote 同路徑 diff；未 commit）：
  - 詳情頁下架「APCS 篩選要求」假表 → 旗標驅動 unavailable 說明；
  - 詳情 API 不再查假表，回 `apcsRequirementStatus{..., requirements:null}`；
  - `/api/apcs-requirements` 回 410 `apcs_requirements_disabled` + 空 data；
  - fit-check `hasApcsRequirement` 改查 `v_apcs_requirement_flag`
    （部署順序：先跑 repairA.sql 建 view，再組裝 overlay）。

## 2. 116 quality 止血標記（dry-run 驗證筆數）

謂詞：索引系名 ≠ DB 系名 **或** 索引名額 ≠ DB 名額（索引 2,240 列 VALUES
內嵌 SQL，確定性可稽核；產生器 `scripts/gen-repairA-sql.py`）。

| 項目 | 筆數 |
|---|---|
| 116 總列 | 2,240（READY 2,100 / PARTIAL 140） |
| 系名不符 / 名額不符 / 聯集 identity_mismatch | 1,112 / 3 / **1,113** |
| READY→PARTIAL（加 identity_mismatch） | **1,081**（含 APCS-DB名 27） |
| PARTIAL 補 identity_mismatch token（狀態不變） | **32**（全為 apcs token 列，含原計劃 24） |
| PARTIAL→READY | **0**（24 列不解除，理由見上） |
| 變更總列（audit 列數） | **1,113** |
| 執行後分布 | READY **1,019** / PARTIAL **1,221** |
| 執行後 null_reason | identity_mismatch 1,081；apcs+identity 32；apcs 29；detail 型 76+2；secondStageItems 1；null（READY）1,019 |
| apcs token | 63 不變 |

註：PARTIAL 補標 32 列超出原計劃字面範圍，但不補標則 24 列解除誤標的
討論會留下「PARTIAL 原因未涵蓋 identity」且未來 quality 重跑可能誤升；
補標不改狀態、僅補原因，建議保留。detail 78 列系名/名額與索引相符
（循環驗證），不加標，維持原 detail 型 PARTIAL。
READY 1,019 僅代表系名+名額與索引相符；116 `first_stage_weight` 仍全
null（2,240/2,240，階段 D），READY 口徑未含一階權重，文件須同步揭露。
列表/詳情 API 只回 READY，執行後 1,081 列不可見為止血預期效果。

SQL 安全設計：§1 preflight SELECT → BEGIN → guard（只接受 pre-state
2100/140/token0 或 post-state 1019/1221/token1113，否則 RAISE；冪等重跑
安全）→ audit 表 `repair_audit_20261231` 保存 before/after + DB/索引系名
名額（PK batch+admission_id）→ UPDATE（僅 quality_status/null_reason/
updated_at）→ COMMENT → views → §7 post-verify SELECT → COMMIT。

**quality 規則 v4 必要條件**：`identity_mismatch` 與
`apcsRequirementsMissing` 必須列為 preserved token（比照 v3 gap 保留邏輯），
否則重跑 v3 會把 1,081 列洗回 READY、32 列洗掉 identity 原因。
v4 另應納入系名對照檢查（階段 B identity 重建後以官方索引為準）。

## 3. OCR 禁令 / placement 子組 / 裸 code join

- OCR 禁令（DB COMMENT + 契約 + view 三層）：
  - `COMMENT ON sieve_standard_ocr` 及 tiebreak_star/dept_name_ocr 欄位；
  - `v_sieve_ocr_guarded`：general 列（7,856）chk/mul/tiebreak usable 欄
    遮罩 NULL（raw 保留稽核），`ocr_use_status='quarantined_pending_reverify'`；
    非 general 標 `caution_unverified_block`。遮罩 NULL = 不可用，
    永不解讀為無要求（null 不補 0）。
  - 契約：`longterm/app-integration` contracts.ts 新增
    `OCR_USE_BAN_20261231` + 檔頭禁令（mul null/chk `--` 不得解讀為無要求、
    tiebreak_star 不得用於超額篩選、dept_name_ocr 不得作正式系名、
    accepted/pending ≠ 正確）；placement service 回應加禁令 warning。
    placement 仍可描述性比對 sieve 步驟（非機率），須揭露禁令。
- Placement 子組鍵：DB `v_placement_sieve_guarded` 提供
  `subgroup_key`/`subgroup_count_same_year`/`placement_row_use`
  （67 組/1,016 列術科子組，非重複列不可刪）；app 端
  `analysePlacement` 改為同年多子組年度排除於 median，
  `yearsCompared` 只計 distinct 年度，全部多子組時回 null+原因；
  db-adapters 以 window 函數帶入子組鍵。新增 2 個 placement 測試。
- 裸 code join 禁用：`COMMENT ON historical_admission_results` +
  `department_year_identity`；封裝 `v_department_identity_bridge`
  （跨年唯一入口，116 mismatch 列以 token 揭露）與
  `v_historical_results_bridged`（HAR 1,405 列：bridge matched 198、
  unmatched 1,207 保持 unmatched，禁止裸 code 補連）。

## 驗證紀錄（本階段實跑，SELECT only）

- `scripts/neon_exec.py` 只跑 SELECT：schema/現況、索引對帳 dry-run
  （§1 preflight 六支原樣抽出執行）、apcs 交叉、bridge/subgroup 計數。
  結果與上表一致：Q1 2240/2100/140、identity 1113（READY 1081/PARTIAL 32）、
  27/24 全 identity 且索引判讀反轉、token 63=50+13+0、transition
  1081 降/0 升、final 1019/1221、假表 387/63/關鍵字 0、bridge 198/1207、
  subgroup 67 組/1,016 列。**未執行任何寫入**（repairA.sql 本體未跑）。
- SQL 語法：pglast split 36 statements 全解析通過。
- App：overlay 四檔 esbuild 語法通過；app-integration placement/contracts
  tsc --strict 通過（db-adapters 僅既有 `@/lib/db` overlay 缺檔）；
  placement 子組邏輯以 esbuild bundle 實跑：多子組年排除
  （yearsCompared=1、median=1）、全多子組回 null。vitest 未在本機
  app-integration 安裝，新增測試待組裝環境執行。

## 回滾

1. DB 逐列：以 `repair_audit_20261231` before 值還原
   quality_status/null_reason（SQL 見 repairA.sql 檔尾註解），
   DROP 五個 views、COMMENT 清除；audit 表保留稽核後再 DROP。
2. 或整體還原備份 branch `p0-pre-repair-20261231`。
3. App：git revert overlay 組裝 commit（本階段未 commit）；
   app-integration 修改同理 revert。

## 殘留 / 後續

- 階段 B：官方 116 索引再驗後重建 identity（2,162 detail 可挽救）、
  detail 78 補抓、名額不符 3 列（011352/013012/015012）複核；
  重建後 apcs 旗標與 quality 重新判定（資安 READY 26 列是否含 APCS
  要求須官方簡章核對，本階段不標）。
- 階段 C：OCR general 重驗前禁令維持；階段 D：一階權重來源盤點。
- 文件數字同步：116 READY 2,100→1,019、PARTIAL 140→1,221，
  待 coordinator 執行後更新 PROJECT_STATUS/README 口徑。
