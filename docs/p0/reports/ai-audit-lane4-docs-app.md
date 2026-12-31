# AI 稽核線4：文件 vs DB vs git、App/API 邏輯（2026-12-31）

方法：先讀停止點整理；文件以 workspace 最新版 `longterm/docs-sync2/`（README/AGENTS/PROJECT_STATUS，2026-12-31 00:48）＋ `reports/`（longterm2-*、P0-CHECKPOINT）為準；本地 repo `~/workspace/admission-ai` 落後 remote `c35f565`（未在 repo 執行 git，僅讀檔計數）；DB 以 `scripts/neon_exec.py` 唯讀 SELECT 實測（2026-12-31 本線執行）；模組邏輯抽樣人工判斷 `longterm/modules` 與 `longterm/app-integration`（整合版為準，兩者 diff 僅 import 路徑＋contracts 組合括號修正），並以 node 探針實跑邊界案例；單元測試實跑 modules 44 tests。

## 1. 文件數字 vs DB 實測

停止點整理與 reports（D1 後）數字**全數與 DB 實測一致**；docs-sync2 三文件則停在 D1／整合／硬化之前，多項已過時（見 §2）。

| 項目 | 文件宣稱 | DB 實測 | 判定 |
|---|---|---|---|
| department_admissions | 4,644 | 4,644 | ✅ |
| 115 READY/PARTIAL | 2,206/0 | 2,206/0 | ✅ |
| 116 總/READY/PARTIAL | 2,240；停止點 2,100/140；docs-sync2 2,093/147 | 2,240；2,100/140 | 停止點 ✅；docs-sync2 ❌ 過時 |
| 116 PARTIAL 組成 | detail 78（含 2 同時缺 APCS）＋APCS 61＋secondStage 1 | null_reason 分布：detail 型 76＋detail+apcs 2＋apcsRequirementsMissing 61＋secondStageItems 1＝140 | ✅ |
| 111–114 NULL | 198（48/49/50/51） | 198（48/49/50/51） | ✅ |
| schools / departments | 64 / 2,284 | 64 / 2,284 | ✅ |
| department_year_identity | 4,566（115:2,206/116:2,162/111–114:198） | 同左 | ✅ |
| review_requirements / admission_schedule | 4,368 / 4,446（review 116:2,162；schedule 116:2,240） | 同左 | ✅ |
| second_stage_items | 8,267 | 8,267 | ✅ |
| apcs_requirements | 387，全 115、116=0 | 387，僅 115 | ✅ |
| sieve_standard_ocr | 9,622（111:2,420/112:2,438/113:2,419/114:2,345） | 同左 | ✅ |
| OCR review | accepted 4,404/pending 5,215/rejected 3/flagged 0 | 同左（flagged 無列） | ✅ |
| ocr_cell_results（舊） | 57,475 superseded | 57,475 | ✅ |
| views / constraints / indexes / tables | 全庫 views 6、約束 573 unvalidated 0、索引 190、44 表 | 6 / 573・0 / 190 / 44 | ✅ |
| v_admission_wide | 4,644 | 4,644 | ✅ |
| migrations | 至 021 | schema_migrations 21 列；本地 repo db/migrations 至 021 | ✅ |
| schools.location null | 64/64 | 64/64 | ✅ |
| review category/description null | 4,368/4,368 | category_code/category_name/description 皆 4,368/4,368 | ✅ |
| quota=0 共 12 列（停止點小項） | 12 | department_admissions quota=0 為 **0**；sieve_standard_ocr quota=0 為 12（另 quota null 3） | ⚠️ 停止點未註明表名，易誤讀為 da；實為 sieve |
| 115 READY 無 screening_subject_rules 6 列 | 6（docs-sync2 待裁決觀察） | 6 | ✅ |
| App routes / tests（基線） | 31 routes、143 test files/1,635 tests（2c8fce8） | 本地 repo route.ts 31、test files 143（僅計數；1,635 未重跑，不在完整 suite 範圍） | ⚠️ 計數 ✅，tests 總數未驗證 |
| modules 44 tests | 全綠 | 本線實跑 `node --test`：44 pass / 0 fail | ✅ |
| 整合後 13 files/93 tests（reports） | 全 PASS | 未重跑（需 repo overlay＋vitest；本線僅靜態計數：app-integration tests/longterm 12 檔＋ocr-review queue 1 檔＝13 檔，`it/test(` 出現約 105 次含迴圈/字串，不能反推 93） | ⚠️ 未獨立驗證 |

