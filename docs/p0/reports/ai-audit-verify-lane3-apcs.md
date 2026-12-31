# 獨立複驗 lane3：critical #3 APCS 假資料 + 中度問題抽查（2026-12-31，唯讀）

方法：先讀 `ai-audit-20261231.md` 與 lane1/lane3/lane4 報告，再以獨立 SQL 全量（census，非抽樣）複算，查詢檔在 `sql/verify-lane3-apcs/01–11*.sql`，經 `scripts/neon_exec.py` 僅 SELECT，未改 DB。程式碼唯讀檢視 `~/workspace/admission-ai/src` 與 `longterm/modules`、`longterm/app-integration/src`。

## 判定總表

| # | 原主張 | 判定 | 複驗數字 |
|---|---|---|---|
| 3a | apcs_requirements 387 列內容為表頭欄位非 APCS | **確認** | 387 列/63 admission 全屬 115，116 為 0；APCS 語意關鍵字全欄位命中 0 |
| 3b | 116 有 27 APCS 系名誤標 READY | **確認**（數字精確；「誤標」為內部不一致推論，見 caveat） | 116 APCS 系名 56 列 = READY 27 + PARTIAL(apcs) 27 + PARTIAL(detail+apcs) 2 |
| 3c | apcs PARTIAL 61 列中 24 列系名非 APCS/資安 | **確認**（字面精確；語意修正 1 列） | 61 = APCS 27 + 資安 10 + 兩者皆無 24 |
| M-A | 裸 department_code join 產生 115/141 列假矛盾 | **確認**（精確） | 111–113 join 到 141 列，quota 不合 115、applicants 不合 120、join 不到 6 |
| M-B | 116 一階權重全 null 卻標 READY | **確認**（精確） | 116 READY 2,100/2,100 first_stage_weight null；115 READY 僅 6/2,206 null |
| M-C | placement 同年重複列雙計（67 組） | **確認機制、修正影響範圍** | 67 組共 1,016 列（非重複列，是樂器子組被壓同鍵）；真正進 median 多重計數的是 8 組/131 列 |

## 1. apcs_requirements 內容分布（3a 確認）

- 總量：387 列、63 個 admission、**全部 115 年**（116 年 0 列）。每 admission 6 列者 54 個、7 列者 9 個（position 1–6 各 63 列、position 7 共 9 列）。
- subject 值域只有 15 種：六種表頭各 63 列——「第一階段」「校系代碼」「原住民外加名額」「離島外加名額」「指定項目甄試費」「指定項目\n甄試日期」——加 9 列學校系名全稱（皆資安組，如「國立清華大學資訊工程學系(資安組)」各 1 列）。
- requirement 語意與表頭一一對應，證明是分則表表頭被誤灌：校系代碼列的 requirement 63/63 等於宿主系碼；甄試費列 63/63 為純數字（600–1500，11 種）；甄試日期列 47 列為 `115.5.x` 日期、16 列 null；第一階段列 requirement 全為「第二階段」；原住民/離島外加名額列 requirement 全 null（各 63）。系名列 requirement 全為「學測、英聽篩選方式」。
- multiplier、note **387/387 全 null**；requirement 非 null 245 列（90 種）、source_text 全有值（101 種，長度 8–37 字，型如 `校系代碼|001592|`）。
- 全欄位（subject/requirement/note/source_text）關鍵字檢索：`APCS`、`程式設計`、`觀念題`、`實作題`、`級分`、`[0-9]級` 命中皆 **0**。即 387 列無任何 APCS 級分要求內容，lane1「子表內容 100% 無效」、lane3「污染表」成立。
- 宿主集合本身合理：63 系 = 系名含 APCS 54 + 含資安 9，兩者皆無 0。對照 115 全體：APCS 系名 54 列全為宿主；資安系名 41 列中僅 9 列為宿主（即「資安組」系名本身不是 APCS 要求判準，115 實際宿主是其中 9 系）；其餘 2,111 列宿主 0。此分布是下節判準的依據。
- 樣本：001592 資訊工程學系(APCS組) 6 列為「第一階段|第二階段」「校系代碼|001592」「原住民外加名額|」「離島外加名額|」「指定項目甄試費|1500」「指定項目甄試日期|115.5.17」；011392 資訊工程學系(資安組) 7 列，首列「國立清華大學資訊工程學系(資安組)|學測、英聽篩選方式」，餘同上型。
- 消費端影響（程式碼實查）：`src/app/admissions/[id]/page.tsx` 把此表以標題「APCS 篩選要求」逐列呈現（科目/要求/倍率），使用者會看到甄試費、日期被標為 APCS 要求；`src/app/api/apcs-requirements/route.ts` 原樣回傳。fit-check（`src/app/api/fit-check/route.ts`）只用 `COUNT(*)>0` 設 `hasApcsRequirement`，eligibility engine 據此標 undecidable/insufficient-data，不讀假門檻值——115 年因宿主集合正確，presence 旗標恰好正確；但 116 年此表 0 列，APCS 系在 fit-check 不會被標記（見 §2）。