## 2. 文件過時／不一致清單（docs-sync2，整合與 D1、硬化後未同步）

1. **116 品質數字**：README/AGENTS/PROJECT_STATUS/DEPLOY-CHECKLIST 仍寫 READY 2,093/PARTIAL 147（含 subjectRequirements 8）；D1 執行後為 2,100/140，subject 8 列中 7 列已豁免、009432 轉 secondStageItems 1 列。文件內「三項裁決已執行」段落因此與現況差一輪。
2. **git main**：三文件寫 `9610cfa`；停止點為 `c35f565`（經 9610cfa→db47559→c35f565）。本地 clone 落後 remote，無法以本地驗證 c35f565 內容，僅能以 workspace 產物＋reports 對照——此限制文件未明示給讀者。
3. **模組整合狀態**：README「長程模組層…未整合進 repo」、AGENTS「尚未整合進 repo；整合須另行授權」已不成立（app-integration 已接回 src/domain、4 個 compute API＋/analysis 頁，reports longterm-laneA-app-integration）。README 功能表仍把落點/適合/證據/文章列「規劃中」、落點 UI「不存在」，與整合現況矛盾。
4. **Auth 狀態**：三文件多處「無 authentication，寫入端點可被任何人寫入」已過時——現為 16 寫入端點守衛＋rate-limit＋audit-log＋session v2（reports longterm2-laneC-deploy-check）。但「仍不得公開部署」結論不變（共享 token 過渡、憑證輪替未確認、owner 隔離缺）；文件把理由寫錯一輪，風險是後續讀者低估已完成硬化、或誤以為補 auth 即可部署。
5. **Prediction 描述**：「僅 types，一律回 null＋警告」未提 backtest-gate 已整合（gate 無標籤回 null，結論相同、實作不同）。
6. **備份 branch**：docs-sync2 僅列 `p0-baseline-20261231`；停止點另有 `p0-baseline-20261230`。DB 唯讀 SELECT 無法驗證 branch 清單，屬未驗證項。
7. 程式碼註解小錯：app-integration contracts.ts 檔頭稱「Logic unchanged except import paths」，實際 parseSieveStep 已改（括號組合 `(國文+英文)28` 支援）——邏輯有變且是修正，註解應更正以免稽核誤判兩版等價。

結論：**DB 數字本身可信，文件同步落後一輪**。docs-sync2 需以停止點＋longterm2 reports 為源做一次同步（116 數字、git、整合/auth 狀態、功能表），否則 README/AGENTS 作為「現況權威」會誤導下一輪工作。

## 3. 模組邏輯抽樣（人工判斷＋探針實跑）

紅線總評：結構面守得住——placement/suitability 回應 `probability: null`＋kind 區隔、evidence/essay `score: null`、backtest gate 無標籤回 null、/analysis 頁與 API 文案明示「非機率、非推薦、不宣稱準確率」、null 不補 0（validation 層落實）、compute 端點有 rate limit、不持久化輸入。以下為邏輯合理性問題，依影響排序。

### 3.1 落點 placement（domain/placement＋services＋db-adapters）

- **[中] 同年重複列雙重計數**：DB 實測 sieve_standard_ocr 有 67 組（dept_code, year, block_category, gender）重複列。`loadPlacementHistory` 全載、`analysePlacement` 逐列當一年，`yearsCompared` 計的是列數非年數，median 被重複年加權。探針：114 年同標準兩列＋113 年一列 → yearsCompared=3、band 由重複列決定。services 的 block/gender 歧義守衛擋跨組混合（好），但擋不住同組重複列。應先以（year, block, gender）去重/標記衝突，或在 DB 層查明 67 組成因。
- **[中] binding margin 單位混雜**：單科 margin（級分差）與組合 margin（總級分差，如國+英差 2）同尺度取 min 與 median，組合差 2 與單科差 2 語意不同（前者平均每科差 1），band 門檻 ±1 對組合年過嚴、對單科年正常。跨年標準型態改變時 median 不可比。至少應正規化（除以科目數）或分開呈現。
- **[中] 無最少年數門檻**：1 個可比對年即產出「歷年標準之上/附近/之下」band（探針實證），且 unknown 年不進 median 也不降級結論（1 可比＋3 unknown 仍給 band）。「歷年」用詞在 1 年時誤導；建議 <2 年只給逐年比對、不給 band，或 band 附 yearsCompared 警示（UI 有顯示年數，稍緩解）。
- **[低] 「at」計入 yearsAbove**：等於標準計為「高於標準 N 年」（UI 文案），且超篩同分仍可能被刷掉，verdict 名稱 above-all-steps 含 at。建議改「達到或高於」。
- **[低] pending OCR 列直接作證據**：isUsableStandard 接受 pending（5,215 列 pending clean 為主體），placement 輸出不揭露該年 review_status/OCR 不確定性，disclaimer 未提。pending 已裁決 flagged=0 可理解，但應在 years[] 標示來源狀態。
- **[低] parseSieveStep null 與 `--` 合併**：contracts 檔頭宣稱兩者「kept different」，實作 null/空/`--` 全回 kind:"none"（探針實證）。即停止點小項「chk `--` 與 null 合併型別」在 sieve step 層同樣存在；chk 欄 adapter 亦把 `--`/null/未識別全歸 null。語意損失：無法區分「未公布」與「缺漏未採集」。
- 其他：單一步驟級分 >15 使整年被 isUsableStandard 排除（而非該步 unknown）；`國文0` 合法通過（minLevel 0）；quota=0 僅 warning 仍可用（12 列）；部分指定組別（只給 blockCategory、多 gender）仍混合——實務 gender 多為「無」，風險低。

### 3.2 適合 suitability

- **[中] 單字關鍵字靜默丟棄**：normalize 後長度 <2 的關鍵字被濾掉且無警告（探針：「醫」→ coverage null、matches 空），使用者以為查了醫學。coverage 分母同步縮小，結果看似合理實則未查。
- **[中] tag 空字串必中**：tag 匹配 `t.includes(nkw) || nkw.includes(t)`，tag 為 "" 或單字（如「工」）時幾乎任何關鍵字命中（探針實證空 tag 命中「資訊」）。目前 adapter tags 恆 null 未爆發，tags 一旦採集即成假陽性來源。
- **[低] 同義詞映射主觀且跨域**：設計→建築、化學→材料、資訊→資管、商業→會計等，命中雖標 name-synonym 可見，但 coverage 把同義命中與精確命中等權，排序（orderForDisplay）即事實排名；文案已聲明非推薦，屬可接受但應知悉。
- **[低] regions 偏好輸入被忽略**：InterestInput.regions 無任何作用（僅 excludedRegions 生效，且 location 全 null 使 regionExcluded 永假、僅 evidenceGap 提示——adapter 註解有揭露，好）。API 層未暴露 regions，影響限 domain 層。
- **[低] 空 keywords 回全母體前 50**：keywords=[] 時 assessed 全 2,284 系、coverage null、依系碼排序回 limit 筆，warnings 未明示「未給關鍵字」。易被誤讀為推薦清單。
- 母體問題：loadDepartmentProfiles 查 departments 全表（2,284，含已停招/僅歷史系、academic_year 全 null 無法過濾年度），適合結果可能含當年度未招生系所，未標示招生年度。school+dept 名串接後子字串匹配有跨界假命中可能（低）。

### 3.3 證據 evidence

- **[中] 一份素材可同時 covered 多個項目、無數量門檻**：類別關鍵字寬鬆（多元表現含競賽/活動/幹部…），同一 artifact 對所有共享類別的 requirement 都算 covered（探針實證）；DB 的 minimum_count/maximum_count/required 未進 domain 型別，「covered」不代表件數達標。disclaimer 有「不代表委員肯定」，但 status 名稱 covered 仍偏強，建議改 candidate-found 語意或附數量缺口。
- **[中] review＋second_stage 串接可能重複計項**：adapter 將 review_requirements 與 second_stage_items 直接串接，審查資料項目在兩表若重疊會重複出現、各自判 covered；且 review 列 name 全為 fallback「審查資料項目（名稱缺漏）」（category_name 全 null 已實測），uncoveredRequirements 清單同名重複、無法辨識是哪一項——實務上靠 requirementText（source_text）區分，UI 若只顯示 name 則不可用。
- **[低] PARTIAL/查無不區分**：loadEvidenceRequirements 無 quality_status 過濾、LIMIT 1 無 ORDER BY；source_id 非 official/university 或為 null 時回 []，與「無審查項目」同形，services 僅以 warning 涵蓋（文案有提 PARTIAL，好）。programType 接受 stars/distribution/tech_application 但 DB admission_programs 僅 application 6 列，其餘必回空＋warning。
- parseWeightPercent 保守正確：範圍值「40-50%」→null（不猜）、「0%」→0（真值保留）；類別無法歸類→unknown 不假設 covered，符合紅線。