## 2. 116 APCS 系名 quality 分布（3b 確認）

116 年 quality/null_reason 全量：READY 2,100（null_reason 全 null）；PARTIAL 140 = detail 型 76 + detail+apcs 2 + `apcsRequirementsMissing` 61 + `secondStageItems` 1。

系名分類 × quality（116）：

| 系名類別 | READY | PARTIAL | 合計 |
|---|---|---|---|
| APCS | **27** | 29（apcs 型 27 + detail+apcs 2） | 56 |
| 資安 | 31 | 12（apcs 型 10 + detail 型 2） | 43 |
| 兩者皆無 | 2,042 | 99（apcs 型 24 + detail 型 75） | 2,141 |

- APCS 系名 READY 27 列精確成立，代碼：003272、004582、006432、011382、015262、018262、020312、020342、020552、021232、022192、026252、032322、033172、035172、040182、040252、042052、042092、050382、058222、079092、099372、100332、151182、153062、153132。此 27 列 **27/27 都是 115 年 apcs 宿主**；115 宿主 63 系在 116 的狀態為 READY 31（APCS 27 + 資安 4）、PARTIAL(apcs) 32（APCS 27 + 資安 5），即同一宿主集合被劈成兩半、且 116 apcs 表為空——內部不一致確定。
- caveat：「誤標」是推論而非官方核對：理論上官方 116 可能取消部分系 APCS 要求；但「取消的恰好是宿主一半、且 PARTIAL 61 混入 29 個非宿主（§3）」與 lane1 的代碼錯位模式一致，官方取消無法解釋此分布。未查官方 116 簡章前，精確說法是「27 列與 115 宿主集合及 116 自身 PARTIAL 判準矛盾」。
- 消費端：`src/app/api/admissions/route.ts` 與 `[id]/route.ts` 只回 `quality_status='READY' OR IS NULL`，PARTIAL 140 列在列表/詳情 API 不可見，READY 27 列則正常呈現且無 APCS 缺漏提示。

## 3. PARTIAL 61 系名分類（3c 確認，語意修正 1 列）

`null_reason='apcsRequirementsMissing'` 61 列分類：APCS 27（代碼 001592、002342、003082、005232、007162、009182、013082、014492、014502、014512、014522、016202、016252、018232、018302、020242、020292、023172、027142、032242、034082、041272、045052、051552、108232、150152、150172）、資安 10（006442、013092、015272、016262、018272、021242、022202、040172、101132、150182）、**兩者皆無 24**（002332 資訊工程學系、003092 會計學系、003292 電機資訊學院學士班、003302 生物產業機電工程學系、004592 全校不分系學士學位學程、006222 財務管理學系、011412 生命科學系、011422 醫學科學系、015282 電子工程學系、018352 寰宇管理學士學位學程、020332 人工智慧與資訊安全學士學位學程、020542 資訊管理學系、032302 資訊科學系、033122/033132 數位學習科技學系（公費生）、035152 數據科學與數學系、040242 電機工程學系(甲組)、058122 觀光休閒與餐旅管理學系觀光休閒組、058262 應用化學系、100352 生物機電工程學系(青年儲蓄帳戶組)、151192 財務金融學系、153052 電機工程學系、153102/153112 觀光管理學系（青年儲蓄帳戶組））。

- 字面主張精確：24/61 系名不含 APCS 也不含「資安」子字串。語意修正：020332「人工智慧與資訊安全」含「資訊安全」而非連續「資安」，語意上屬資安相關，若以語意計則「非 APCS/資安」為 23 列；其餘 23 列含會計、財務、生命科學、觀光等，與 APCS 無系名關聯。
- 交叉證據：24 列 **0/24 是 115 apcs 宿主**；61 列中宿主僅 32 列、非宿主 29 列（24 + 資安非宿主 5）。115 年「兩者皆無」2,111 列宿主率 0，故此 24 列的 apcs 缺漏原因在內部證據下不成立（同 §2 caveat，官方核對未做）。
- 鄰接模式：24 列中 11 列同校 ±10 代碼鄰居是 APCS/資安系名（如 003092 會計鄰 003082 資管(APCS組)、020542 資管鄰 020552 資管(APCS組)、153052 電機鄰 153062 電機(APCS組)），與 lane1「旗標落在鄰系」一致，但非全部（13 列無此鄰接），不能單以位移解釋全部 24 列。

## 4. 中度抽查

### M-A 裸 department_code join（確認，數字精確）

以 `departments.department_code = historical_admission_results.department_code`（加年份）直 join historical_results（中興 111–114）：