### 3.4 文章 essay-check

- 結構檢查定位正確：不改寫、不評分、關鍵字缺段警告附「可能已用其他寫法」但書、長度上下限註明以簡章為準。
- **[低]** minChars>maxChars 未驗證，同時發兩條矛盾 length 警告（探針實證）；sections 關鍵字寬鬆（「未來」「課程」一詞即算段落存在），sectionsPresent 僅能當弱訊號，文案未明示此弱點（missing 有但書、present 無）。
- **[低]** 「全文無數字」info 提示可能誘導硬塞數字；duplicateSentences 回傳原文句子（使用者自己輸入、即時計算不儲存，個資風險低）。

### 3.5 回測 gate（probability 前置）

- **[中] readiness 只驗量、不驗質**：assessReadiness 檢查筆數/年數/正例率/洩漏，但 policy 的 minTestCases 從未被檢查（死欄位）；不查 coverage（探針：500 筆全 null 預測、3 年、正例率 0.5 → ready=true）、不查校準/AUC 門檻、positiveRate 以全部標註計（含未評分）。probabilityGate 的 produce() 輸出不驗範圍。現況無標籤故正確回 null、無實際風險；但 gate 通過條件不足以支撐未來「可產機率」宣稱，啟用前須補 coverage/校準門檻與 test 集規模檢查。
- 指標實作（Brier/logLoss/AUC tie 校正/ECE/F1、temporal/LOYO/group split、洩漏檢查）抽樣正確，null 預測計 coverage 不補值，符合紅線。

### 3.6 API/驗證層

- validation 落實 null 語意（缺科=null 非 0、拒絕非整數/超界不 clamp、大小上限、deptCode 6 碼）；insufficient data 回 200＋null＋reason、格式錯誤 400，區分清楚。
- **[低]** essay min/max 關係未驗（同 3.4）；suitability departmentCodes 上限 200 但母體查詢 cap 5,000 與 truncated 旗標一致；evidence artifacts id 重複未檢查（duplicateTitleGroups 只查標題），candidateArtifactIds 可能重複 id。
- compute 四端點接 rate limit（http.ts）；fit-check 未接限流為已知小項（reports 已載），不在 app-integration 覆蓋範圍。

## 4. 測試

- modules：本線實跑 44/44 PASS（node v24 type stripping）。
- app-integration 13 files/93 tests：未獨立重跑（需 overlay 至 repo 跑 vitest；本線不動 repo 工作樹）。靜態確認 13 檔存在；93 之數無法由 grep 反推，建議整合後在 repo 內重跑確認（與停止點「完整 suite 待同意」一併）。
- 探針邊界案例（本線 /tmp 執行，未入 repo）：單年 band、重複年計數、margin 單位混雜、null/`--` 合併、單字關鍵字丟棄、空 tag 必中、一素材多 covered、min>max 雙警告、全 null 預測 readiness=true——皆已實證，建議轉為 regression tests 後再修。

## 5. 結論與優先序

1. **文件同步（先做）**：docs-sync2 三文件＋DEPLOY-CHECKLIST 同步至 D1/整合/硬化後現況（§2 清單），並註明 quota=0 的表名、本地 clone 落後 remote 的驗證限制。DB 數字本身經實測可信，不需重查。
2. **placement 資料層**：查明 sieve 67 組同年重複列成因並去重/標衝突；band 加最少年數與 margin 正規化；揭露 pending 來源。
3. **suitability 防呆**：單字關鍵字警告、tag 空/單字 guard、空 keywords 明示、母體標招生年度。
4. **evidence 語意**：covered 改弱語意或補件數檢查；同名 fallback 項目以 source_text 摘要辨識；兩表去重。
5. **gate 啟用前**：補 minTestCases/coverage/校準門檻，否則 ready 不等於可產機率。
6. 紅線面無違規發現：落點/適合/證據/文章/機率五者結構與文案分離，null 處理整體正確（例外：sieve step null/`--` 合併，屬已知小項的同型問題）。