| 年 | HR 列 | join 到 | quota 不合 | applicants 不合 | join 不到 | join 到但屬別系 |
|---|---|---|---|---|---|---|
| 111 | 48 | 45 | 37 | 38 | 3 | 38 |
| 112 | 49 | 47 | 38 | 40 | 2 | 40 |
| 113 | 50 | 49 | 40 | 42 | 1 | 42 |
| 114 | 51 | 51 | 0 | 0 | 0 | 0 |

111–113 合計 join 141 列、quota 假矛盾 **115**、applicants 假矛盾 120、join 不到 6（反向 HAR 003 校同年亦有 6 列碼對到無 HR 的系），與 lane3 數字逐項相同。補充：141 列中真正同系僅 21 列，120 列屬別系（其中 5 列 quota 巧合相等、不報錯也不顯矛盾）；identity 橋接（`department_code_year`）則 198/198 全 join、quota/applicants 不合皆 0；111–113 當年碼 ≠ 主檔碼 126/147 列，114 起對齊。departments 代碼本身唯一（2,284 列/2,284 碼），陷阱純粹是跨年碼義改變。
程式碼面：`admission-ai/src` 與 `longterm/app-integration/src`、`longterm/modules` grep `historical_admission_results|historical_results|department_year_identity`，無實際裸 code join 查詢（僅註解與 services.ts 的 IDENTITY_WARNING 警語）；同型風險現行存在於 placement 以 `dept_code` 跨年載入（下節），該處有揭露警語。故 M-A 是潛在陷阱、非現行 app 已觸發的錯誤。

### M-B 116 一階權重 null 卻 READY（確認，數字精確）

first_stage_weight 非 null 數：115 READY 2,200/2,206（null 6 列）；**116 READY 0/2,100、PARTIAL 0/140**；111–114 NULL 198 列亦全 null。second_stage_weight 全表 4,644 列全 null。116 READY 的 null_reason 全為 null，未揭露此缺漏，READY 口徑與 115 不同，lane1 H1/lane3 §3.1 成立。程式碼面：admissions API 原樣回傳 `first_stage_weight`（116 恆 null），未見以 100−二階和推定補值的消費端；風險在 READY 語意誤導，不在已發生的錯誤推算。

### M-C placement 雙計（機制確認，影響範圍修正）

- DB 面：sieve_standard_ocr 以 (dept_code, academic_year, block_category, gender) 分組重複者 **67 組**，與 lane4 相同；但組大小 3–20 列、合計 **1,016 列**（多出 949 列）、涉及 49 個 dept_code、19 校，全部 block_category=`other`、gender=`無`、review_status=`accepted`、dept_code_inferred 全 false。這些不是重複列：1,016 列的 (quota, sieve_1..6) payload 有 985 種，sieve_1 為「主修xx.x」者 857 列（全部儲存格中主修型 1,000 格）——是音樂/術科系的樂器子組共用同一 dept_code、block 未細分而被壓進同一鍵。單系最極端 056052 四年共 77 列。
- 程式碼面（placement 不在本地 `admission-ai/src`，在 `longterm/modules/05-placement` 與 `longterm/app-integration/src/domain/placement` + `server/analysis/{db-adapters,services}.ts`）：`loadPlacementHistory` 以 `WHERE dept_code=$1` 全載無去重；services 歧義守衛只分 (blockCategory, gender)，同鍵多列直接通過；`analysePlacement` 逐列當一年，`yearsCompared = comparable.length`（列數非年數）、median 逐列加權。lane4 探針結論成立。
- 影響修正：comparable 只收 bindingMargin 非 null 且 verdict 非 unknown 的列。「主修」步驟 parse 為 unparsed → margin null → unknown，不進 median。67 組中 **59 組可解析步驟列數為 0**（只膨脹 years[] 清單與 yearsUnknown 計數，不影響 band/median）；**8 組共 131 列**每列都有可解析學測步驟（如 (國文+英文) 組合），且呈全有全無（單組最多 20 列同年進 comparable，如 033222 於 113 年 20 列、111 年 19 列），這 8 個系-年（涉及 033222、033282、020632、032342、017552、017592、033232）才是 median/yearsCompared 被同年多重加權的實際爆發點。修法方向與 lane4 相同（以 year+子組去重/標衝突），但優先序應先處理此 8 組與 block 子組鍵缺失，而非把 67 組一律當重複列刪除——刪除會丟失樂器子組真資料。

## 限制

- 本複驗為 DB 內部全量複算 + 程式碼靜態檢視，未對官方 116 簡章逐系核對 APCS 要求集合；§2/§3「誤標/原因不成立」是內部不一致的強推論，官方核對仍是定案步驟。
- placement 可解析判定以 contracts.ts 的 parseSieveStep 規則（六科單科/組合）在 SQL 以 regex 近似，未逐列實跑 TS；131 列為近似值，量級與全有全無型態不受影響。
- 本地 `admission-ai/src` 落後 remote（lane4 已載），程式碼結論以本地 clone + longterm overlay 為準。
